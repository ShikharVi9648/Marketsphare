import { Router } from 'express';
import { z } from 'zod';
import { DiscountType, UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';

const router = Router();

const discountSchema = z.object({
  code: z.string().min(3).max(32).transform((s) => s.toUpperCase()),
  type: z.enum(['PERCENTAGE', 'FIXED_CENTS']),
  value: z.number().int().positive(),
  minOrderCents: z.number().int().min(0).default(0),
  maxUses: z.number().int().positive().optional(),
  expiresAt: z.string().datetime().optional(),
});

router.get('/metrics', authenticate, requireRole(UserRole.ADMIN), async (_req, res, next) => {
  try {
    const [totalOrders, totalProducts, totalSellers, activeReservations] = await Promise.all([
      prisma.order.count(),
      prisma.product.count(),
      prisma.seller.count(),
      prisma.stockReservation.count({ where: { status: 'ACTIVE' } }),
    ]);
    res.json({
      data: { totalOrders, totalProducts, totalSellers, activeReservations },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/discounts', authenticate, requireRole(UserRole.ADMIN), validateBody(discountSchema), async (req, res, next) => {
  try {
    const discount = await prisma.discount.create({
      data: {
        code: req.body.code,
        type: req.body.type as DiscountType,
        value: req.body.value,
        minOrderCents: req.body.minOrderCents,
        maxUses: req.body.maxUses,
        expiresAt: req.body.expiresAt ? new Date(req.body.expiresAt) : null,
      },
    });
    res.status(201).json({ data: discount });
  } catch (err) {
    next(err);
  }
});

router.get('/audit-logs', authenticate, requireRole(UserRole.ADMIN), async (_req, res, next) => {
  try {
    const logs = await prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ data: logs });
  } catch (err) {
    next(err);
  }
});

export default router;
