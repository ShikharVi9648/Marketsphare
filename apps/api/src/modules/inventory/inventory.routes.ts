import { Router } from 'express';
import { z } from 'zod';
import { UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { ForbiddenError, NotFoundError } from '../../utils/errors';
import { inventoryService } from './inventory.service';

const router = Router();

const adjustSchema = z.object({
  warehouseId: z.string().uuid(),
  skuId: z.string().uuid(),
  deltaOnHand: z.number().int().refine((n) => n !== 0, 'Must be non-zero'),
  reason: z.string().min(2).max(100),
  idempotencyKey: z.string().min(4).max(128),
});

router.post('/adjust', authenticate, requireRole(UserRole.SELLER, UserRole.WAREHOUSE_OPERATOR, UserRole.ADMIN), validateBody(adjustSchema), async (req, res, next) => {
  try {
    if (req.user!.role === UserRole.SELLER) {
      const warehouse = await prisma.warehouse.findUnique({ where: { id: req.body.warehouseId } });
      if (!warehouse) throw new NotFoundError('Warehouse not found');
      const seller = await prisma.seller.findUnique({ where: { userId: req.user!.sub } });
      if (!seller || warehouse.sellerId !== seller.id) {
        throw new ForbiddenError('You do not own this warehouse');
      }
    }

    const stock = await inventoryService.adjustStock(req.body);
    res.json({ data: stock });
  } catch (err) {
    next(err);
  }
});

router.get('/ledger/:skuId', authenticate, requireRole(UserRole.SELLER, UserRole.WAREHOUSE_OPERATOR, UserRole.ADMIN), async (req, res, next) => {
  try {
    const ledger = await prisma.stockLedger.findMany({
      where: { stockItem: { skuId: String(req.params.skuId) } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ data: ledger });
  } catch (err) {
    next(err);
  }
});

router.post('/expire-stale', authenticate, requireRole(UserRole.WAREHOUSE_OPERATOR, UserRole.ADMIN), async (_req, res, next) => {
  try {
    const expiredCount = await inventoryService.expireStaleReservations();
    res.json({ data: { expiredCount } });
  } catch (err) {
    next(err);
  }
});

export default router;
