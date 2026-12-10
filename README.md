# personal-agent

A personal agent built on the **Claude Agent SDK** that

1. writes a **morning brief** every day over configurable **topics** (Markets, University, … — topics are rows in the DB), plus a daily alert check (watchlist drops, upcoming deadlines), and
2. lets you **chat** with it: search and summarise email, ask about your watchlist, and draft emails that are **sent only after you approve them** in the app.

It is agent-first: code provides tools, permissions, hooks, skills and prompts; the agent decides which tools to call. It is also a practice project for the SDK — see [`docs/learning-map.md`](docs/learning-map.md) for where each concept (prompting, context management, tools/MCP, skills, hooks, permissions, subagents, evals) lives.

## Architecture

```
            Tailscale
   PWA ───────────────► agent  (127.0.0.1:3000)          scheduler (no port)
                        NestJS + Fastify + Agent SDK       pg-boss cron ticks
                        chat SSE · brief · approvals       -> enqueue run-brief / run-alerts
                        consumes run-brief, run-alerts,    JobRun row per tick
                        execute-approved-action
                              │                                   │
                              └──────────── postgres ─────────────┘
                                  app tables + pg-boss queue
```

- **agent** — the only container with a port and the only one with Claude, Gmail and market credentials. Every run (chat, scheduled, approved send) calls the SDK's `query()` with options from `AgentOptions` in `libs/agent`.
- **scheduler** — cron only; it enqueues jobs and holds just `DATABASE_URL`. Crons run in `APP_TZ` (default `Asia/Tbilisi`; same setting in the agent): brief 07:30, alerts 21:00, every day. A run missed while the stack was down is caught up once on start.
- **postgres** — the only channel between containers (pg-boss jobs + `actions` table).

Run modes and what they may do:

| Mode             | Tools                           | `send_email`                                                        |
| ---------------- | ------------------------------- | ------------------------------------------------------------------- |
| `chat`           | read + write-reversible + gated | creates a PENDING approval, never sends                             |
| `scheduled`      | read + write-reversible         | not available                                                       |
| `execute-action` | `send_email` only               | sends only if the `sendGuard` hook matches the APPROVED row exactly |

Details, C4 diagrams and sequences: [`docs/architecture.md`](docs/architecture.md). Rules for contributors (and Claude): [`CLAUDE.md`](CLAUDE.md).

```
apps/agent       HTTP API + all agent runs        (@agent/agent-app)
apps/scheduler   cron -> enqueue                  (@agent/scheduler-app)
apps/web         PWA (React), contract-only
libs/agent       AgentOptions, ToolRegistry, run profiles, hooks, prompts/, skills/, subagents
libs/core        ports, domain types, DI tokens, ScheduledJob, alert rules (imports nothing)
libs/contracts   zod: env, job payloads, HTTP/SSE contract
libs/db          Prisma schema, migrations (incl. topic seed), repositories
libs/queue       pg-boss adapter + job names
libs/gmail       GmailRestMailReader / GmailRestMailSender / GoogleTokenService
libs/market      FinnhubMarketData
evals/           eval cases (fixtures) + runner against the real agent (pnpm eval)
```

## Prerequisites

- Node **22 LTS** (see `.nvmrc`), pnpm 9 (`corepack enable`)
- Docker
- A Claude Code OAuth token (`claude setup-token`), a Google OAuth client with read and send refresh tokens for both accounts, a Finnhub key

## Run locally

```bash
# 1. install
pnpm install

# 2. env files from the examples — fill them in; never commit the real files
cp .env.db.example        .env.db
cp .env.agent.example     .env.agent
cp .env.scheduler.example .env.scheduler
# for host-side dev point DATABASE_URL at localhost, e.g.
#   postgresql://agent:change_me@localhost:5432/agent?schema=public

# 3. Postgres only (dev overlay publishes it on 127.0.0.1:5432)
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres

# 4. Prisma client + migrations (creates tables and seeds the Markets/University topics).
#    The db:* scripts read DATABASE_URL from .env.agent — no separate libs/db/.env.
pnpm db:generate
pnpm db:migrate

# 5. run each container's app in its own terminal
pnpm dev:agent       # http://127.0.0.1:3000/api/health
pnpm dev:scheduler

# smoke run against the real Gmail/Finnhub/Claude (prints a short secret-free report;
# needs Postgres on 127.0.0.1:5432 — the dev overlay in step 3 publishes it)
pnpm smoke

# optional: the PWA against the real API
VITE_API_MODE=http pnpm --filter @agent/web dev
```

Env files in use: `.env.agent`, `.env.scheduler`, `.env.db` (containers) and optionally `apps/web/.env` (PWA dev server).

