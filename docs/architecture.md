# Architecture

A personal agent that (1) writes a brief every morning over configurable **topics** and runs a daily
alert check, and (2) lets the user **chat** with it about those topics, search and summarise email,
and draft emails that are sent **only after explicit approval** in the app.

It is agent-first: business workflows are not hard-coded. Code supplies tools, permissions, hooks,
skills and prompts; the model decides which tools to call. Every run calls the SDK's
`query()` directly, with options built by one `AgentOptions` (`libs/agent/src/agent-options.ts`).

Three containers: **agent**, **scheduler**, **postgres**. Containers never call each other — they
communicate only through Postgres (pg-boss jobs and the `actions` table).

## 1. System context

```mermaid
C4Context
  title System context — personal-agent
  Person(user, "User", "Phone/laptop PWA, over Tailscale")
  System(pa, "personal-agent", "Scheduled briefs + chat agent with approval-gated email")
  System_Ext(claude, "Claude (Agent SDK)", "OAuth token auth")
  System_Ext(gmail, "Gmail API", "PERSONAL + UNIVERSITY; read and send grants")
  System_Ext(google, "Google OAuth", "Refresh -> access tokens")
  System_Ext(finnhub, "Finnhub", "Quotes, news, earnings")
  System_Ext(web, "Web", "WebSearch / WebFetch (researcher subagent)")

  Rel(user, pa, "Chat, read brief, approve/reject drafts", "HTTPS via Tailscale")
  Rel(pa, claude, "Agent loop", "Agent SDK")
  Rel(pa, gmail, "Search/read; send approved mail", "REST")
  Rel(pa, google, "Refresh tokens", "OAuth2")
  Rel(pa, finnhub, "Market data", "REST")
  Rel(pa, web, "Research", "HTTPS")
```

## 2. Containers

```mermaid
C4Container
  title Containers — only the agent exposes a port (127.0.0.1:3000)
  Person(user, "User", "PWA")
  Container_Boundary(host, "Docker host (Tailscale)") {
    Container(agent, "agent", "NestJS + Fastify + Agent SDK", "HTTP API (chat SSE, brief, approvals), serves the PWA, consumes run-brief / run-alerts / execute-approved-action. Every run: query() + AgentOptions.")
    Container(scheduler, "scheduler", "NestJS standalone", "pg-boss cron ticks; each tick enqueues one job and records a JobRun. No Claude/Gmail/market credentials.")
    ContainerDb(pg, "postgres", "PostgreSQL 17", "App tables (Prisma) + pg-boss schema")
  }
  System_Ext(ext, "Claude / Gmail / Google OAuth / Finnhub")

  Rel(user, agent, "HTTPS", "127.0.0.1:3000 via Tailscale")
  Rel(scheduler, pg, "schedule + enqueue jobs, JobRun rows")
  Rel(agent, pg, "consume jobs, read/write topics, briefs, actions, deadlines...")
  Rel(agent, ext, "SDK, REST")
```

| Container | Holds secrets                                                                              | Port             | Does                                           |
| --------- | ------------------------------------------------------------------------------------------ | ---------------- | ---------------------------------------------- |
| agent     | `CLAUDE_CODE_OAUTH_TOKEN`, Google client, Gmail read + send refresh tokens, Finnhub, VAPID | `127.0.0.1:3000` | API, chat, all agent runs, migrations on start |
| scheduler | `DATABASE_URL` only                                                                        | none             | cron -> enqueue                                |
| postgres  | DB credentials                                                                             | none (internal)  | storage + queue                                |

## 3. Components of `libs/agent`

