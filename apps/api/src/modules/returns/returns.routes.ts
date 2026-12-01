import { Router } from 'express';
import { z } from 'zod';
import { OrderStatus, PaymentStatus, ReturnStatus, UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';

const router = Router();

const requestReturnSchema = z.object({
  orderId: z.string().uuid(),
  reason: z.string().min(5).max(500),
});

const refundSchema = z.object({
  idempotencyKey: z.string().min(6).max(128),
  amountCents: z.number().int().positive().optional(),
});

router.post('/', authenticate, requireRole(UserRole.CUSTOMER), validateBody(requestReturnSchema), async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({ where: { id: req.body.orderId } });
    if (!order) throw new NotFoundError('Order not found');
    if (order.customerId !== req.user!.sub) {
      throw new ForbiddenError('Cannot request return for another customer order');
    }
    if (order.status !== OrderStatus.PAID && order.status !== OrderStatus.FULFILLED && order.status !== OrderStatus.PARTIALLY_FULFILLED) {
      throw new ConflictError(`Cannot request return for order in state ${order.status}`);
    }

    const returnRequest = await prisma.returnRequest.create({
      data: {
        orderId: order.id,
        reason: req.body.reason,
        status: ReturnStatus.REQUESTED,
      },
    });
    res.status(201).json({ data: returnRequest });
  } catch (err) {
    next(err);
  }
});

// Idempotent refund processing (prevents duplicate refunds)
router.post('/:id/refund', authenticate, requireRole(UserRole.SUPPORT_AGENT, UserRole.ADMIN), validateBody(refundSchema), async (req, res, next) => {
  try {
    const { idempotencyKey, amountCents } = req.body;

    const existingRefund = await prisma.refund.findUnique({ where: { idempotencyKey } });
    if (existingRefund) {
      return res.json({ data: existingRefund, idempotentReplay: true });
    }

    const refund = await prisma.$transaction(async (tx) => {
      const ret = await tx.returnRequest.findUnique({
        where: { id: String(req.params.id) },
        include: { order: true },
      });
      if (!ret) throw new NotFoundError('Return request not found');
      if (ret.status === ReturnStatus.REFUNDED) {
        throw new ConflictError('Return request has already been refunded');
      }

      const refundAmount = amountCents ?? ret.order.totalCents;
      const created = await tx.refund.create({
        data: {
          returnRequestId: ret.id,
          amountCents: refundAmount,
          providerRefundId: `sandbox-ref-${idempotencyKey}`,
          idempotencyKey,
        },
      });

      await tx.returnRequest.update({
        where: { id: ret.id },
        data: { status: ReturnStatus.REFUNDED },
      });

      await tx.order.update({
        where: { id: ret.orderId },
        data: { status: OrderStatus.REFUNDED },
      });

      await tx.payment.updateMany({
        where: { orderId: ret.orderId },
        data: { status: PaymentStatus.REFUNDED },
      });

      await tx.auditLog.create({
        data: {
          actorId: req.user!.sub,
          action: 'REFUND_ISSUED',
          entityType: 'ReturnRequest',
          entityId: ret.id,
          metadata: { refundAmount, idempotencyKey },
        },
      });

      return created;
    });

    res.status(201).json({ data: refund });
  } catch (err) {
    next(err);
  }
});

export default router;
