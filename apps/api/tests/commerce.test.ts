import { describe, expect, it, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { signWebhookPayload } from '../src/integrations/webhooks';

// Mock Prisma for fast deterministic unit/API suite without requiring live Postgres
const mockPrisma = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
  user: { findUnique: vi.fn(), create: vi.fn() },
  product: { findMany: vi.fn(), count: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
  seller: { findUnique: vi.fn() },
  order: { findUnique: vi.fn(), findMany: vi.fn() },
  paymentEvent: { findUnique: vi.fn() },
  refund: { findUnique: vi.fn() },
  stockReservation: { findMany: vi.fn() },
}));

vi.mock('../src/config/prisma', () => ({ prisma: mockPrisma }));

const app = createApp();

function makeToken(role: UserRole, sub = 'user-1') {
  return jwt.sign({ sub, email: `${role.toLowerCase()}@marketsphere.local`, role }, env.JWT_ACCESS_SECRET, {
    expiresIn: '15m',
  });
}

describe('MarketSphere API Security, Commerce & Reliability Suite (Assessments 02, 04, 08, 12, 15)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 200 and x-request-id on /api/v1/health when DB is reachable', async () => {
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ '?column?': 1 }]);
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('enforces RBAC: rejects CUSTOMER creating a product (403)', async () => {
    const token = makeToken(UserRole.CUSTOMER);
    const res = await request(app)
      .post('/api/v1/catalog/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Test Product',
        slug: 'test-product',
        description: 'Valid description',
        category: 'Audio',
      });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('enforces customer order privacy: rejects viewing another customer order (403)', async () => {
    const token = makeToken(UserRole.CUSTOMER, 'customer-A');
    mockPrisma.order.findUnique.mockResolvedValueOnce({
      id: 'order-1',
      customerId: 'customer-B',
      items: [],
      payments: [],
      shipments: [],
      returns: [],
    });

    const res = await request(app)
      .get('/api/v1/orders/order-1')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
  });

  it('validates input and never leaks stack traces on invalid checkout payload (400)', async () => {
    const token = makeToken(UserRole.CUSTOMER);
    const res = await request(app)
      .post('/api/v1/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ idempotencyKey: 'short' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(res.body)).not.toContain('node_modules');
  });

  it('rejects payment webhook with invalid HMAC signature (401)', async () => {
    const res = await request(app)
      .post('/api/v1/payments/webhook')
      .set('x-webhook-signature', 'invalid-sig')
      .send({
        providerEventId: 'evt-1234',
        orderId: '11111111-1111-1111-1111-111111111111',
        eventType: 'payment.captured',
        providerPaymentId: 'pay-1234',
      });

    expect(res.status).toBe(401);
  });

  it('deduplicates duplicate payment webhook events safely', async () => {
    const payload = {
      providerEventId: 'evt-duplicate-1',
      orderId: '11111111-1111-1111-1111-111111111111',
      eventType: 'payment.captured',
      providerPaymentId: 'pay-1234',
    };
    const sig = signWebhookPayload(JSON.stringify(payload), env.PAYMENT_WEBHOOK_SECRET);
    mockPrisma.paymentEvent.findUnique.mockResolvedValueOnce({
      id: 'pe-1',
      providerEventId: 'evt-duplicate-1',
    });

    const res = await request(app)
      .post('/api/v1/payments/webhook')
      .set('x-webhook-signature', sig)
      .send(payload);

    expect(res.status).toBe(200);
    expect(res.body.data.deduplicated).toBe(true);
  });

  it('prevents duplicate refunds via idempotencyKey replay', async () => {
    const token = makeToken(UserRole.SUPPORT_AGENT);
    mockPrisma.refund.findUnique.mockResolvedValueOnce({
      id: 'refund-1',
      idempotencyKey: 'ref-key-123',
      amountCents: 14900,
      status: 'COMPLETED',
    });

    const res = await request(app)
      .post('/api/v1/returns/ret-1/refund')
      .set('Authorization', `Bearer ${token}`)
      .send({ idempotencyKey: 'ref-key-123' });

    expect(res.status).toBe(200);
    expect(res.body.idempotentReplay).toBe(true);
  });

  it('replays existing order on duplicate checkout idempotencyKey', async () => {
    const token = makeToken(UserRole.CUSTOMER);
    mockPrisma.order.findUnique.mockResolvedValueOnce({
      id: 'order-existing',
      status: 'PENDING_PAYMENT',
      totalCents: 14900,
    });

    const res = await request(app)
      .post('/api/v1/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({
        idempotencyKey: 'checkout-key-001',
        shippingAddress: {
          line1: '123 Market St',
          city: 'San Francisco',
          state: 'CA',
          postalCode: '94105',
          country: 'US',
        },
      });

    expect(res.status).toBe(200);
    expect(res.body.idempotentReplay).toBe(true);
    expect(res.body.data.id).toBe('order-existing');
  });
});
