import { Router } from 'express';
import { z } from 'zod';
import { ShipmentStatus, UserRole } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { verifyWebhookSignature } from '../../integrations/webhooks';
import { withTimeoutAndRetry } from '../../integrations/resilience';
import { NotFoundError, UnauthorizedError } from '../../utils/errors';

const router = Router();

const createShipmentSchema = z.object({
  orderId: z.string().uuid(),
  carrier: z.string().default('sandbox_ship'),
});

const shippingWebhookSchema = z.object({
  providerEventId: z.string().min(4),
  trackingNumber: z.string().min(4),
  status: z.enum(['IN_TRANSIT', 'DELIVERED', 'FAILED']),
});

router.post('/', authenticate, requireRole(UserRole.WAREHOUSE_OPERATOR, UserRole.ADMIN), validateBody(createShipmentSchema), async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({ where: { id: req.body.orderId } });
    if (!order) throw new NotFoundError('Order not found');

    // Simulate resilient external carrier label API call
    const label = await withTimeoutAndRetry('create-shipping-label', async () => ({
      trackingNumber: `MS-${uuidv4().slice(0, 8).toUpperCase()}`,
    }));

    const shipment = await prisma.shipment.create({
      data: {
        orderId: order.id,
        carrier: req.body.carrier,
        trackingNumber: label.trackingNumber,
        status: ShipmentStatus.LABEL_CREATED,
      },
    });

    res.status(201).json({ data: shipment });
  } catch (err) {
    next(err);
  }
});

router.post('/webhook', validateBody(shippingWebhookSchema), async (req, res, next) => {
  try {
    const signature = req.header('x-webhook-signature');
    if (!verifyWebhookSignature(JSON.stringify(req.body), signature, env.SHIPPING_WEBHOOK_SECRET)) {
      throw new UnauthorizedError('Invalid shipping webhook signature');
    }

    const { providerEventId, trackingNumber, status } = req.body;
    const existing = await prisma.shipmentEvent.findUnique({ where: { providerEventId } });
    if (existing) {
      return res.json({ data: { deduplicated: true, providerEventId } });
    }

    const shipment = await prisma.shipment.findUnique({ where: { trackingNumber } });
    if (!shipment) throw new NotFoundError('Shipment not found');

    await prisma.$transaction(async (tx) => {
      await tx.shipmentEvent.create({
        data: {
          shipmentId: shipment.id,
          providerEventId,
          status,
          payload: req.body,
        },
      });
      await tx.shipment.update({
        where: { id: shipment.id },
        data: { status: status as ShipmentStatus },
      });
    });

    res.json({ data: { updated: true, trackingNumber, status } });
  } catch (err) {
    next(err);
  }
});

export default router;