```mermaid
C4Component
  title Components — libs/agent (used only by apps/agent)
  Container_Boundary(lib, "libs/agent") {
    Component(runner, "AgentOptions", "agent-options.ts", "Builds query() options per mode: system prompt, tools/allowedTools, hooks, skills, env, resume")
    Component(profiles, "Run profiles", "run-profiles.ts", "chat / scheduled / execute-action -> autonomy levels + built-ins")
    Component(registry, "ToolRegistry", "tool-registry.ts + tools/*", "name, zod schema, description, autonomy (read / write-reversible / gated)")
    Component(mcp, "In-process MCP server", "mcp-server.ts", "createSdkMcpServer per run")
    Component(guard, "sendGuard", "hooks/send-guard.ts", "PreToolUse: exact match vs APPROVED action")
    Component(pruner, "outputPruner", "hooks/output-pruner.ts", "PostToolUse ^mcp__agent__: updatedToolOutput")
    Component(status, "send status hook", "hooks/action-status.ts", "PostToolUse(+Failure): SENT / FAILED")
    Component(prompts, "Prompts", "prompts/*.md", "per-mode system prompts, task templates")
    Component(skills, "Skills", "apps/agent/agent-home/.claude/skills/*/SKILL.md", "SDK cwd + settingSources ['project']")
    Component(researcher, "researcher subagent", "agents/researcher.ts", "read tools + WebSearch/WebFetch, returns a summary")
    Component(env, "SDK env", "sdk-env.ts", "only CLAUDE_CODE_OAUTH_TOKEN, PATH, HOME")
  }
  Component_Ext(ports, "Ports (libs/core)", "MAIL_READER, MAIL_SENDER, MARKET_DATA, GOOGLE_TOKENS, repositories")

  Rel(runner, profiles, "selects tools by mode")
  Rel(runner, registry, "forMode(mode, allowedTools)")
  Rel(runner, mcp, "exposes tools")
  Rel(runner, guard, "registers")
  Rel(runner, pruner, "registers")
  Rel(runner, status, "registers")
  Rel(runner, prompts, "loads")
  Rel(runner, skills, "enables")
  Rel(runner, researcher, "defines")
  Rel(runner, env, "passes to SDK")
  Rel(registry, ports, "handlers call ports (DI tokens)")
```

### Run profiles (permissions)

See [permissions docs](https://code.claude.com/docs/en/agent-sdk/permissions); exact options per mode are asserted in `libs/agent/src/agent-options.spec.ts`.

| Mode             | Tools                                                   | send_email behaviour                                  |
| ---------------- | ------------------------------------------------------- | ----------------------------------------------------- |
| `chat`           | read + write-reversible + gated, Agent, WebSearch/Fetch | creates a PENDING action, returns "awaiting approval" |
| `scheduled`      | read + write-reversible, Agent, WebSearch/Fetch         | not available; sendGuard denies it anyway             |
| `execute-action` | `send_email` only, no built-ins, no skills/subagents    | sends only if sendGuard matches the APPROVED row      |

`permissionMode: 'dontAsk'` plus explicit `tools`/`allowedTools` lists: anything not listed is
denied. `settingSources: ['project']` with `cwd` = the agent home loads only its skills, never `~/.claude`.

## 4. Sequences

### Chat

```mermaid
sequenceDiagram
  autonumber
  participant U as PWA
  participant C as agent: ChatController
  participant S as Agent SDK query()
  participant T as Tools (MCP)
  participant DB as postgres
  U->>C: POST /api/chat {message, sessionId?}
  C->>S: query(prompt, AgentOptions.build('chat', {resume}))
  S->>T: search_emails / get_email ...
  T-->>S: trimmed text (outputPruner caps size)
  S->>T: send_email(...) [sendGuard: allow-draft]
  T->>DB: INSERT action (PENDING)
  T-->>S: "Draft saved... awaiting approval"
  S-->>C: SDK messages (stream_event, user, result)
  C-->>U: SSE: token, tool, ..., done {sessionId}
  Note over U,C: Session lives in the SDK only; no chat history in our DB.
```

### Language and voice

- `Settings.replyLanguage` (`auto` | `en` | `ka`, default `auto`): chat answers in the language of
  the user's message (`auto`) or always in the fixed language; scheduled runs (brief, notification
  text) use English for `auto`. Tickers, numbers, names and email subjects are never translated;
  prompts, skills and JSON keys stay English. Dictated email drafts keep their language.
- `Settings.voiceLanguage` (`en-US` | `ka-GE`, default `ka-GE`) is the speech-recognition language
  (never `navigator.language`); the chat's EN / ქა toggle changes it (optimistic, `PUT /api/settings`
  with just that field). Dictation fills the text box (interim + final); the user corrects it and
  taps Send. The request carries `voiceMode` and `voiceLanguage`; the server prepends
  `prompts/voice-note.md` ("dictated in Georgian (ka-GE); recognition may contain mistakes; answer in
  1–3 short sentences in Georgian, no Markdown").
- Speech output picks a `speechSynthesis` voice matching the reply's language (waiting for the async
  `voiceschanged` list on Android). Without one, nothing is read — never Georgian with an English
  voice — and the app says "No Georgian voice on this device; reply shown as text".

### Morning brief