Startup fails fast if a required variable is missing, and if `ANTHROPIC_API_KEY` is set (auth is the OAuth token only).

## Full stack (production-shaped)

```bash
cp .env.db.example .env.db && cp .env.agent.example .env.agent && cp .env.scheduler.example .env.scheduler
# fill in; DATABASE_URL host must be "postgres" (the service name)
docker compose up --build -d
docker compose ps        # agent + scheduler + postgres, with healthchecks
```

The agent applies migrations on start and serves the PWA at `/`. Its port is bound to `127.0.0.1:3000`; reach it from your devices over Tailscale (e.g. `tailscale serve 3000`).

## API

| Method | Path                          |                                                                                                    |
| ------ | ----------------------------- | -------------------------------------------------------------------------------------------------- |
| `POST` | `/api/chat`                   | SSE stream (`token`, `tool`, `done {sessionId}`, `error`). Send `sessionId` back to continue.      |
| `GET`  | `/api/brief/latest`           | The single kept brief                                                                              |
| `POST` | `/api/brief/run`              | Enqueue a brief now                                                                                |
| `POST` | `/api/alerts/run`             | "Run alerts now": today's alert check (items already notified today are skipped)                   |
| `GET`  | `/api/jobs/recent`            | Last 20 job runs: status, duration, error, outcome (what was queued / notified)                    |
| `GET`  | `/api/actions?status=PENDING` | Drafts awaiting approval                                                                           |
| `POST` | `/api/actions/:id/approve`    | Explicit approval -> enqueues `execute-approved-action`                                            |
| `POST` | `/api/actions/:id/reject`     |                                                                                                    |
| `GET`  | `/api/health`                 | DB, accounts, push devices, pg-boss self-check (agent + scheduler)                                 |
| `POST` | `/api/admin/run-tick/:job`    | Run `morning-brief` / `daily-alerts` exactly as the cron does. 127.0.0.1 inside the container only |

Run a tick on the server (the request must come from inside the agent container; through the published port it arrives from the Docker gateway and is refused):

```bash
docker compose exec agent node -e "fetch('http://127.0.0.1:3000/api/admin/run-tick/morning-brief',{method:'POST'}).then(async r=>console.log(r.status,await r.text()))"
```

Schemas: `libs/contracts/src/web.ts`.

## Topics

A topic is a row: `name`, `enabled`, `skill` (comma-separated skill names), `instructions`, `allowedTools`. The morning brief runs over all enabled topics, so adding one is an `INSERT`, not a code change. Seeds: **Markets** (`stock-research`) and **University** (`inbox-triage,deadline-extraction`).

## Enforced architecture rules

`pnpm lint` fails on boundary violations:

- apps never import each other;
- `apps/scheduler` may not import `@agent/agent`, `@agent/gmail/*` or `@agent/market`;
- `libs/agent` may not import concrete adapters; `libs/core` imports nothing; `apps/web` imports only `@agent/contracts`.

Try it without editing a file:

```bash
echo "import '@agent/agent';" | pnpm exec eslint --stdin --stdin-filename apps/scheduler/src/x.ts
# error  '@agent/agent' import is restricted ... apps/scheduler only enqueues jobs ...
```

## Accepted risk

The Gmail **send** refresh tokens live in the agent container, next to the agent loop. This is accepted, mitigated by: explicit per-email approval in the app, the exact-match `sendGuard` hook (plus a handler re-check), `execute-action` runs that expose only `send_email`, and Tailscale-only access to the single loopback-bound port.

## Scripts

| Script                                                    |                                                                     |
| --------------------------------------------------------- | ------------------------------------------------------------------- |
| `pnpm dev:agent` / `pnpm dev:scheduler`                   | run with watch (SWC)                                                |
| `pnpm build`                                              | `tsc -b` over all libs + apps                                       |
| `pnpm lint`                                               | ESLint incl. boundaries                                             |
| `pnpm test`                                               | Vitest                                                              |
| `pnpm test:integration`                                   | scheduled path against real Postgres + pg-boss (Docker)             |
| `pnpm eval`                                               | eval cases against the real agent with fixture data (`evals/`)      |
| `pnpm smoke`                                              | real-services smoke run, always a dry run (nothing written or sent) |
| `pnpm db:generate` / `pnpm db:migrate` / `pnpm db:deploy` | Prisma (`DATABASE_URL` from `.env.agent`)                           |
| `pnpm docker:up` / `pnpm docker:down`                     | full stack                                                          |

## Tech stack

TypeScript, NestJS 11 (Fastify), Claude Agent SDK, Prisma 6 + PostgreSQL 17, pg-boss 10, zod, Vitest, React PWA, Docker (multi-stage, arm64/amd64, non-root).
