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

### Morning brief

```mermaid
sequenceDiagram
  autonumber
  participant Cron as pg-boss cron
  participant Sch as scheduler: MorningBriefJob
  participant Q as pg-boss (postgres)
  participant J as agent: RunBriefConsumer
  participant R as query() (scheduled options)
  participant DB as postgres
  Cron->>Sch: tick "morning-brief"
  Sch->>DB: JobRun RUNNING
  Sch->>Q: enqueue run-brief
  Sch->>DB: JobRun SUCCEEDED
  Q->>J: run-brief
  J->>DB: enabled topics
  J->>R: query(prompt, build('scheduled', {skills, allowedTools, outputSchema}))
  R->>R: agent picks tools per topic (quotes, news, mail, deadlines)
  R-->>J: result message: structured_output {markdown, flagged}
  J->>DB: upsert single Brief row
  Note over J: Adding a Topic row adds a section — no code change.
```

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
```

## 5. Ports & adapters

`libs/core` holds interfaces and Symbol DI tokens; `apps/agent/src/adapters/adapters.module.ts` is
the single place they are bound.

| Token           | Port           | Adapter                              |
| --------------- | -------------- | ------------------------------------ |
| `MAIL_READER`   | `MailReader`   | `GmailRestMailReader` (`libs/gmail`) |
| `MAIL_SENDER`   | `MailSender`   | `GmailRestMailSender` (`libs/gmail`) |
| `MARKET_DATA`   | `MarketData`   | `FinnhubMarketData` (`libs/market`)  |
| `GOOGLE_TOKENS` | `GoogleTokens` | `GoogleTokenService` (`libs/gmail`)  |
| `*_REPOSITORY`  | repositories   | Prisma repositories (`libs/db`)      |

`GoogleTokenService`: single-flight refresh, access tokens in memory only; `invalid_grant` ->
`ReauthRequiredError` -> the tool layer calls `notify_user` asking to re-authorise. Read and send
use separate refresh tokens per account (PERSONAL, UNIVERSITY).

## 6. Data

Prisma models: `Setting`, `WatchlistItem`, `Deadline`, `Action`, `AlertSent`, `JobRun`, `Topic`,
`Brief` (single row, id `latest`, upserted). Seeded topics: **Markets** (`stock-research`, market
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
