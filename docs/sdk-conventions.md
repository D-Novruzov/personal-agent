# Agent SDK conventions

How `libs/agent` and its callers use the Claude Agent SDK, which official docs page each rule comes
from, and the file that implements it. Installed: `@anthropic-ai/claude-agent-sdk` **0.3.337**
(latest at the time of writing; every option below is supported by it, no upgrade needed).

Docs: [custom-tools] · [permissions] · [hooks] · [skills] · [subagents] · [sessions] ·
[typescript] · [structured-outputs]

[custom-tools]: https://code.claude.com/docs/en/agent-sdk/custom-tools
[permissions]: https://code.claude.com/docs/en/agent-sdk/permissions
[hooks]: https://code.claude.com/docs/en/agent-sdk/hooks
[skills]: https://code.claude.com/docs/en/agent-sdk/skills
[subagents]: https://code.claude.com/docs/en/agent-sdk/subagents
[sessions]: https://code.claude.com/docs/en/agent-sdk/sessions
[typescript]: https://code.claude.com/docs/en/agent-sdk/typescript
[structured-outputs]: https://code.claude.com/docs/en/agent-sdk/structured-outputs

## Step 0 — where the code differed from the docs (before this change)

| #   | Area        | Before                                                                                | Convention                                                                                  | Status                                 |
| --- | ----------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------- |
| 1   | Tools       | MCP server named `personal`; names built ad hoc in several files                      | One server (`agent`), full names `mcp__agent__<tool>` used everywhere, defined once         | fixed                                  |
| 2   | Tools       | Annotations only `readOnlyHint`/`destructiveHint`; no `idempotentHint`                | Accurate annotations per tool, incl. `idempotentHint`                                       | fixed                                  |
| 3   | Tools       | Short descriptions                                                                    | Description = prompt: what / when / when not / input / returns; `.describe()` on fields     | fixed                                  |
| 4   | Tools       | Handlers threw; wrapper returned `Error: <raw message>`                               | Return `isError: true` with a composed, actionable message                                  | fixed (category, retryable, next step) |
| 5   | Tools       | Data returned as text/JSON strings                                                    | `structuredContent` for data results                                                        | fixed                                  |
| 6   | Permissions | `tools` listed some built-ins; `send_email` only absent from the scheduled MCP server | `tools: []` + add back per mode; `disallowedTools` for a tool that must not be visible      | fixed                                  |
| 7   | Hooks       | sendGuard returned no opinion on match                                                | Explicit `permissionDecision: 'allow'` on exact match, `deny` + reason otherwise            | fixed                                  |
| 8   | Hooks       | outputPruner had no matcher (ran for every tool)                                      | Matcher `^mcp__agent__`                                                                     | fixed                                  |
| 9   | Skills      | Local plugin + `settingSources: []`                                                   | Standard layout `.claude/skills/<name>/SKILL.md` under `cwd`, `settingSources: ['project']` | fixed                                  |
| 10  | Skills      | Placeholder SKILL.md bodies                                                           | Goal, steps, output, example, expected tools                                                | fixed                                  |
| 11  | Subagents   | Researcher model not configurable                                                     | `AgentDefinition.model` configurable                                                        | fixed                                  |
| 12  | Results     | `subtype !== 'success'` collapsed into one error; `is_error` on success ignored       | Check `type === 'result'`, subtype, and `is_error`; `query()` throws after an error result  | fixed (checked in each caller)         |
| 13  | Output      | Brief returned as free text via `save_brief`                                          | `outputFormat: { type: 'json_schema' }` → `result.structured_output`                        | fixed for the morning brief            |
| 14  | Prompts     | No criteria, no examples, no context blocks                                           | Role, goal, criteria, output format, examples; XML context blocks; facts block per run      | fixed                                  |

## Tools — [custom-tools]

