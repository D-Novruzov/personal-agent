# Learning map

Where each Claude Agent SDK concept from the course lives in this repo, with the official docs page.
Rule-by-rule details and deliberate deviations: [sdk-conventions.md](sdk-conventions.md).

| Concept                | What to look at                                                                                                                                                                                                                                                               | Files                                                                                                                                                             | Docs                             |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| **Prompting**          | System prompts with role, goal, explicit criteria, output format and examples; XML context blocks (`<topics>`, `<watchlist>`, `<deadlines>`, `<facts>`); tool descriptions written as prompts                                                                                 | `libs/agent/prompts/*.md`, `libs/agent/src/prompts.ts`, `libs/agent/src/tools/*.ts`                                                                               | [custom-tools]                   |
| **Context management** | Handlers return only needed fields (`data()` → `structuredContent`), email bodies capped; `outputPruner` hook caps any oversized result; researcher subagent keeps raw pages out of the main context; a short `<facts>` block instead of history; chat continues via `resume` | `libs/agent/src/tool-result.ts`, `libs/agent/src/hooks/output-pruner.ts`, `libs/agent/src/agents/researcher.ts`, `libs/agent/src/agent-options.ts` (`factsBlock`) | [hooks], [subagents], [sessions] |
| **Tools / MCP**        | `tool()` + `createSdkMcpServer({ name: 'agent' })`, full names `mcp__agent__*`, annotations, `isError` results with category/retryable/next                                                                                                                                   | `libs/agent/src/tool-names.ts`, `tool-registry.ts`, `mcp-server.ts`, `tools/*.ts`                                                                                 | [custom-tools]                   |
| **Skills**             | `.claude/skills/<name>/SKILL.md` in the agent home (SDK `cwd`), `settingSources: ['project']`, `skills` per mode, init-message check                                                                                                                                          | `apps/agent/agent-home/.claude/skills/*`, `libs/agent/src/run-profiles.ts`, `hooks/skill-guard.ts`, `checkInit()` in `agent-options.ts`                           | [skills]                         |
| **Hooks**              | `PreToolUse` sendGuard (`allow`/`deny`, `onFailure: 'block'`), `PostToolUse` outputPruner (`updatedToolOutput`), send status on `PostToolUse`/`PostToolUseFailure`                                                                                                            | `libs/agent/src/hooks/*.ts` (+ `*.spec.ts`)                                                                                                                       | [hooks]                          |
| **Permissions**        | `permissionMode: 'dontAsk'`, `tools: []` + per-mode built-ins, `allowedTools` / `disallowedTools` per profile, explicit SDK env, human approval endpoint                                                                                                                      | `libs/agent/src/run-profiles.ts`, `libs/agent/src/sdk-env.ts`, `apps/agent/src/actions/*`                                                                         | [permissions]                    |
| **Subagents**          | `researcher` via `agents` (prompt from file, tools, configurable model); parent passes full context; depth 1, no forks                                                                                                                                                        | `libs/agent/src/agents/researcher.ts`, `libs/agent/prompts/researcher.agent.md`                                                                                   | [subagents]                      |
| **Agent loop**         | `query({ prompt, options })` called directly, iterating `system/init`, `stream_event`, `user`, `result` messages as in the docs                                                                                                                                               | `apps/agent/src/chat/chat.controller.ts`, `apps/agent/src/jobs/*.consumer.ts`                                                                                     | [typescript]                     |
| **Structured output**  | Morning brief returned as `structured_output` (zod → JSON Schema draft-07), validated again with zod                                                                                                                                                                          | `libs/agent/src/brief-output.ts`, `apps/agent/src/jobs/run-brief.consumer.ts`                                                                                     | [structured-outputs]             |
| **Evals**              | Cases with invented fixtures run the real agent (prompts, skills, hooks, tools) against fixture-backed ports; deterministic checks on tool calls, structured output and recorded deadlines, plus simple text checks                                                           | `evals/cases/*.json`, `evals/run.ts`, `evals/fakes.ts`, `evals/README.md`                                                                                         | —                                |

## Deterministic pre-fetch vs agent decisions

Code decides whatever has one right answer and is needed on every run; the agent decides what
needs judgement. This keeps scheduled runs short (goal: brief ≤ 12 turns, printed by `pnpm smoke`)
and makes the important decisions testable without a model.

| Decided in code (unit-tested)                                                                                                              | Decided by the agent (eval-tested)                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Quotes for the whole watchlist (`prefetchMarket`, `<market>` block) — `libs/agent/src/market-context.ts`                                   | Which emails matter, what to say about them — skills `inbox-triage`, `deadline-extraction` |
| Which tickers cross their drop threshold (`DropAlertRule`), and that a weekend/holiday quote is stale (`libs/core/src/market-calendar.ts`) | The likely cause of a drop (`get_company_news`), the wording of the notification           |
| Which deadlines are due or overdue (`DeadlineWindowRule`, `OverdueDeadlineRule`), and what was already notified today (`AlertSent`)        | Conflicting dates/times: ask in chat; best guess + `note` + flag in scheduled runs         |
| Whether an alert run is needed at all (`alertCandidates`) — `apps/agent/src/jobs/alert-candidates.ts`                                      | The brief's structure and what to flag                                                     |
| Dry runs: write tools only describe themselves (`invokeTool`) — `libs/agent/src/tool-registry.ts`                                          | —                                                                                          |

Supporting patterns:

| Pattern                                 | Files                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------- |
| One options builder for every `query()` | `libs/agent/src/agent-options.ts`; callers in `apps/agent/src/{chat,jobs}`            |
| Topics as data (Strategy + Registry)    | `libs/db/prisma/schema.prisma` (`Topic`), `apps/agent/src/jobs/run-brief.consumer.ts` |
| Template Method for cron jobs           | `libs/core/src/scheduled-job.ts`, `apps/scheduler/src/jobs/*.job.ts`                  |
| Template Method for job consumers       | `apps/agent/src/jobs/recorded-job.ts` (JobRun, permanent zod errors)                  |
| Multi-provider job registry             | `SCHEDULED_JOBS` in `apps/scheduler/src/app.module.ts`                                |
| Ports & adapters + Symbol DI tokens     | `libs/core/src/tokens.ts`, `apps/agent/src/adapters/adapters.module.ts`               |
| Specification (alert rules)             | `libs/core/src/alert-rule.ts`                                                         |

[custom-tools]: https://code.claude.com/docs/en/agent-sdk/custom-tools
[permissions]: https://code.claude.com/docs/en/agent-sdk/permissions
[hooks]: https://code.claude.com/docs/en/agent-sdk/hooks
[skills]: https://code.claude.com/docs/en/agent-sdk/skills
[subagents]: https://code.claude.com/docs/en/agent-sdk/subagents
[sessions]: https://code.claude.com/docs/en/agent-sdk/sessions
[typescript]: https://code.claude.com/docs/en/agent-sdk/typescript
[structured-outputs]: https://code.claude.com/docs/en/agent-sdk/structured-outputs
