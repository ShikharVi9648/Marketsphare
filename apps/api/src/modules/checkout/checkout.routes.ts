import { Router } from 'express';
import { z } from 'zod';
import { DiscountType, OrderStatus, PaymentStatus, UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { checkoutRateLimiter } from '../../middleware/rateLimit';
import { validateBody } from '../../middleware/validate';
import { BadRequestError, ConflictError } from '../../utils/errors';
import { inventoryService } from '../inventory/inventory.service';

const router = Router();

const checkoutSchema = z.object({
  idempotencyKey: z.string().min(8).max(128),
  discountCode: z.string().max(40).optional(),
  shippingAddress: z.object({
    line1: z.string().min(3),
    city: z.string().min(2),
    state: z.string().min(2),
    postalCode: z.string().min(3),
    country: z.string().length(2),
  }),
});

router.post(
  '/',
  authenticate,
  requireRole(UserRole.CUSTOMER),
  checkoutRateLimiter,
  validateBody(checkoutSchema),
  async (req, res, next) => {
    try {
      const { idempotencyKey, discountCode, shippingAddress } = req.body;
      const customerId = req.user!.sub;

      // Return existing order if idempotency key already processed
      const existingOrder = await prisma.order.findUnique({
        where: { idempotencyKey },
        include: { items: true, payments: true },
      });
      if (existingOrder) {
        return res.status(200).json({ data: existingOrder, idempotentReplay: true });
      }

      const order = await prisma.$transaction(async (tx) => {
        const cart = await tx.cart.findUnique({
          where: { userId: customerId },
          include: {
            items: {
              include: {
                sku: {
                  include: {
                    product: {
                      include: { seller: true },
                    },
                  },
                },
              },
            },
          },
        });

        if (!cart || cart.items.length === 0) {
          throw new BadRequestError('Cart is empty');
        }

        let subtotalCents = 0;
        const orderItemsData = cart.items.map((item) => {
          const lineTotal = item.sku.priceCents * item.quantity;
          subtotalCents += lineTotal;
          const commissionBps = item.sku.product.seller.commissionBps;
          const commissionCents = Math.round((lineTotal * commissionBps) / 10000);
          return {
            skuId: item.skuId,
            sellerId: item.sku.product.sellerId,
            quantity: item.quantity,
            unitPriceCents: item.sku.priceCents,
            commissionCents,
            sellerNetCents: lineTotal - commissionCents,
          };
        });

        let discountId: string | null = null;
        let discountCents = 0;

        if (discountCode) {
          const discount = await tx.discount.findUnique({ where: { code: discountCode.toUpperCase() } });
          if (!discount || !discount.isActive) {
            throw new BadRequestError('Invalid or inactive discount code');
          }
          if (discount.expiresAt && discount.expiresAt < new Date()) {
            throw new BadRequestError('Discount code has expired');
          }
          if (subtotalCents < discount.minOrderCents) {
            throw new BadRequestError(`Order subtotal does not meet minimum of ${discount.minOrderCents} cents`);
          }
          if (discount.maxUses !== null && discount.usedCount >= discount.maxUses) {
            throw new ConflictError('Discount code usage limit reached');
          }

          discountId = discount.id;
          discountCents =
            discount.type === DiscountType.PERCENTAGE
              ? Math.round((subtotalCents * discount.value) / 100)
              : Math.min(subtotalCents, discount.value);

          await tx.discount.update({
            where: { id: discount.id },
            data: { usedCount: { increment: 1 } },
          });
        }

        const shippingCents = subtotalCents >= 10000 ? 0 : 799;
        const totalCents = Math.max(0, subtotalCents - discountCents + shippingCents);

        const createdOrder = await tx.order.create({
          data: {
            customerId,
            discountId,
            status: OrderStatus.PENDING_PAYMENT,
            subtotalCents,
            discountCents,
            shippingCents,
            totalCents,
            shippingAddress,
            idempotencyKey,
            items: { create: orderItemsData },
            payments: {
              create: {
                provider: 'sandbox_pay',
                amountCents: totalCents,
                status: PaymentStatus.PENDING,
              },
            },
          },
          include: { items: true, payments: true },
        });

        // Reserve stock for every cart item atomically inside the same transaction
        for (const item of cart.items) {
          await inventoryService.reserveStock(
            {
              skuId: item.skuId,
              quantity: item.quantity,
              orderId: createdOrder.id,
              cartId: cart.id,
              idempotencyKey: `checkout-${idempotencyKey}-${item.skuId}`,
            },
            tx
          );
        }

        // Clear cart after successful reservation & order creation
        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });

        return createdOrder;
      });

      res.status(201).json({ data: order });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