| Convention                                                                                                                                                                                                                                                                                             | File                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `tool(name, description, zodShape, handler, { annotations })`, served by `createSdkMcpServer({ name: 'agent', version, tools })`                                                                                                                                                                       | `libs/agent/src/mcp-server.ts`                                                           |
| Full names `mcp__agent__<tool>` as constants in one place                                                                                                                                                                                                                                              | `libs/agent/src/tool-names.ts`                                                           |
| Annotations: read → `readOnlyHint: true`; write-reversible → `readOnlyHint: false, destructiveHint: false` (+ `idempotentHint` where true); `send_email` → `destructiveHint: true`                                                                                                                     | each tool's `annotations` in `libs/agent/src/tools/*.ts`, defaults in `tool-registry.ts` |
| Descriptions say what / when / when not / input / returns; every zod field has `.describe()`                                                                                                                                                                                                           | `libs/agent/src/tools/*.ts`, `libs/contracts/src/actions.ts`                             |
| Expected failures return `isError: true` with `[category] message · retryable · next step`                                                                                                                                                                                                             | `libs/agent/src/tool-result.ts` (`fail`, `classifyError`)                                |
| `structuredContent` for data. Note from the docs: when it is set, **text blocks don't reach Claude**, so data tools put everything Claude needs in the structured object                                                                                                                               | `ok()` / `data()` in `tool-result.ts`                                                    |
| `alwaysLoad: true`: with 13 tools, keep schemas in the prompt instead of deferring them behind tool search                                                                                                                                                                                             | `mcp-server.ts`                                                                          |
| Every handler call goes through `invokeTool()`: unexpected exceptions become `fail()`, and in a dry run (`AgentOptions.build(mode, { dryRun: true })`, used by `pnpm smoke`) any tool not annotated `readOnlyHint` returns "DRY RUN: would …" instead of running — enforced in code, not in the prompt | `libs/agent/src/tool-registry.ts`, `mcp-server.ts`                                       |

## Permissions — [permissions]

Evaluation order: hooks → deny rules → ask rules → permission mode → allow rules → `canUseTool`.

| Convention                                                                                                                                                    | File                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `permissionMode: 'dontAsk'` on every run (headless: anything not pre-approved is denied, never prompted). Never `bypassPermissions`                           | `agent-options.ts`                     |
| `tools: []` removes every built-in; modes add back only `Skill`, `Agent`, `WebSearch`, `WebFetch`                                                             | `run-profiles.ts` (`BUILTIN_TOOLS`)    |
| `allowedTools` per profile with full names: chat = read + write-reversible + `send_email`; scheduled = read + write-reversible; execute-action = `send_email` | `run-profiles.ts`, `tool-registry.ts`  |
| Scheduled: `send_email` also in `disallowedTools`                                                                                                             | `run-profiles.ts` (`DISALLOWED_TOOLS`) |
| `Agent(fork)` disallowed everywhere                                                                                                                           | `run-profiles.ts`                      |

## Hooks — [hooks]

| Convention                                                                                                                                                                                                                                                                                    | File                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `hooks: { PreToolUse: [{ matcher, hooks: [cb], onFailure: 'block' }] }`, callbacks typed `HookCallback` `(input, toolUseID, { signal })`                                                                                                                                                      | `agent-options.ts`, `libs/agent/src/hooks/*` |
| sendGuard (matcher `mcp__agent__send_email`): execute-action → `allow` only on exact match with the APPROVED row, else `deny` + reason; scheduled → `deny`; chat → no opinion (the handler only drafts). `onFailure: 'block'`: a crashing guard blocks the call instead of letting it through | `hooks/send-guard.ts`                        |
| outputPruner: `PostToolUse`, matcher `^mcp__agent__`, `tool_response` is a string, replaced via `hookSpecificOutput.updatedToolOutput`                                                                                                                                                        | `hooks/output-pruner.ts`                     |
| Status hook: `PostToolUse` → SENT, `PostToolUseFailure` (how `isError` arrives) → FAILED on `send_email`                                                                                                                                                                                      | `hooks/action-status.ts`                     |
| Hooks run in parallel: each is self-contained, no ordering assumptions                                                                                                                                                                                                                        | all hooks                                    |
| Always return an object (returning nothing counts as a failure)                                                                                                                                                                                                                               | all hooks                                    |
| **Rules that must always hold are enforced in hooks and permissions, never only in prompts**                                                                                                                                                                                                  | `CLAUDE.md`                                  |

## Skills — [skills]