```mermaid
sequenceDiagram
  autonumber
  participant Cron as pg-boss cron (scheduler only)
  participant Sch as scheduler: MorningBriefJob
  participant Q as pg-boss (postgres)
  participant J as agent: RunBriefConsumer
  participant F as Finnhub (MarketData port)
  participant R as query() (scheduled options)
  participant DB as postgres
  Cron->>Sch: tick "morning-brief" (07:30 APP_TZ)
  Sch->>DB: JobRun morning-brief RUNNING; already SUCCEEDED today? -> skipped
  Sch->>Q: enqueue run-brief, singletonKey brief:<local date> (1-day slot)
  Sch->>DB: JobRun SUCCEEDED
  Q->>J: run-brief
  J->>DB: JobRun run-brief RUNNING; enabled topics, watchlist, deadlines
  J->>F: quotes for the whole watchlist (sequential, paced)
  J->>J: DropAlertRule + market calendar -> <market> block
  J->>R: query(prompt with <market>, build('scheduled', {skills, allowedTools, outputSchema}))
  R->>R: agent: mail, news, deadlines (no quote calls)
  R-->>J: result: structured_output {markdown, flagged}
  J->>DB: upsert Brief
  J->>J: push "Morning brief" (code): due deadlines, top flagged items / "Nothing urgent today"
  J->>DB: AlertSent brief:scheduled (once per local day); JobRun SUCCEEDED + outcome
  Note over J: on the last attempt a failure pushes "Morning brief failed: <reason>" (job-failed:run-brief)
  Note over J: Adding a Topic row adds a section — no code change.
```

The push is built in code (`apps/agent/src/jobs/notification-text.ts`), in the scheduled language
(Settings `replyLanguage`: `ka` → Georgian, else English), after the brief is saved: deadlines due
inside the warning window first (re-read after the run), then the agent's `flagged` items (most
urgent first), at most three lines, else "Nothing urgent today"; it opens the Brief screen. A
scheduled brief notifies once per local day (`AlertSent` `brief:scheduled`); every "Brief me now"
run notifies. The outcome ("sent to 1 device(s)", "push failed: no devices subscribed", "already
notified today") is stored on the run's `JobRun`.

### Daily alerts

What must happen is done in code; the agent only writes the wording.

The scheduler's tick computes due (DeadlineWindowRule) and overdue (OverdueDeadlineRule, ≤ 7 days)
deadlines. The agent's `RunAlertsConsumer` pre-fetches quotes, applies `DropAlertRule` (no drop
alerts while US markets are closed: weekends, NYSE holidays, quotes older than the last session)
and removes items already notified today (`AlertSent`). **Every remaining candidate gets its own
push, sent by the consumer** with a deterministic title and body: `NVDA -7.10%` / "-7.10% today,
past your -5% alert. Price 92.90."; a deadline's title / "due Wed 20:00 — due in 6 h"; an overdue
one / "was due … — overdue". Each push records its key in `AlertSent` (one per kind, subject and
local date) only when a device accepted it.

For drops the agent may first add the cause (`AlertEnricher`: scheduled mode, `stock-research`
skill, `get_company_news` + `recall`, structured output `{items: [{key, body}]}`, 4-minute
timeout). Its body replaces the deterministic one when it arrives in time; a failure or timeout
only adds "agent wording failed (…); plain text sent" to the run's outcome. `notify_user` is
denied in scheduled runs (it stays in chat), so the agent can never send a duplicate.

"Run alerts now" (Settings, `POST /api/alerts/run`) queues the same payload the scheduler builds
(`DailyAlertsJob.alertsPayload`), with `trigger: "manual"` and the 120-second `alerts:manual` slot;
items already notified today are not sent again.

### Job flow and policies

```
scheduler (pg-boss schedule:true)            agent (pg-boss schedule:false)
morning-brief tick ── enqueue ──▶ run-brief ───────────┐
daily-alerts tick  ── enqueue ──▶ run-alerts ──────────┤ final failure
POST /api/brief/run ─ enqueue ──▶ run-brief            ├──────────────▶ job-failed ─▶ push
POST /actions/:id/approve ──────▶ execute-approved-action ┘
tick fails on its last attempt ─▶ notify-failure ─────────────────────────────────▶ push
POST /api/admin/run-tick/:job (agent, localhost) ─ same TickRunner as the cron ─▶ run-brief / run-alerts
```

