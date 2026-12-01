# MarketSphere — 15 Mandatory Assessments Index

| # | Assessment | Implementation Location | Verification |
|---|---|---|---|
| 01 | Marketplace storefront & seller UI | `apps/web/src/app/` | `npm --prefix apps/web test` & `build` |
| 02 | Commerce backend APIs | `apps/api/src/modules/` | `npm --prefix apps/api test` |
| 03 | Commerce database model | `apps/api/prisma/schema.prisma`, `migrations/`, `seed.ts` | `prisma generate` + SQL constraints |
| 04 | Marketplace security | `apps/api/src/middleware/` (JWT, RBAC, rateLimit, upload) | `apps/api/tests/commerce.test.ts` |
| 05 | Python pricing & feed engine | `apps/python-service/app/pricing_engine.py` | `pytest apps/python-service/tests/test_pricing_feed.py` |
| 06 | FastAPI recommendation service | `apps/python-service/app/recommender.py` | `pytest apps/python-service/tests/test_recommendations.py` |
| 07 | Inventory reservation engine | `apps/api/src/modules/inventory/inventory.service.ts` | `FOR UPDATE` + `StockLedger` + `reservationWorker.ts` |
| 08 | Commerce third-party integrations | `apps/api/src/integrations/` (webhooks, email, storage, retry) | `apps/api/tests/commerce.test.ts` |
| 09 | Docker marketplace environment | `docker-compose.yml`, `apps/*/Dockerfile` | `docker compose build` |
| 10 | Git collaboration & reviews | `.github/CODEOWNERS`, `.github/PULL_REQUEST_TEMPLATE.md` | Branch/PR workflow & commit history |
| 11 | Marketplace CI/CD | `.github/workflows/ci.yml` | GitHub Actions pipeline |
| 12 | Commerce test suite | `apps/api/tests/`, `apps/web/src/__tests__/`, `apps/python-service/tests/` | Vitest + Supertest + RTL + pytest |
| 13 | Marketplace API documentation | `apps/api/src/docs/openapi.ts`, `docs/postman/marketsphere.postman_collection.json` | `/api/docs` Swagger UI |
| 14 | Marketplace deployment | `infra/nginx/nginx.conf`, `infra/scripts/backup-db.sh` | TLS reverse proxy + DB backup verification |
| 15 | Marketplace incident simulation | `docs/assessments/15-marketplace-incident-simulation.md` | Regression tests & RCA |