| Convention                                                                                                                                                                                                       | File                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Standard layout: `.claude/skills/<name>/SKILL.md` inside the agent home                                                                                                                                          | `apps/agent/agent-home/.claude/skills/*`                                 |
| `cwd` = agent home, `settingSources: ['project']` (never `'user'`: nothing from `~/.claude` leaks in)                                                                                                            | `agent-options.ts`                                                       |
| `skills` option is always an explicit list (never omitted = "all"): chat = our five; scheduled = the run's subset of brief/triage/deadline/stock; execute-action = `[]`; researcher `AgentDefinition.skills: []` | `run-profiles.ts` (`SKILLS`), `agent-options.ts`, `agents/researcher.ts` |
| `skillGuard` PreToolUse hook on `Skill` (`onFailure: 'block'`) denies any skill outside the run's list — bundled ones (`code-review`, …) included                                                                | `hooks/skill-guard.ts`                                                   |
| `Skill` must be in an explicit `tools` list for skills to be invocable                                                                                                                                           | `BUILTIN_TOOLS`                                                          |
| Frontmatter `name` + a specific `description` (what triggers it)                                                                                                                                                 | each `SKILL.md`                                                          |
| Confirm skills loaded from the `system`/`init` message's `skills` array                                                                                                                                          | `checkInit()` (`agent-options.ts`)                                       |
| Docker image ships the agent home (`AGENT_HOME=/app/agent-home`)                                                                                                                                                 | `docker/agent.Dockerfile`                                                |

## Subagents — [subagents]

| Convention                                                                                                                           | File                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| Defined in code via `agents` (`description`, `prompt` from a `.md` file, `tools`, `model`)                                           | `libs/agent/src/agents/researcher.ts`                   |
| A subagent gets no parent context: the parent must pass everything in the Agent prompt                                               | `prompts/chat.system.md`, `prompts/scheduled.system.md` |
| `Agent` only in modes that may delegate (chat, scheduled)                                                                            | `BUILTIN_TOOLS`                                         |
| `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH=1` (+ concurrency cap) added to the explicit SDK env (TS `env` replaces the whole environment) | `libs/agent/src/sdk-env.ts`                             |
| A subagent's `tools` restricts but doesn't pre-approve: its tools are in the parent's `allowedTools`                                 | `run-profiles.ts`                                       |

## Sessions & results — [sessions], [typescript], [structured-outputs]

| Convention                                                                                                                                                                                                                                                     | File                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Chat: one `query()` per message, continue with `resume: sessionId`; nothing stored by us                                                                                                                                                                       | `apps/agent/src/chat/chat.controller.ts`, `agent-options.ts`                  |
| `persistSession: false` for scheduled / execute-action                                                                                                                                                                                                         | `agent-options.ts`                                                            |
| `maxTurns`, `maxBudgetUsd` per mode; model per mode and for the researcher via env                                                                                                                                                                             | `run-profiles.ts`, `agent.module.ts`                                          |
| Handle `type === 'result'` → `subtype` (`success` / `error_*`) and `is_error`; wrap the loop in try/catch where cleanup is needed (`query()` throws after an error result)                                                                                     | `apps/agent/src/chat/chat.controller.ts`, `apps/agent/src/jobs/*.consumer.ts` |
| Morning brief: `outputFormat: { type: 'json_schema', schema }` with `z.toJSONSchema(..., { target: 'draft-7' })`; read `result.structured_output`, validate again with zod. The SDK re-prompts on mismatch and ends with `error_max_structured_output_retries` | `libs/agent/src/brief-output.ts`, `apps/agent/src/jobs/run-brief.consumer.ts` |

## Prompts (course practice)

| Practice                                                                                             | File                                                                  |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| System prompts in `.md`: role, goal, explicit criteria, output format, 1–2 examples                  | `libs/agent/prompts/*.system.md`                                      |
| XML tags for context blocks: `<topics>`, `<watchlist>`, `<deadlines>`, `<facts>`                     | `prompts/run-brief.task.md`, `run-alerts.task.md`, `agent-options.ts` |
| A short persistent-facts block (from `remember`) is appended to the system prompt instead of history | `agent-options.ts` (`factsBlock`)                                     |
| Reply language (`Settings.replyLanguage`) fills `{{replyLanguage}}` in the chat and scheduled system prompts ("auto" = English for scheduled runs); dictated chat turns start with `prompts/voice-note.md` naming the dictation and answer language | `agent-options.ts`, `language.ts`, `chat-prompt.ts` |

## Could not apply / deviations

- **`query()` is called directly, options are not.** Callers (`chat.controller.ts`, the job
  consumers) call `query({ prompt, options })` and iterate messages exactly as in the docs. The
  `options` object always comes from `AgentOptions.build(mode)` so permissions, the sendGuard hook
  and the SDK env are defined once; apps may not import the SDK package directly (ESLint).
