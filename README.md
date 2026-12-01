
# MarketSphere — Multi-Vendor Commerce, Inventory & Order Platform

MarketSphere is a full-stack, modular multi-vendor marketplace implementing all **15 mandatory assessments** for Project 04.

## Architecture
- **Frontend (`apps/web`)**: Next.js App Router, TypeScript, Tailwind CSS, TanStack Query, Zod.
- **Core Backend (`apps/api`)**: Node.js, Express, TypeScript, Prisma, PostgreSQL, Redis/BullMQ, Swagger/OpenAPI.
- **Python Service (`apps/python-service`)**: Python 3, FastAPI, Pydantic, pytest.
- **Infrastructure**: Docker Compose, Nginx HTTPS reverse proxy, GitHub Actions CI/CD.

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
