<<<<<<< HEAD
# MarketSphere — Multi-Vendor Commerce, Inventory & Order Platform

MarketSphere is a full-stack, modular multi-vendor marketplace implementing all **15 mandatory assessments** for Project 04.

## Architecture
- **Frontend (`apps/web`)**: Next.js App Router, TypeScript, Tailwind CSS, TanStack Query, Zod.
- **Core Backend (`apps/api`)**: Node.js, Express, TypeScript, Prisma, PostgreSQL, Redis/BullMQ, Swagger/OpenAPI.
- **Python Service (`apps/python-service`)**: Python 3, FastAPI, Pydantic, pytest (Pricing, Commissions, Bulk CSV Feed Normalization, Recommendations).
- **Infrastructure**: Docker Compose (`backend_net` + `frontend_net`), Nginx HTTPS reverse proxy, GitHub Actions CI/CD.

See [docs/architecture.md](docs/architecture.md) and [docs/assessments/README.md](docs/assessments/README.md).

## Quick Start (Local Development)

### 1. Environment Setup
```bash
cp .env.example .env
```

### 2. Run with Docker Compose
```bash
docker compose up --build -d
```

### 3. Run Database Migrations & Seed Data
```bash
npm --prefix apps/api run prisma:migrate
npm --prefix apps/api run prisma:seed
```

### 4. Run Automated Tests
```bash
# Core API tests (Vitest + Supertest)
npm run test:api

# Frontend UI tests (Vitest + React Testing Library)
npm run test:web

# Python Pricing & Recommendation tests (pytest)
npm run test:python
```

## API Documentation
- **Swagger UI**: `http://localhost:4000/api/docs`
- **OpenAPI JSON**: `http://localhost:4000/api/openapi.json`
- **Postman Collection**: `docs/postman/marketsphere.postman_collection.json`

## Pushing to GitHub
1. Create a new repository on GitHub (e.g., `marketsphere`).
2. Link and push all commits:
```bash
git remote add origin https://github.com/<your-username>/marketsphere.git
git push -u origin main
```
=======
# Marketsphare
>>>>>>> 666e08bf7508a92afe49badb08dc7e5840ea6e8b
