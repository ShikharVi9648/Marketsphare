import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { ConflictError, NotFoundError } from '../../utils/errors';

const router = Router();

const addItemSchema = z.object({
  skuId: z.string().uuid(),
  quantity: z.number().int().min(1).max(100),
});

router.get('/', authenticate, async (req, res, next) => {
  try {
    const cart = await prisma.cart.findUnique({
      where: { userId: req.user!.sub },
      include: {
        items: {
          include: {
            sku: {
              include: {
                product: { select: { id: true, title: true, slug: true, imageUrl: true } },
                stockItems: { select: { onHand: true, reserved: true } },
              },
            },
          },
        },
      },
    });

    res.json({ data: cart ?? { items: [] } });
  } catch (err) {
    next(err);
  }
});

router.post('/items', authenticate, validateBody(addItemSchema), async (req, res, next) => {
  try {
    const { skuId, quantity } = req.body;
    const sku = await prisma.sku.findUnique({
      where: { id: skuId },
      include: { stockItems: true },
    });
    if (!sku || !sku.isActive) {
      throw new NotFoundError('SKU not found or inactive');
    }

    const totalAvailable = sku.stockItems.reduce((sum, s) => sum + (s.onHand - s.reserved), 0);
    if (totalAvailable < quantity) {
      throw new ConflictError('Requested quantity exceeds available stock');
    }

    const cart = await prisma.cart.upsert({
      where: { userId: req.user!.sub },
      update: {},
      create: { userId: req.user!.sub },
    });

    const item = await prisma.cartItem.upsert({
      where: { cartId_skuId: { cartId: cart.id, skuId } },
      update: { quantity },
      create: { cartId: cart.id, skuId, quantity },
    });

    res.status(201).json({ data: item });
  } catch (err) {
    next(err);
  }
});

router.delete('/items/:skuId', authenticate, async (req, res, next) => {
  try {
    const cart = await prisma.cart.findUnique({ where: { userId: req.user!.sub } });
    if (cart) {
      await prisma.cartItem.deleteMany({
        where: { cartId: cart.id, skuId: String(req.params.skuId) },
      });
    }
    res.json({ data: { removed: true } });
  } catch (err) {
    next(err);
  }
});

export default router;