| Queue                     | Retries          | Expires | Dead letter  | Idempotency key                                                       |
| ------------------------- | ---------------- | ------- | ------------ | --------------------------------------------------------------------- |
| `morning-brief` (tick)    | 2, after 60 s    | default | —            | —                                                                     |
| `daily-alerts` (tick)     | 2, after 60 s    | default | —            | —                                                                     |
| `run-brief`               | 1, after 600 s   | 30 min  | `job-failed` | `brief:<local date>` (1-day slot); manual `brief:manual` (120 s slot) |
| `run-alerts`              | 0                | 20 min  | `job-failed` | `alerts:<local date>` (1-day slot)                                    |
| `execute-approved-action` | 0 (never resend) | 10 min  | `job-failed` | `action:<id>` (1-hour slot)                                           |
| `job-failed`              | 0                | 5 min   | —            | notify once per queue per day (AlertSent)                             |
| `notify-failure`          | 2, after 60 s    | 5 min   | —            | `notify-failure:<tick>:<local date>` (1-day slot)                     |

- Policies live in `libs/queue/src/queue-policies.ts` and are applied with pg-boss
  `createQueue` + `updateQueue` (10.4: `createQueue` does nothing for an existing queue).
- **pg-boss options** come only from `pgBossOptions()` (`libs/queue/src/pg-boss-config.ts`), so the
  scheduler and the agent agree: `archiveCompletedAfterSeconds` is 2 days. pg-boss rejects a
  `singletonSeconds` larger than the archive interval (the default 12 h rejected every 1-day slot,
  so no scheduled run ever started); a slot only deduplicates while the earlier job is still in
  the job table. Every send-option shape lives in `libs/queue/src/send-options.ts`.
- **Startup self-check** (both containers): every queue policy and every send-option shape is run
  through pg-boss's own validation, and every policy queue is created. A problem is logged as an
  error; the agent's `GET /api/health` turns `degraded` (`queue.agent`), the scheduler records a
  FAILED `scheduler-self-check` JobRun (shown as `queue.scheduler` in the agent's health) and
  becomes unhealthy in `docker compose ps`.
- Idempotency, twice: a daily tick first checks our own `JobRun` table — if this tick already
  SUCCEEDED today (local date in APP_TZ) it records `skipped` and enqueues nothing. Then pg-boss's
  `singletonKey` + `singletonSeconds` slot (aligned to the Unix epoch; the local date in the key
  keeps days apart) catches a repeat that races past the check. A double tap on "Brief me now"
  within the same 2-minute slot gets `{status: "already_running"}`.
- Ticks run through `TickRunner` (`libs/queue/src/ticks`), shared by the scheduler's cron handler,
  its catch-up and the agent's `POST /api/admin/run-tick/:job` (accepted only from 127.0.0.1 inside
  the agent container: `docker compose exec agent …`). A tick that fails on its last attempt
  enqueues `notify-failure`; the scheduler holds no push keys, so the agent sends
  "Scheduled <job> failed" with the reason (once per tick per day).
- Permanent errors: a consumer whose payload fails zod validation records `FAILED` and returns
  without throwing — no retry, no dead letter. Every other failure is recorded and rethrown.
- Failed agent runs: the error is stored in words (`describeRunError`: a killed SDK subprocess,
  "terminated by signal SIGKILL" or exit 137, becomes "agent process was killed (SIGKILL; likely
  out of memory)"). On the last attempt `run-brief` and `run-alerts` push "<job> failed: <reason>"
  themselves (`job-failed:<queue>`, once per local day); earlier attempts record "failed; will
  retry". The dead letter (`job-failed`) uses the same key, so it only reaches the user when the
  consumer could not (e.g. the whole agent process died and pg-boss expired the job).
- Visibility: ticks and consumers each record a `JobRun` (consumers under their queue name) with
  an `outcome` line (what was enqueued or notified); `GET /api/jobs/recent` returns the last 20
  with status, duration, error and outcome, shown in Settings → Scheduled runs. Runs left `RUNNING` by a process
  that died (restart, out of memory) are marked FAILED when that container starts again.
- On scheduler start: schedules with no registered `ScheduledJob` are unscheduled; a job whose time
  today (APP_TZ) has passed without a successful run today runs once now (catch-up). Jobs are a
  Nest multi-provider (`SCHEDULED_JOBS`, `TicksModule`): a new job is a class plus one entry in `TICK_JOBS`.
