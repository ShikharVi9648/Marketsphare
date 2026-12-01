# Assessment 15 – Marketplace Incident Simulation & RCA

This document records the Root Cause Analysis (RCA), fixes, and regression verification for the 6 production-style marketplace incidents.

## Incident 1: Overselling Last Item Under Concurrent Checkout
- **Root Cause**: Non-atomic read-then-write stock checks allow two concurrent transactions to read `available = 1` and both create orders.
- **Fix**: `InventoryService.reserveStock` in `apps/api/src/modules/inventory/inventory.service.ts` acquires PostgreSQL row-level locks (`SELECT ... FOR UPDATE`) inside a transaction, combined with DB `CHECK ("reserved" <= "onHand")`.
- **Verification**: Second concurrent transaction receives `409 CONFLICT`; DB constraint prevents negative available stock.

## Incident 2: Stale Stock Held by Abandoned Checkouts
- **Root Cause**: Unpaid orders hold `reserved` stock indefinitely if no expiry sweeper runs.
- **Fix**: `StockReservation.expiresAt` (15-minute TTL) + `BullMQ` repeating job (`apps/api/src/jobs/reservationWorker.ts`) and `POST /api/v1/inventory/expire-stale` releasing expired reservations idempotently.

## Incident 3: Payment/Order State Mismatch & Duplicate Webhooks
- **Root Cause**: Retried payment webhooks can re-trigger order state transitions or double-deduct stock.
- **Fix**: `PaymentEvent.providerEventId` unique constraint + `verifyWebhookSignature` HMAC check in `apps/api/src/modules/payments/payments.routes.ts`. Replayed events return `{ deduplicated: true }`.
- **Regression Test**: `apps/api/tests/commerce.test.ts` (`deduplicates duplicate payment webhook events safely`).

## Incident 4: Slow Catalog Search
- **Root Cause**: Unindexed filtering on `Product(isPublished, category, title)` and unbounded page sizes.
- **Fix**: Composite index `idx_product_published_category_title` in `apps/api/prisma/migrations/0001_integrity_constraints/migration.sql` + enforced pagination (`limit <= 50`).

## Incident 5: Failed Shipping Callback
- **Root Cause**: Transient carrier webhook/API timeouts causing dropped tracking updates.
- **Fix**: `withTimeoutAndRetry` exponential backoff (`apps/api/src/integrations/resilience.ts`) and `ShipmentEvent.providerEventId` unique deduplication.

## Incident 6: Duplicate Refund Issuance
- **Root Cause**: Support agent double-click or client retry issuing two refunds for the same return.
- **Fix**: `Refund.idempotencyKey` unique constraint + `ReturnStatus.REFUNDED` guard in `apps/api/src/modules/returns/returns.routes.ts`.
- **Regression Test**: `apps/api/tests/commerce.test.ts` (`prevents duplicate refunds via idempotencyKey replay`).
