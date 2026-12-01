import { Prisma, ReservationStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';

export interface ReserveInput {
  skuId: string;
  quantity: number;
  orderId?: string;
  cartId?: string;
  idempotencyKey: string;
  ttlMinutes?: number;
}

export class InventoryService {
  /**
   * Idempotent stock adjustment (restock or manual correction)
   */
  async adjustStock(params: {
    warehouseId: string;
    skuId: string;
    deltaOnHand: number;
    reason: string;
    idempotencyKey: string;
  }) {
    if (params.deltaOnHand === 0) {
      throw new BadRequestError('deltaOnHand must be non-zero');
    }

    return prisma.$transaction(async (tx) => {
      const existingLedger = await tx.stockLedger.findUnique({
        where: { idempotencyKey: params.idempotencyKey },
      });
      if (existingLedger) {
        return tx.stockItem.findUniqueOrThrow({ where: { id: existingLedger.stockItemId } });
      }

      let stock = await tx.stockItem.findUnique({
        where: {
          warehouseId_skuId: {
            warehouseId: params.warehouseId,
            skuId: params.skuId,
          },
        },
      });

      if (!stock) {
        if (params.deltaOnHand < 0) {
          throw new BadRequestError('Cannot deduct stock from non-existent stock record');
        }
        stock = await tx.stockItem.create({
          data: {
            warehouseId: params.warehouseId,
            skuId: params.skuId,
            onHand: params.deltaOnHand,
            reserved: 0,
          },
        });
      } else {
        const nextOnHand = stock.onHand + params.deltaOnHand;
        if (nextOnHand < 0 || nextOnHand < stock.reserved) {
          throw new ConflictError('Insufficient unreserved stock for adjustment');
        }
        stock = await tx.stockItem.update({
          where: { id: stock.id },
          data: { onHand: nextOnHand },
        });
      }

      await tx.stockLedger.create({
        data: {
          stockItemId: stock.id,
          deltaOnHand: params.deltaOnHand,
          deltaReserved: 0,
          reason: params.reason,
          idempotencyKey: params.idempotencyKey,
        },
      });

      return stock;
    });
  }

  /**
   * Concurrent-safe stock reservation using PostgreSQL row-level lock (FOR UPDATE).
   * Guarantees only one customer can reserve the last unit.
   */
  async reserveStock(input: ReserveInput, externalTx?: Prisma.TransactionClient) {
    const run = async (tx: Prisma.TransactionClient) => {
      const existing = await tx.stockReservation.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
      });
      if (existing) {
        return existing;
      }

      // Lock candidate stock rows for this SKU in deterministic order to prevent deadlocks
      const rows = await tx.$queryRaw<
        Array<{ id: string; warehouseId: string; onHand: number; reserved: number }>
      >`
        SELECT "id", "warehouseId", "onHand", "reserved"
        FROM "StockItem"
        WHERE "skuId" = ${input.skuId}
        ORDER BY ("onHand" - "reserved") DESC, "id" ASC
        FOR UPDATE
      `;

      if (rows.length === 0) {
        throw new NotFoundError(`No stock record found for SKU ${input.skuId}`);
      }

      const candidate = rows.find((r) => r.onHand - r.reserved >= input.quantity);
      if (!candidate) {
        throw new ConflictError('Insufficient available stock for requested quantity', {
          skuId: input.skuId,
          requested: input.quantity,
        });
      }

      await tx.stockItem.update({
        where: { id: candidate.id },
        data: { reserved: candidate.reserved + input.quantity },
      });

      const expiresAt = new Date(Date.now() + (input.ttlMinutes ?? 15) * 60 * 1000);
      const reservation = await tx.stockReservation.create({
        data: {
          skuId: input.skuId,
          warehouseId: candidate.warehouseId,
          orderId: input.orderId,
          cartId: input.cartId,
          quantity: input.quantity,
          status: ReservationStatus.ACTIVE,
          expiresAt,
          idempotencyKey: input.idempotencyKey,
        },
      });

      await tx.stockLedger.create({
        data: {
          stockItemId: candidate.id,
          deltaOnHand: 0,
          deltaReserved: input.quantity,
          reason: 'RESERVATION_CREATED',
          referenceId: reservation.id,
          idempotencyKey: `res-create-${reservation.id}`,
        },
      });

      return reservation;
    };

    if (externalTx) {
      return run(externalTx);
    }
    return prisma.$transaction(run, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  /**
   * Commit active reservation on payment capture (deducts onHand and reserved)
   */
  async commitOrderReservations(orderId: string, externalTx?: Prisma.TransactionClient) {
    const run = async (tx: Prisma.TransactionClient) => {
      const reservations = await tx.stockReservation.findMany({
        where: { orderId },
      });

      for (const res of reservations) {
        if (res.status === ReservationStatus.COMMITTED) {
          continue; // Idempotent
        }
        if (res.status !== ReservationStatus.ACTIVE) {
          throw new ConflictError(`Cannot commit reservation ${res.id} in state ${res.status}`);
        }

        const stock = await tx.stockItem.findUniqueOrThrow({
          where: { warehouseId_skuId: { warehouseId: res.warehouseId, skuId: res.skuId } },
        });

        await tx.stockItem.update({
          where: { id: stock.id },
          data: {
            onHand: stock.onHand - res.quantity,
            reserved: stock.reserved - res.quantity,
          },
        });

        await tx.stockReservation.update({
          where: { id: res.id },
          data: { status: ReservationStatus.COMMITTED },
        });

        await tx.stockLedger.create({
          data: {
            stockItemId: stock.id,
            deltaOnHand: -res.quantity,
            deltaReserved: -res.quantity,
            reason: 'RESERVATION_COMMITTED',
            referenceId: res.id,
            idempotencyKey: `res-commit-${res.id}`,
          },
        });
      }
    };

    if (externalTx) {
      return run(externalTx);
    }
    return prisma.$transaction(run);
  }

  /**
   * Release active reservation (order cancelled or payment failed)
   */
  async releaseReservation(reservationId: string, targetStatus: 'RELEASED' | 'EXPIRED' = 'RELEASED') {
    return prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string; status: string; warehouseId: string; skuId: string; quantity: number }>>`
        SELECT "id", "status", "warehouseId", "skuId", "quantity"
        FROM "StockReservation"
        WHERE "id" = ${reservationId}
        FOR UPDATE
      `;
      const res = rows[0];
      if (!res) {
        throw new NotFoundError('Reservation not found');
      }
      if (res.status !== ReservationStatus.ACTIVE) {
        return res; // Idempotent
      }

      const stock = await tx.stockItem.findUniqueOrThrow({
        where: { warehouseId_skuId: { warehouseId: res.warehouseId, skuId: res.skuId } },
      });

      await tx.stockItem.update({
        where: { id: stock.id },
        data: { reserved: Math.max(0, stock.reserved - res.quantity) },
      });

      const updated = await tx.stockReservation.update({
        where: { id: res.id },
        data: { status: targetStatus },
      });

      await tx.stockLedger.create({
        data: {
          stockItemId: stock.id,
          deltaOnHand: 0,
          deltaReserved: -res.quantity,
          reason: `RESERVATION_${targetStatus}`,
          referenceId: res.id,
          idempotencyKey: `res-release-${res.id}`,
        },
      });

      return updated;
    });
  }

  async expireStaleReservations(): Promise<number> {
    const stale = await prisma.stockReservation.findMany({
      where: {
        status: ReservationStatus.ACTIVE,
        expiresAt: { lt: new Date() },
      },
      take: 100,
      select: { id: true },
    });

    let count = 0;
    for (const item of stale) {
      await this.releaseReservation(item.id, 'EXPIRED');
      count++;
    }
    return count;
  }
}

export const inventoryService = new InventoryService();
