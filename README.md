# personal-agent

A personal assistant built as a small **monorepo of three NestJS services + a
Postgres database**, deployed as one Docker Compose stack on a single VM.

This repository is at milestone **M1**: the skeleton — structure, wiring and
conventions. No business features are implemented yet; adapters are stubs with
`TODO` bodies.

## Architecture (summary)

Three services that **never call each other** — they communicate only through
Postgres:

| Service | Kind | Ports | Gmail tokens | Role |
| --- | --- | --- | --- | --- |
| `api` | NestJS + Fastify | `127.0.0.1:3000` | READ only | HTTP, enqueues jobs, owns migrations |
| `worker` | NestJS standalone | none | READ only | consumes jobs, runs cron |
| `sender` | NestJS standalone | none | **SEND only** | executes approved actions |
| `postgres` | Postgres 17 | none (dev: `5432`) | — | data + `pg-boss` queue + NOTIFY |

- **Jobs:** `pg-boss` queue — `api` enqueues, `worker` consumes/schedules.
- **Approvals:** `actions` table + `LISTEN/NOTIFY action_approved` (60s poll
  fallback), consumed by `sender`.

Full diagrams (containers, components, approval flow, deployment) are in
[docs/architecture.md](docs/architecture.md).

### Ports & adapters

`libs/core` holds **ports** (interfaces) with zero dependencies. Adapters live
in the other `libs/*`. Apps bind adapters to ports via Nest DI **tokens** and
inject the interface, never the concrete class.

```
apps/api        NestJS HTTP (Fastify)
apps/worker     NestJS standalone (createApplicationContext)
apps/sender     NestJS standalone — the only Gmail SEND holder
apps/web        PWA placeholder (M6)
libs/core       domain types + ports (zero deps)
libs/contracts  zod schemas + inferred types
libs/db         Prisma schema, PrismaService, repositories
libs/queue      pg-boss JobQueue adapter + job-name constants
libs/gmail      reader/sender adapter stubs (two entry points)
libs/market     Finnhub MarketDataProvider stub
libs/agent      Agent SDK wrapper placeholder
docker/         one multi-stage Dockerfile per service
```

## Prerequisites

- Node **22 LTS** (see `.nvmrc`)
- pnpm 9 (`corepack enable` or `npm i -g pnpm@9`)
- Docker (for Postgres and/or the full stack)

## Local development

Run Postgres in Docker and the services on your host:

```bash
# 1. install dependencies
pnpm install

# 2. create local env files from the examples (never commit real ones)
cp .env.db.example     .env.db
cp .env.app.example    .env.app
cp .env.worker.example .env.worker
cp .env.sender.example .env.sender
# point DATABASE_URL at localhost for host-side dev, e.g.
#   postgresql://agent:change_me@localhost:5432/agent?schema=public

# 3. start Postgres only (dev overlay publishes it on 127.0.0.1:5432)
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres

# 4. generate the Prisma client and apply migrations
pnpm db:generate
pnpm db:migrate        # prisma migrate dev

# 5. run each service in its own terminal
pnpm dev:api
pnpm dev:worker
pnpm dev:sender
```

## Full stack (production-shaped)

Builds all three images and runs everything on one internal network. Only `api`
is published, on loopback. `api` applies migrations on start.

```bash
cp .env.db.example .env.db && cp .env.app.example .env.app \
  && cp .env.worker.example .env.worker && cp .env.sender.example .env.sender
# fill in real values; DATABASE_URL host should be "postgres" (the service name)

docker compose up --build        # or: pnpm docker:up  (detached)
```

## Manual wiring check (ping)

With the stack (or local dev) running:

```bash
curl -X POST http://localhost:3000/jobs/ping
# -> {"enqueued":true,"jobId":"..."}
```

The `worker` log then shows the consumed job, e.g.:

```
LOG [PingJobHandler] ping job received: {"message":"ping","at":"..."}
```

This proves the path **api → Postgres (pg-boss) → worker** with no direct call
between services. The scheduled `heartbeat` (every 5 minutes) logs on its own
and proves cron works.

Health check:

```bash
curl http://localhost:3000/health     # -> {"status":"ok","db":"up"}
```

## Enforced architecture rules

Import boundaries are enforced by ESLint (`eslint.config.mjs`), not just
documented:

- `api` / `worker` may **not** import `@agent/gmail/sender` or any other app.
- `sender` may use `@agent/gmail/sender` but no other app.
- `libs/core` imports nothing from the monorepo.

Verify a violation fails lint:

```bash
# temporarily add a forbidden import to the READ side
printf "import '@agent/gmail/sender';\n%s" "$(cat apps/api/src/app.module.ts)" \
  > apps/api/src/app.module.ts

pnpm lint
# ✖ error  '@agent/gmail/sender' import is restricted ... no-restricted-imports

git checkout -- apps/api/src/app.module.ts   # revert
```

Dependencies are also kept strict per package: each app's `package.json`
declares only what it uses (e.g. `api`/`worker` do not depend on `@agent/gmail`
at all; only `sender` does).

## Scripts

| Script | What it does |
| --- | --- |
| `pnpm dev:api` / `dev:worker` / `dev:sender` | run a service with `tsx watch` |
| `pnpm build` | `tsc -b` across all packages (project references) |
| `pnpm lint` | ESLint (incl. import-boundary rules) |
| `pnpm test` | Vitest |
| `pnpm db:generate` | `prisma generate` |
| `pnpm db:migrate` | `prisma migrate dev` |
| `pnpm docker:up` / `docker:down` | full stack up (build, detached) / down |

## Tech stack

TypeScript (strict) · pnpm workspaces · Node 22 · NestJS 11 (Fastify for `api`)
· Prisma + PostgreSQL 17 · pg-boss · zod · nestjs-pino · Vitest · ESLint +
Prettier · Docker multi-stage (arm64/amd64).
