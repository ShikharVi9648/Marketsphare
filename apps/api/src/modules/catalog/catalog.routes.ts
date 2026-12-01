import { Router } from 'express';
import { z } from 'zod';
import { SellerStatus, UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { safeUpload, buildSafeObjectKey } from '../../middleware/upload';
import { storeObject } from '../../integrations/storage';
import { ForbiddenError, NotFoundError } from '../../utils/errors';

const router = Router();

const createProductSchema = z.object({
  title: z.string().min(2).max(160),
  slug: z.string().regex(/^[a-z0-9-]+$/).min(2).max(120),
  description: z.string().min(5).max(4000),
  category: z.string().min(2).max(60),
  imageUrl: z.string().url().optional(),
  isPublished: z.boolean().default(true),
});

const createSkuSchema = z.object({
  skuCode: z.string().min(2).max(64),
  attributes: z.record(z.string()).default({}),
  priceCents: z.number().int().min(0),
  weightGrams: z.number().int().min(1).default(500),
});

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().min(2).max(1000),
});

// Public paginated product search & filter
router.get('/products', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : undefined;
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20)));
    const skip = (page - 1) * limit;

    const where = {
      isPublished: true,
      ...(category ? { category } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' as const } },
              { description: { contains: q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.product.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          seller: { select: { id: true, businessName: true, slug: true } },
          skus: {
            where: { isActive: true },
            include: { stockItems: { select: { onHand: true, reserved: true, warehouseId: true } } },
          },
        },
      }),
      prisma.product.count({ where }),
    ]);

    res.json({
      data: items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/products/:id', async (req, res, next) => {
  try {
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: {
        seller: { select: { id: true, businessName: true, slug: true } },
        skus: {
          include: { stockItems: { select: { onHand: true, reserved: true, warehouseId: true } } },
        },
        reviews: {
          include: { user: { select: { fullName: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!product) {
      throw new NotFoundError('Product not found');
    }
    res.json({ data: product });
  } catch (err) {
    next(err);
  }
});

// Seller creates product
router.post('/products', authenticate, requireRole(UserRole.SELLER), validateBody(createProductSchema), async (req, res, next) => {
  try {
    const seller = await prisma.seller.findUnique({ where: { userId: req.user!.sub } });
    if (!seller || seller.status !== SellerStatus.APPROVED) {
      throw new ForbiddenError('Only approved sellers can create products');
    }

    const product = await prisma.product.create({
      data: {
        sellerId: seller.id,
        ...req.body,
      },
    });
    res.status(201).json({ data: product });
  } catch (err) {
    next(err);
  }
});

// Seller adds SKU to their own product (enforces seller ownership!)
router.post('/products/:productId/skus', authenticate, requireRole(UserRole.SELLER), validateBody(createSkuSchema), async (req, res, next) => {
  try {
    const seller = await prisma.seller.findUnique({ where: { userId: req.user!.sub } });
    const product = await prisma.product.findUnique({ where: { id: String(req.params.productId) } });
    if (!product) {
      throw new NotFoundError('Product not found');
    }
    if (!seller || product.sellerId !== seller.id) {
      throw new ForbiddenError('You do not own this product');
    }

    const sku = await prisma.sku.create({
      data: {
        productId: product.id,
        ...req.body,
      },
    });
    res.status(201).json({ data: sku });
  } catch (err) {
    next(err);
  }
});

// Safe image upload for product (Assessment 04 & 08)
router.post('/products/:productId/image', authenticate, requireRole(UserRole.SELLER), safeUpload.single('image'), async (req, res, next) => {
  try {
    const seller = await prisma.seller.findUnique({ where: { userId: req.user!.sub } });
    const product = await prisma.product.findUnique({ where: { id: String(req.params.productId) } });
    if (!product) {
      throw new NotFoundError('Product not found');
    }
    if (!seller || product.sellerId !== seller.id) {
      throw new ForbiddenError('You do not own this product');
    }
    if (!req.file) {
      throw new NotFoundError('Image file is required');
    }

    const key = buildSafeObjectKey(req.file.originalname, `products/${product.id}`);
    const stored = await storeObject(key, req.file.buffer);
    const updated = await prisma.product.update({
      where: { id: product.id },
      data: { imageUrl: stored.url },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

// Customer adds review
router.post('/products/:productId/reviews', authenticate, requireRole(UserRole.CUSTOMER), validateBody(reviewSchema), async (req, res, next) => {
  try {
    const product = await prisma.product.findUnique({ where: { id: String(req.params.productId) } });
    if (!product) {
      throw new NotFoundError('Product not found');
    }

    const review = await prisma.review.upsert({
      where: {
        productId_userId: {
          productId: product.id,
          userId: req.user!.sub,
        },
      },
      update: {
        rating: req.body.rating,
        comment: req.body.comment,
      },
      create: {
        productId: product.id,
        userId: req.user!.sub,
        rating: req.body.rating,
        comment: req.body.comment,
      },
    });

    res.status(201).json({ data: review });
  } catch (err) {
    next(err);
  }
});

export default router;