- Only the scheduler's pg-boss runs the cron monitor (`schedule: true`).
- `pnpm test:integration` runs the scheduled path against a real Postgres and pg-boss
  (testcontainers, or `TEST_DATABASE_URL`).

### Approve -> send

```mermaid
sequenceDiagram
  autonumber
  participant U as PWA
  participant A as agent: ActionsController
  participant DB as postgres
  participant Q as pg-boss
  participant J as agent: ExecuteApprovedActionConsumer
  participant R as query() (execute-action options)
  participant G as sendGuard (PreToolUse)
  participant M as Gmail (send)
  U->>A: POST /api/actions/:id/approve
  A->>DB: UPDATE ... SET APPROVED WHERE status=PENDING (atomic)
  A->>Q: enqueue execute-approved-action {actionId} (exactly once)
  Q->>J: execute-approved-action
  J->>R: query(prompt, build('execute-action', {actionId}))
  R->>G: send_email(args)
  G->>DB: load action
  alt every field equals the APPROVED row
    G-->>R: no objection
    R->>M: send (SEND-scope token)
    R->>DB: PostToolUse: SENT (or FAILED on error)
  else any mismatch / not APPROVED / wrong mode
    G-->>R: deny
    J->>DB: still APPROVED after run -> FAILED
  end
  J->>DB: JobRun execute-approved-action (FAILED -> job-failed notification, never retried)
```

## 5. Ports & adapters

`libs/core` holds interfaces and Symbol DI tokens; `apps/agent/src/adapters/adapters.module.ts` is
the single place they are bound.

| Token           | Port                                       | Adapter                              |
| --------------- | ------------------------------------------ | ------------------------------------ |
| `MAIL_READER`   | `MailReader`                               | `GmailRestMailReader` (`libs/gmail`) |
| `MAIL_SENDER`   | `MailSender`                               | `GmailRestMailSender` (`libs/gmail`) |
| `MARKET_DATA`   | `MarketData`                               | `FinnhubMarketData` (`libs/market`)  |
| `GOOGLE_TOKENS` | `GoogleTokens`                             | `GoogleTokenService` (`libs/gmail`)  |
| `*_REPOSITORY`  | repositories (incl. `AlertSentRepository`) | Prisma repositories (`libs/db`)      |

`GoogleTokenService`: single-flight refresh, access tokens in memory only; `invalid_grant` ->
`ReauthRequiredError` -> the tool layer pushes a "re-authorise" notification (`withReauth`). Read and send
use separate refresh tokens per account (PERSONAL, UNIVERSITY).

## 6. Data

Prisma models: `Setting`, `WatchlistItem`, `Deadline` (with an optional `note`, e.g. "time
uncertain: 18:00 vs 20:00"), `Action`, `AlertSent` (one row per alert key and local date),
`JobRun`, `Topic`, `Brief` (single row, id `latest`, upserted). Seeded topics: **Markets** (`stock-research`, market
tools) and **University** (`inbox-triage,deadline-extraction`, mail + deadline tools).

## 7. Boundaries (enforced by ESLint)

- Apps never import each other.
- `apps/scheduler` must not import `libs/agent`, `libs/gmail` or `libs/market`.
- `libs/agent` depends on ports only (no `libs/gmail`, `libs/market`, `libs/db`).
- `libs/core` imports nothing; `apps/web` imports only `@agent/contracts`.

## 8. Security

- Claude auth: `CLAUDE_CODE_OAUTH_TOKEN` only (single-user personal tool; the SDK docs recommend
  API keys for apps that serve other users — see `docs/sdk-conventions.md`). The SDK child process gets an explicit env of
  `CLAUDE_CODE_OAUTH_TOKEN`, `PATH`, `HOME`; startup fails if `ANTHROPIC_API_KEY` is set.
- Runaway limits: subagent spawn depth 1, max 3 concurrent subagents, and a per-run
  `maxBudgetUsd` (chat $1, scheduled $2, execute-action $0.25).
- Approval is only ever an explicit `POST /api/actions/:id/approve`; the agent has no tool that
  approves.
- **Accepted risk:** the Gmail **send** refresh tokens live in the agent container, next to the
  agent loop. Mitigations: (1) explicit human approval per email, (2) the exact-match `sendGuard`
  PreToolUse hook (every argument must equal the APPROVED row; denied in chat/scheduled), plus a
  handler-side re-check, (3) `execute-action` runs expose `send_email` only, and (4) the only
  port is bound to `127.0.0.1` and reached over Tailscale.