- **`loadSdk()` instead of `import { query } from '@anthropic-ai/claude-agent-sdk'`.** The SDK is
  ESM-only and this repo compiles to CommonJS (`module: Node16`), so the runtime is loaded with a
  cached dynamic `import()` (`libs/agent/src/sdk.ts`); types still come from the package.

- **Auth.** The docs recommend API-key auth for apps that serve other users. This is a single-user
  tool on the owner's subscription, so it keeps `CLAUDE_CODE_OAUTH_TOKEN` by design.
- **CLAUDE.md from parent directories in local dev.** With `settingSources: ['project']`, Claude Code
  loads `CLAUDE.md` from `cwd` and its parents. In Docker the agent home (`/app/agent-home`) has no
  parents with a `CLAUDE.md`. In local dev the agent home sits inside this repo, so the repo's
  developer `CLAUDE.md` would be loaded too. Set `AGENT_HOME` to a copy outside the repo for dev if
  that matters.
- **Skills check at startup.** `initializationResult()` doesn't list skills, and the `system/init`
  message only arrives once a prompt is sent (a model turn). So skills are verified on every run's
  init message rather than with a free startup probe.
- **`recall` annotations.** It's classed as write-reversible by the spec but never writes, so it's
  annotated `readOnlyHint: true` — the docs require annotations to match what the handler does.

## Verified against the real services (`pnpm smoke`, 2026-12-07)

`apps/agent/scripts/smoke.ts` runs chat, the brief and two probes through the real code paths
with diagnostic hooks attached (`observe()` only appends hooks). Findings, now reflected in code:

- **Tool errors fire `PostToolUseFailure`, not `PostToolUse`.** An MCP tool that returns
  `isError: true` triggers `PostToolUseFailure`, with our `fail()` text in `error` (a string) and
  no `tool_response`. `PostToolUse` fires only for successful calls. The send-status hook now reads
  it that way: `PostToolUse` → SENT, `PostToolUseFailure` → FAILED with `error`.
- **The pruner receives a string.** In `PostToolUse`, `tool_response` for our MCP tools is a string
  (the text the model sees). A string `updatedToolOutput` replaces it: probe (d) cut `get_quote` to
  40 chars and the model saw exactly the cut text with the `…[truncated N chars]` marker. The
  pruner now handles strings and serialises anything else as a safety net; the `{ content }` /
  `{ structuredContent }` branches were removed.
- **Bundled skills still show up in `system/init`.** Claude Code discovers its bundled skills
  (`code-review`, `simplify`, `debug`, …) on every run and lists them in the init message's `skills`
  array (25 entries here), whatever the `skills` option says. Per the SDK types, the option only
  controls which skills are loaded into the system prompt ("omit to load every discovered skill").
  So every mode passes an explicit list, and the `skillGuard` PreToolUse hook denies invoking anything
  outside it. The init log prints both: `skills enabled=[…] (discovered 25, incl. bundled; others are
denied by skillGuard)`.
- **Skills load.** All five project skills appear in `system/init` in chat and scheduled runs,
  next to Claude Code's bundled skills (the init list always includes those; the `skills` option
  limits what the model may invoke). The scheduled brief invoked `Skill(morning-brief)` itself.
- **Finnhub 403 is not an auth error.** Finnhub answers 401 for a bad key but 403 ("You don't have
  access to this resource") for symbols or endpoints the plan doesn't cover (seen for an unknown
  ticker). Mapping that to `auth` made the agent ask the user to re-authorise, so the Finnhub
  adapter maps 403 to a non-retryable `upstream` error that names the symbol. Gmail keeps 401/403 →
  `auth`.
- **Models (2026-12-07 run).** Scheduled runs request `sonnet` and init reports
  `claude-sonnet-5-5`; chat and execute-action use the SDK default (init reports `claude-opus-5-5`);
  the researcher is `sonnet`. The init log prints `model=<used> (requested <alias or SDK default>)`.
- **Watchlist on the Finnhub free plan (2026-12-07).** All 15 seeded tickers — AAPL, MSFT, GOOGL,
  AMZN, META, NVDA, AMD, AVGO, TSM, MU, INTC, ASML, QCOM and the ETFs SPY and SMH — return quotes;
  none is plan-restricted. Should one start returning 403, `get_quote` reports it as
  `available: false` with a reason instead of an error, and `pnpm smoke` lists it.
- Still not exercised live: `send_email` (the sender is a stub), so the SENT path of the status
  hook is verified by the same `PostToolUse` behaviour as the other tools, not by a real send.
