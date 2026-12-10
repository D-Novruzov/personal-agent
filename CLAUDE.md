# CLAUDE.md

Personal agent built on the Claude Agent SDK. Read `docs/architecture.md` before structural changes.

## Layout

- `apps/agent` (`@agent/agent-app`) — NestJS/Fastify HTTP API + **all** agent runs (chat SSE, brief, approvals, pg-boss consumers). The only container with a port (`127.0.0.1:3000`).
- `apps/scheduler` (`@agent/scheduler-app`) — pg-boss cron ticks only; each tick enqueues a job (`ScheduledJob` template method, run through `TickRunner`) and records a `JobRun`. The tick jobs live in `libs/queue/src/ticks` so the agent's localhost `POST /api/admin/run-tick/:job` runs the same code.
- `apps/web` — PWA; imports only `@agent/contracts`.
- `libs/agent` — the agent core: `AgentOptions` (query() options per mode), `ToolRegistry`, run profiles, hooks, prompts, skills, subagents.
- `libs/core` — ports, domain types, Symbol DI tokens, pattern bases. Imports nothing.
- `libs/contracts` — zod schemas: env, job payloads, HTTP/SSE contract.
- `libs/db` (Prisma), `libs/queue` (pg-boss), `libs/gmail`, `libs/market` — adapters.

## SDK conventions

Follow the official Agent SDK docs; `docs/sdk-conventions.md` maps each decision to its docs page.
Keep it updated when you change how `AgentOptions` configures the SDK.

- **Prompts give guidance; code gives guarantees.** Rules that must always hold (sending email,
  approvals, which tools a mode may use) are enforced in hooks and permissions (`tools`,
  `allowedTools`, `disallowedTools`, `permissionMode: 'dontAsk'`, the `sendGuard` hook with
  `onFailure: 'block'`) — never only in a prompt.
- Refer to tools by their full name (`mcp__agent__<tool>`) from `libs/agent/src/tool-names.ts`.
- Tool descriptions are prompts (what / when / when not / input / returns); every zod field gets `.describe()`.
- Expected tool failures return `fail(category, message, { retryable, next })`, never throw.
- Hooks run in parallel: each must work on its own, with no ordering assumptions.

## Architecture rules

- **What must happen is done in code; the agent only writes the wording.** Anything that must
  happen on a schedule (a push after the brief is saved, one push per alert candidate, a failure
  push, dedupe) is decided and sent by the consumer (`JobNotifier`, `notification-text.ts`);
  `notify_user` is denied in scheduled runs. The agent adds judgement and text (the brief, the cause
  of a drop) and its failure or timeout must never stop a guaranteed notification.
- Agent-first for judgement: don't hard-code what the agent should research or write in a controller
  or consumer; that lives in tools, skills and prompts.
- Callers use `query()` as in the SDK docs, but options come **only** from `AgentOptions.build(mode, …)`
  (`libs/agent/src/agent-options.ts`) — never hand-built: that is where permissions, the sendGuard hook
  and the SDK env live. Get `query` via `loadSdk()`; importing `@anthropic-ai/claude-agent-sdk` in apps is a lint error.
- Handle the `result` message yourself: `subtype !== 'success'` or `is_error` is a failure; `query()`
  throws after an error result, so wrap the loop when you need cleanup.
- New capability = a tool in `libs/agent/src/tools/*` with a zod schema, description, autonomy level (`read` / `write-reversible` / `gated`) and accurate annotations. Handlers return only the fields the agent needs (`data()` → `structuredContent`), never raw payloads.
- Prompts live in `libs/agent/prompts/*.md`; skills in `apps/agent/agent-home/.claude/skills/<name>/SKILL.md` (the SDK `cwd`). Never inline prompts in code.
- Topics are data (`Topic` table). Adding a topic must not need a code change.
- Containers communicate only through Postgres (pg-boss jobs, `actions` table). No HTTP between services.
- pg-boss options come only from `pgBossOptions()` and send options only from `libs/queue/src/send-options.ts`:
  the startup self-check validates exactly those. Never pass a `singletonSeconds` above the archive interval.
- Ports & adapters: depend on interfaces + tokens from `libs/core`; bind adapters only in `apps/agent/src/adapters/adapters.module.ts`.

## Boundaries (ESLint enforces; `pnpm lint` must pass)

- Apps never import each other.
- `apps/scheduler` must not import `@agent/agent`, `@agent/gmail/*` or `@agent/market`.
- `libs/agent` must not import concrete adapters (`@agent/gmail`, `@agent/market`, `@agent/db`).
- `libs/core` imports nothing from the monorepo; `apps/web` imports only `@agent/contracts`.

## send_email safety (do not weaken)

- `chat`: `send_email` only creates a PENDING action. `scheduled`: not available. `execute-action`: `send_email` only.
- Approval happens only via `POST /api/actions/:id/approve` — never inferred by the agent; no tool may approve.
- The `sendGuard` PreToolUse hook must require an exact match of every argument against the APPROVED row. Keep its tests green.

## Secret rules

- NEVER print, echo, cat or log any token, refresh token or the Google client secret.
- Never read `~/.personal-agent/secrets` or real `.env*` files. Only create/edit `*.example` env files.
- Claude auth is `CLAUDE_CODE_OAUTH_TOKEN` only. `ANTHROPIC_API_KEY` must never be set (startup fails if it is).
- The SDK child process receives only `CLAUDE_CODE_OAUTH_TOKEN`, `PATH`, `HOME` (`libs/agent/src/sdk-env.ts`).
- The scheduler holds no Claude/Gmail/market credentials.

## Commands

```bash
pnpm lint        # ESLint incl. architecture boundaries
pnpm test        # Vitest (no build needed)
pnpm test:integration  # real Postgres + pg-boss (Docker via testcontainers, or TEST_DATABASE_URL)
pnpm build       # tsc -b
pnpm eval        # eval cases: real agent, fixture-backed ports (token from .env.agent)
pnpm smoke       # real-services smoke run (needs Postgres on 127.0.0.1:5432)
docker compose build
```

Tests use hand-written fakes (no mocking library) — follow `libs/agent/src/test-fakes.ts`.
Do not push.
