import path from 'path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  API_PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().default('postgresql://marketsphere:marketsphere_dev_pass@localhost:5432/marketsphere?schema=public'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  JWT_ACCESS_SECRET: z.string().min(16).default('dev-access-secret-change-in-production-32chars'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev-refresh-secret-change-in-production-32chars'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  PYTHON_SERVICE_URL: z.string().default('http://localhost:8000'),
  INTERNAL_SERVICE_TOKEN: z.string().default('dev-internal-token'),
  PAYMENT_WEBHOOK_SECRET: z.string().default('dev-payment-webhook-secret'),
  SHIPPING_WEBHOOK_SECRET: z.string().default('dev-shipping-webhook-secret'),
  EMAIL_PROVIDER_MODE: z.enum(['sandbox', 'smtp']).default('sandbox'),
  STORAGE_LOCAL_DIR: z.string().default('./uploads'),
});

export const env = envSchema.parse(process.env);
