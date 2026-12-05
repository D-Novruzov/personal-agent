# Personal Agent — Architecture

> Status: **M1 (skeleton)**. Structure, wiring and conventions only — no
> business features yet.

Three NestJS services plus Postgres, deployed as one Docker Compose stack on a
single VM. **Services never call each other.** All communication goes through
Postgres:

- **Jobs** — a `pg-boss` queue (schema `pgboss`). `api` enqueues; `worker`
  consumes and runs cron schedules.
- **Approvals** — an `actions` table plus a `LISTEN/NOTIFY` channel
  (`action_approved`) with a 60-second polling fallback, consumed by `sender`.

Token placement is a hard rule:

- `api` and `worker` hold **Gmail READ** refresh tokens only.
- `sender` is the **only** service with **Gmail SEND** refresh tokens.
- Only `api` exposes a port, bound to `127.0.0.1:3000`.

## Container diagram

```mermaid
flowchart TB
    user([User / PWA browser])

    subgraph vm["Single VM — Docker Compose (one internal network)"]
        api["api&nbsp;(NestJS + Fastify)<br/>:3000 → 127.0.0.1 only<br/>Gmail READ tokens"]
        worker["worker&nbsp;(NestJS standalone)<br/>no ports<br/>Gmail READ tokens"]
        sender["sender&nbsp;(NestJS standalone)<br/>no ports<br/>Gmail SEND tokens"]
        pg[("postgres 17<br/>data + pgboss queue + notify")]
    end

    gmailR[[Gmail API — read]]
    gmailS[[Gmail API — send]]
    finnhub[[Finnhub API]]

    user -->|HTTPS → reverse proxy| api

    api -->|enqueue jobs / write actions| pg
    worker -->|consume jobs, cron| pg
    sender -->|LISTEN action_approved + poll| pg

    api -.read.-> gmailR
    worker -.read.-> gmailR
    worker -.quotes/news.-> finnhub
    sender -.send.-> gmailS

    %% No edges between api, worker, sender: they never call each other.
```

## Component diagram (ports & adapters)

`libs/core` holds **ports** (interfaces) and zero-dependency pattern bases.
Adapters live in other `libs/*`. Apps bind adapters to ports via Nest DI tokens
and inject the **interface**, never the concrete class.

```mermaid
flowchart LR
    subgraph core["libs/core (ports — zero deps)"]
        MR[/MailReader/]
        MS[/MailSender/]
        MDP[/MarketDataProvider/]
        JQ[/JobQueue/]
        REPOS[/Repositories/]
        EXEC[/ExecutorRegistry · SendGuard · AlertRule · ScheduledJob/]
    end

    subgraph adapters["adapters (libs/*)"]
        gReader["@agent/gmail/reader<br/>GmailReader"]
        gSender["@agent/gmail/sender<br/>GmailSender"]
        finn["@agent/market<br/>FinnhubMarketDataProvider"]
        boss["@agent/queue<br/>PgBossQueue"]
        prisma["@agent/db<br/>Prisma repositories"]
    end

    subgraph apps["apps"]
        api2["api"]
        worker2["worker"]
        sender2["sender"]
    end

    gReader -.implements.-> MR
    gSender -.implements.-> MS
    finn -.implements.-> MDP
    boss -.implements.-> JQ
    prisma -.implements.-> REPOS

    api2 -->|JOB_QUEUE, repos| core
    worker2 -->|JOB_QUEUE, repos| core
    sender2 -->|MAIL_SENDER, EXECUTOR_REGISTRY, repos| core

    api2 --- boss
    api2 --- prisma
    worker2 --- boss
    worker2 --- prisma
    sender2 --- prisma
    sender2 --- gSender

    %% Enforced by ESLint: api/worker must NOT import @agent/gmail/sender.
```

## Approval flow (LISTEN/NOTIFY)

```mermaid
sequenceDiagram
    participant A as api
    participant DB as postgres (actions)
    participant S as sender

    A->>DB: INSERT action (status = PENDING)
    Note over A,DB: Later, a human approves via api
    A->>DB: UPDATE action SET status = APPROVED
    DB-->>DB: trigger: pg_notify('action_approved', id)
    DB-->>S: NOTIFY action_approved, <id>
    S->>DB: load action, run executor, UPDATE status = SENT/FAILED
    Note over S: 60s poll is a fallback if a NOTIFY is missed
```

## Deployment diagram

```mermaid
flowchart TB
    subgraph host["VM (linux/arm64 or amd64)"]
        proxy["reverse proxy / TLS<br/>(out of scope for M1)"]

        subgraph net["docker network: internal (bridge)"]
            capi["container: api<br/>ports 127.0.0.1:3000:3000<br/>env_file .env.app<br/>entrypoint: prisma migrate deploy → node"]
            cworker["container: worker<br/>no ports<br/>env_file .env.worker"]
            csender["container: sender<br/>no ports<br/>env_file .env.sender"]
            cpg["container: postgres 17<br/>no published ports<br/>env_file .env.db<br/>volume: pgdata"]
        end
    end

    proxy --> capi
    capi --> cpg
    cworker --> cpg
    csender --> cpg

    cworker -. depends_on .-> capi
    csender -. depends_on .-> capi
    capi -. depends_on healthy .-> cpg
```

Notes:

- `api` runs `prisma migrate deploy` in its entrypoint before starting, so
  `worker` and `sender` `depends_on` `api` having started.
- `docker-compose.dev.yml` additionally publishes Postgres on
  `127.0.0.1:5432` for local development; production never exposes it.

## Milestone map (where things land next)

| Area | Lib / app | M1 state |
| --- | --- | --- |
| Domain ports | `libs/core` | interfaces + pattern bases ✅ |
| Schemas | `libs/contracts` | env/jobs/actions/DTO zod ✅ |
| Persistence | `libs/db` | schema, repos, migrations, NOTIFY trigger ✅ |
| Queue | `libs/queue` | pg-boss adapter + ping/heartbeat ✅ |
| Gmail | `libs/gmail` | reader/sender adapter stubs (TODO bodies) |
| Market | `libs/market` | Finnhub stub (TODO body) |
| Agent SDK | `libs/agent` | README placeholder |
| PWA | `apps/web` | README placeholder (M6) |
