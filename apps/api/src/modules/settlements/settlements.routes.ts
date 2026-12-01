import { Router } from 'express';
import { z } from 'zod';
import { OrderStatus, SettlementStatus, UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { NotFoundError } from '../../utils/errors';

const router = Router();

const generateSchema = z.object({
  sellerId: z.string().uuid(),
  periodStart: z.string().datetime(),
  periodEnd: z.string().datetime(),
});

router.get('/', authenticate, requireRole(UserRole.SELLER, UserRole.ADMIN), async (req, res, next) => {
  try {
    if (req.user!.role === UserRole.SELLER) {
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.sub } });
      if (!seller) return res.json({ data: [] });
      const settlements = await prisma.settlement.findMany({
        where: { sellerId: seller.id },
        orderBy: { createdAt: 'desc' },
      });
      return res.json({ data: settlements });
    }

    const settlements = await prisma.settlement.findMany({
      include: { seller: { select: { businessName: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ data: settlements });
  } catch (err) {
    next(err);
  }
});

router.post('/generate', authenticate, requireRole(UserRole.ADMIN), validateBody(generateSchema), async (req, res, next) => {
  try {
    const seller = await prisma.seller.findUnique({ where: { id: req.body.sellerId } });
    if (!seller) throw new NotFoundError('Seller not found');

    const start = new Date(req.body.periodStart);
    const end = new Date(req.body.periodEnd);

    const items = await prisma.orderItem.findMany({
      where: {
        sellerId: seller.id,
        order: {
          status: { in: [OrderStatus.PAID, OrderStatus.PARTIALLY_FULFILLED, OrderStatus.FULFILLED] },
          createdAt: { gte: start, lte: end },
        },
      },
    });

    const grossCents = items.reduce((s, i) => s + i.unitPriceCents * i.quantity, 0);
    const commissionCents = items.reduce((s, i) => s + i.commissionCents, 0);
    const netPayoutCents = items.reduce((s, i) => s + i.sellerNetCents, 0);

    const settlement = await prisma.settlement.create({
      data: {
        sellerId: seller.id,
        periodStart: start,
        periodEnd: end,
        grossCents,
        commissionCents,
        netPayoutCents,
        status: SettlementStatus.PENDING,
      },
    });

    res.status(201).json({ data: settlement });
  } catch (err) {
    next(err);
  }
});

export default router;
