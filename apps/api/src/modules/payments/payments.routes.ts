import { Router } from 'express';
import { z } from 'zod';
import { OrderStatus, PaymentStatus, UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { verifyWebhookSignature } from '../../integrations/webhooks';
import { sendEmail } from '../../integrations/email';
import { inventoryService } from '../inventory/inventory.service';
import { NotFoundError, UnauthorizedError } from '../../utils/errors';

const router = Router();

const webhookSchema = z.object({
  providerEventId: z.string().min(4),
  orderId: z.string().uuid(),
  eventType: z.enum(['payment.captured', 'payment.failed']),
  providerPaymentId: z.string().min(4),
});

// Payment provider webhook with HMAC signature verification + event deduplication
router.post('/webhook', validateBody(webhookSchema), async (req, res, next) => {
  try {
    const signature = req.header('x-webhook-signature');
    const rawBody = JSON.stringify(req.body);

    if (!verifyWebhookSignature(rawBody, signature, env.PAYMENT_WEBHOOK_SECRET)) {
      throw new UnauthorizedError('Invalid payment webhook signature');
    }

    const { providerEventId, orderId, eventType, providerPaymentId } = req.body;

    // Deduplicate webhook events by providerEventId
    const existingEvent = await prisma.paymentEvent.findUnique({ where: { providerEventId } });
    if (existingEvent) {
      return res.json({ data: { deduplicated: true, providerEventId } });
    }

    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({ where: { orderId } });
      if (!payment) {
        throw new NotFoundError('Payment record not found for order');
      }

      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          providerEventId,
          eventType,
          payload: req.body,
        },
      });

      if (eventType === 'payment.captured') {
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: PaymentStatus.CAPTURED, providerPaymentId },
        });
        await tx.order.update({
          where: { id: orderId },
          data: { status: OrderStatus.PAID },
        });
        await inventoryService.commitOrderReservations(orderId, tx);
      } else {
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: PaymentStatus.FAILED, providerPaymentId },
        });
      }

      return { processed: true, eventType };
    });

    if (eventType === 'payment.captured') {
      const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: { customer: { select: { email: true } } },
      });
      if (order) {
        await sendEmail({
          to: order.customer.email,
          subject: `MarketSphere Order ${order.id} Confirmed`,
          body: `Your payment of ${order.totalCents} cents was captured.`,
        });
      }
    }

    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

// Sandbox helper endpoint to simulate payment capture in local/dev environments
router.post('/sandbox/capture/:orderId', authenticate, requireRole(UserRole.CUSTOMER, UserRole.ADMIN), async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({ where: { id: String(req.params.orderId) } });
    if (!order) throw new NotFoundError('Order not found');

    const eventId = `sandbox-evt-${order.id}`;
    const existing = await prisma.paymentEvent.findUnique({ where: { providerEventId: eventId } });
    if (existing) {
      return res.json({ data: { deduplicated: true, orderId: order.id } });
    }

    await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirstOrThrow({ where: { orderId: order.id } });
      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          providerEventId: eventId,
          eventType: 'payment.captured',
          payload: { simulated: true },
        },
      });
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.CAPTURED, providerPaymentId: `sandbox-pay-${order.id}` },
      });
      await tx.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.PAID },
      });
      await inventoryService.commitOrderReservations(order.id, tx);
    });

    res.json({ data: { captured: true, orderId: order.id } });
  } catch (err) {
    next(err);
  }
});

export default router;
