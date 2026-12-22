# DeployFlow

A full-stack deployment management platform integrating GitHub, Docker and CI/CD automation to build, deploy, monitor and roll back applications.

## Day 1 foundation

- pnpm workspace monorepo
- React + TypeScript + Vite dashboard
- Express + TypeScript API with a health endpoint
- PostgreSQL 16 and Redis 7 via Docker Compose
- Prisma schema baseline
- BullMQ worker bootstrap
- Shared TypeScript contracts

## Architecture

```text
React dashboard ──HTTP──> Express API ──> PostgreSQL
                              │
                              └──> Redis / BullMQ ──> Worker
                                                       │
                                             Restricted build runner
                                                       │
                                                App containers
```

The build runner is a separate trust boundary. Do not mount the host Docker socket into a publicly reachable API container or execute untrusted repository code inside the API process. The first implementation should run only trusted repositories until runner isolation, resource limits, network policy, and timeouts are implemented.

## Requirements

- Node.js 20.19+ or 22.12+
- pnpm 10
- Docker Desktop (or Docker Engine) with Compose

## Local setup (PowerShell)

```powershell
corepack enable
pnpm install
Copy-Item .env.example .env
docker compose up -d
pnpm --filter @deployflow/backend db:generate
pnpm --filter @deployflow/backend db:migrate
```

Start each process in a separate terminal:

```powershell
pnpm dev:backend
pnpm dev:worker
pnpm dev:frontend
```

- Dashboard: http://localhost:5173
- API health: http://localhost:4000/api/health

## Current scope

This commit is the Day 1 infrastructure scaffold. Authentication, GitHub App/OAuth, verified webhooks, deployment execution, logs, rollback, and monitoring are planned next; they are not implemented yet.
