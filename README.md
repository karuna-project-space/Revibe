# Revibe

AI-powered wellness & lifestyle commerce platform — unified marketplace for salons, gyms, spas, yoga studios, beauty clinics, and wellness centers.

> See [docs/PRD.md](docs/PRD.md) for the full product requirements & architecture document.

---

## Monorepo layout

```
revibe/
├── apps/
│   ├── mobile/      React Native + Expo customer app
│   ├── admin/       Next.js 15 admin console
│   ├── merchant/    Next.js 15 vendor portal
│   ├── api/         FastAPI primary backend (Python)
│   └── realtime/    NestJS realtime / WebSocket service
├── packages/
│   ├── tsconfig/        Shared TypeScript configs
│   ├── eslint-config/   Shared ESLint configs
│   └── shared-types/    Cross-app TypeScript domain types
├── infra/
│   └── docker/      Local Docker Compose stack (Postgres, Redis, OpenSearch)
├── docs/            PRD, architecture notes, ADRs
└── .github/         CI workflows
```

JS/TS apps and packages are orchestrated with **pnpm workspaces + Turborepo**. The Python `apps/api` uses **uv** and is intentionally outside the pnpm workspace.

---

## Prerequisites

- **Node.js** ≥ 20.11
- **pnpm** ≥ 9 (`npm i -g pnpm`)
- **Python** ≥ 3.12
- **uv** (`curl -LsSf https://astral.sh/uv/install.sh | sh`)
- **Docker** + Docker Compose

---

## Quick start

```bash
# 1. Install JS/TS deps
pnpm install

# 2. Set up env
cp .env.example .env

# 3. Start local infra (Postgres, Redis, OpenSearch)
pnpm infra:up

# 4. Run the Python API
cd apps/api && uv sync && uv run uvicorn app.main:app --reload

# 5. In separate terminals — run frontends
pnpm --filter @revibe/admin dev
pnpm --filter @revibe/merchant dev
pnpm --filter @revibe/mobile start
pnpm --filter @revibe/realtime dev
```

---

## Tech stack

| Layer            | Tech                                                |
| ---------------- | --------------------------------------------------- |
| Mobile           | React Native, Expo, TypeScript, Zustand, TanStack Query, NativeWind |
| Web              | Next.js 15 (App Router), TypeScript, Tailwind, ShadCN UI |
| Primary API      | Python 3.12, FastAPI, SQLAlchemy 2 (async), Alembic |
| Realtime         | NestJS, Socket.IO, BullMQ                           |
| Database         | PostgreSQL 16 (with PostGIS for geo)                |
| Cache / Queues   | Redis 7                                             |
| Search           | OpenSearch                                          |
| Storage / CDN    | AWS S3 + CloudFront                                 |
| Infra            | Docker, Kubernetes (ECS-ready), Terraform           |
| Observability    | Sentry, Prometheus, Grafana, ELK                    |

---

## Architecture philosophy

Modular monolith now, microservice-ready later. See [docs/PRD.md §4 & §11](docs/PRD.md) for the phased extraction plan.

---

## Status

🚧 **Pre-alpha** — this is a scaffolded skeleton. No business logic yet.
