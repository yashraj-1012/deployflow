# DeployFlow

A full-stack deployment management platform integrating GitHub, Docker and CI/CD automation to build, deploy, monitor and roll back applications.

## Current implementation

- pnpm workspace monorepo with React + TypeScript + Vite dashboard.
- Express + TypeScript API, PostgreSQL and Prisma.
- Verified GitHub push webhooks with delivery-id idempotency.
- BullMQ/Redis deployment queue and a worker.
- Worker fetches an exact public Git commit and builds its root Dockerfile into a local image.
- Build output is retained (last 64 KiB) with deployment state and local Docker image ID.
- Worker launches the built image as a managed local container, allocates a loopback-only host port, and waits for its TCP port to become reachable.
- Successful deployments persist container ID, exposed port, host port, and a local deployment URL; the dashboard links to that URL.

## Local setup

Requirements: Node.js 20.19+ or 22.12+, pnpm 10, Git, Docker Desktop/Engine.

Configure `DEPLOYFLOW_TRUSTED_REPOSITORIES` in `apps/worker/.env` with a comma-separated allowlist. For the local demo:

```dotenv
DEPLOYFLOW_TRUSTED_REPOSITORIES=yashraj-1012/deployflow
```

Only add repositories whose Dockerfiles and build steps you trust. Docker builds execute repository-controlled instructions. This local worker invokes the Docker daemon and is **not a production isolation boundary**. Do not expose it to untrusted users or repositories. Production requires a separate hardened runner host/VM with network egress policy, resource quotas, job timeouts, and no access to application secrets.

## Deployment lifecycle

```text
QUEUED -> BUILDING -> BUILT -> DEPLOYING -> SUCCESS
                   -> FAILED
```

The worker builds an image, starts a container, and verifies TCP readiness on its exposed port. The generated URL is local to the machine running the Docker daemon (127.0.0.1); it is not public internet hosting. HTTP-level health checks, traffic routing, rollback, environment-variable configuration, and production-grade runner isolation remain future work.
