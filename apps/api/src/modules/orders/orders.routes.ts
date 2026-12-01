import { Router } from 'express';
import { z } from 'zod';
import { OrderStatus, UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { inventoryService } from '../inventory/inventory.service';

const router = Router();

const fulfillSchema = z.object({
  orderItemId: z.string().uuid(),
  quantity: z.number().int().min(1),
});

// List orders scoped by role (customer privacy + seller isolation)
router.get('/', authenticate, async (req, res, next) => {
  try {
    const role = req.user!.role;

    if (role === UserRole.CUSTOMER) {
      const orders = await prisma.order.findMany({
        where: { customerId: req.user!.sub },
        include: { items: true, payments: true, shipments: true },
        orderBy: { createdAt: 'desc' },
      });
      return res.json({ data: orders });
    }

    if (role === UserRole.SELLER) {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.sub } });
      if (!seller) return res.json({ data: [] });
      const items = await prisma.orderItem.findMany({
        where: { sellerId: seller.id },
        include: { order: { select: { id: true, status: true, createdAt: true } }, sku: true },
        orderBy: { order: { createdAt: 'desc' } },
      });
      return res.json({ data: items });
    }

    // ADMIN / SUPPORT_AGENT / WAREHOUSE_OPERATOR
    const orders = await prisma.order.findMany({
      include: { items: true, payments: true, shipments: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ data: orders });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', authenticate, async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({
      where: { id: String(req.params.id) },
      include: { items: true, payments: true, shipments: true, returns: true },
    });
    if (!order) throw new NotFoundError('Order not found');

    if (req.user!.role === UserRole.CUSTOMER && order.customerId !== req.user!.sub) {
      throw new ForbiddenError('You cannot view another customer order');
    }

    res.json({ data: order });
  } catch (err) {
    next(err);
  }
});

// Partial or full fulfillment by Warehouse Operator or Admin
router.post('/:id/fulfill', authenticate, requireRole(UserRole.WAREHOUSE_OPERATOR, UserRole.ADMIN), validateBody(fulfillSchema), async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({
      where: { id: String(req.params.id) },
      include: { items: true },
    });
    if (!order) throw new NotFoundError('Order not found');
    if (order.status !== OrderStatus.PAID && order.status !== OrderStatus.PARTIALLY_FULFILLED) {
      throw new ConflictError(`Order cannot be fulfilled in state ${order.status}`);
    }

    const item = order.items.find((i) => i.id === req.body.orderItemId);
    if (!item) throw new NotFoundError('Order item not found');

    const remaining = item.quantity - item.fulfilledQty;
    if (req.body.quantity > remaining) {
      throw new BadRequestError(`Only ${remaining} units remaining to fulfill`);
    }

    await prisma.orderItem.update({
      where: { id: item.id },
      data: { fulfilledQty: item.fulfilledQty + req.body.quantity },
    });

    const refreshedItems = await prisma.orderItem.findMany({ where: { orderId: order.id } });
    const allFulfilled = refreshedItems.every((i) => i.fulfilledQty === i.quantity);

    const updatedOrder = await prisma.order.update({
      where: { id: order.id },
      data: {
        status: allFulfilled ? OrderStatus.FULFILLED : OrderStatus.PARTIALLY_FULFILLED,
      },
      include: { items: true },
    });

    res.json({ data: updatedOrder });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/cancel', authenticate, async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({ where: { id: String(req.params.id) } });
    if (!order) throw new NotFoundError('Order not found');

    if (req.user!.role === UserRole.CUSTOMER && order.customerId !== req.user!.sub) {
      throw new ForbiddenError('You cannot cancel another customer order');
    }
    if (order.status !== OrderStatus.PENDING_PAYMENT) {
      throw new ConflictError(`Order in state ${order.status} cannot be cancelled directly`);
    }

    const reservations = await prisma.stockReservation.findMany({ where: { orderId: order.id } });
    for (const r of reservations) {
      await inventoryService.releaseReservation(r.id, 'RELEASED');
    }

    const cancelled = await prisma.order.update({
      where: { id: order.id },
      data: { status: OrderStatus.CANCELLED },
    });

    res.json({ data: cancelled });
  } catch (err) {
    next(err);
  }
});

export default router;
