import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { requestIdMiddleware } from './middleware/requestId';
import { errorHandler } from './middleware/errorHandler';
import { openApiSpec } from './docs/openapi';

import authRoutes from './modules/auth/auth.routes';
import sellersRoutes from './modules/sellers/sellers.routes';
import catalogRoutes from './modules/catalog/catalog.routes';
import inventoryRoutes from './modules/inventory/inventory.routes';
import cartRoutes from './modules/cart/cart.routes';
import checkoutRoutes from './modules/checkout/checkout.routes';
import ordersRoutes from './modules/orders/orders.routes';
import paymentsRoutes from './modules/payments/payments.routes';
import shippingRoutes from './modules/shipping/shipping.routes';
import returnsRoutes from './modules/returns/returns.routes';
import settlementsRoutes from './modules/settlements/settlements.routes';
import adminRoutes from './modules/admin/admin.routes';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(requestIdMiddleware);

  // Health & readiness
  app.get('/api/v1/health', async (_req, res) => {
    let dbHealthy = false;
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbHealthy = true;
    } catch {
      dbHealthy = false;
    }
    res.status(dbHealthy ? 200 : 503).json({
      status: dbHealthy ? 'ok' : 'degraded',
      service: 'marketsphere-api',
      timestamp: new Date().toISOString(),
    });
  });

  // OpenAPI / Swagger Docs
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
  app.get('/api/openapi.json', (_req, res) => res.json(openApiSpec));

  // Domain Modules (API v1)
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/sellers', sellersRoutes);
  app.use('/api/v1/catalog', catalogRoutes);
  app.use('/api/v1/inventory', inventoryRoutes);
  app.use('/api/v1/cart', cartRoutes);
  app.use('/api/v1/checkout', checkoutRoutes);
  app.use('/api/v1/orders', ordersRoutes);
  app.use('/api/v1/payments', paymentsRoutes);
  app.use('/api/v1/shipping', shippingRoutes);
  app.use('/api/v1/returns', returnsRoutes);
  app.use('/api/v1/settlements', settlementsRoutes);
  app.use('/api/v1/admin', adminRoutes);

  app.use(errorHandler);
  return app;
}
