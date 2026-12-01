# MarketSphere Architecture & Data Model

## 1. System Architecture

```mermaid
flowchart LR
  User["Customer / Seller / Admin Browser"] -->|"HTTPS"| Nginx["Nginx Reverse Proxy"]
  Nginx --> Web["Next.js App Router (apps/web)"]
  Nginx --> Api["Express Core API (apps/api)"]
  Api -->|"Prisma + SQL FOR UPDATE"| Postgres[("PostgreSQL (System of Record)")]
  Api -->|"Cache & BullMQ"| Redis[("Redis")]
  Api -->|"REST / JSON"| Py["FastAPI Pricing & Recs (apps/python-service)"]
```

## 2. Service Boundaries
- **Next.js (`apps/web`)**: Presentation layer only; never trusted for prices, stock, or authorization.
- **Express (`apps/api`)**: Authoritative business API owning users, sellers, catalog, carts, orders, stock reservations, payments, shipping, returns, and settlements.
- **FastAPI (`apps/python-service`)**: Stateless domain-specific engine for deterministic pricing/commissions, bulk CSV feed normalization, and product recommendations.
- **PostgreSQL**: System of record with `CHECK` constraints (`onHand >= 0`, `reserved <= onHand`) and row-level locking (`FOR UPDATE`).
- **Redis + BullMQ**: Asynchronous reservation expiry sweeper.

## 3. Core Checkout & Payment Flow

```mermaid
sequenceDiagram
  participant C as Customer
  participant API as Express API
  participant DB as PostgreSQL
  participant Pay as Payment Sandbox

  C->>API: POST /api/v1/checkout (idempotencyKey)
  API->>DB: BEGIN TRANSACTION
  API->>DB: SELECT ... FROM StockItem FOR UPDATE
  DB-->>API: Lock acquired, verify (onHand - reserved) >= qty
  API->>DB: Create Order + StockReservation (ACTIVE) + StockLedger
  API->>DB: COMMIT
  API-->>C: 201 Created (PENDING_PAYMENT)
  Pay->>API: POST /api/v1/payments/webhook (HMAC + providerEventId)
  API->>DB: Deduplicate providerEventId, mark PAID, commit reservation
```
