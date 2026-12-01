import { Router } from 'express';
import { z } from 'zod';
import { SellerStatus, UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';

const router = Router();

const onboardSchema = z.object({
  businessName: z.string().min(2).max(120),
  slug: z.string().regex(/^[a-z0-9-]+$/).min(2).max(80),
  taxId: z.string().max(64).optional(),
});

const statusSchema = z.object({
  status: z.enum(['APPROVED', 'SUSPENDED']),
  commissionBps: z.number().int().min(0).max(5000).optional(),
});

const warehouseSchema = z.object({
  name: z.string().min(2).max(100),
  code: z.string().regex(/^[A-Z0-9-]+$/).min(2).max(40),
  country: z.string().length(2).default('US'),
});

router.post('/onboard', authenticate, requireRole(UserRole.SELLER, UserRole.ADMIN), validateBody(onboardSchema), async (req, res, next) => {
  try {
    const existing = await prisma.seller.findUnique({ where: { userId: req.user!.sub } });
    if (existing) {
      throw new ConflictError('Seller profile already exists for this user');
    }

    const seller = await prisma.seller.create({
      data: {
        userId: req.user!.sub,
        businessName: req.body.businessName,
        slug: req.body.slug,
        taxId: req.body.taxId,
      },
    });

    res.status(201).json({ data: seller });
  } catch (err) {
    next(err);
  }
});

router.get('/', authenticate, requireRole(UserRole.ADMIN), async (_req, res, next) => {
  try {
    const sellers = await prisma.seller.findMany({
      include: { user: { select: { email: true, fullName: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ data: sellers });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/status', authenticate, requireRole(UserRole.ADMIN), validateBody(statusSchema), async (req, res, next) => {
  try {
    const seller = await prisma.seller.findUnique({ where: { id: String(req.params.id) } });
    if (!seller) {
      throw new NotFoundError('Seller not found');
    }

    const updated = await prisma.seller.update({
      where: { id: seller.id },
      data: {
        status: req.body.status as SellerStatus,
        ...(req.body.commissionBps !== undefined ? { commissionBps: req.body.commissionBps } : {}),
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.user!.sub,
        action: 'SELLER_STATUS_UPDATED',
        entityType: 'Seller',
        entityId: seller.id,
        metadata: { status: req.body.status },
      },
    });

    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/warehouses', authenticate, requireRole(UserRole.SELLER), validateBody(warehouseSchema), async (req, res, next) => {
  try {
    const seller = await prisma.seller.findUnique({ where: { userId: req.user!.sub } });
    if (!seller || seller.status !== SellerStatus.APPROVED) {
      throw new ForbiddenError('Approved seller profile required to create warehouses');
    }

    const warehouse = await prisma.warehouse.create({
      data: {
        sellerId: seller.id,
        name: req.body.name,
        code: req.body.code,
        country: req.body.country,
      },
    });

    res.status(201).json({ data: warehouse });
  } catch (err) {
    next(err);
  }
});

export default router;
