# libs/agent — the agent core

Everything that makes this an _agent_ lives here; the apps call `query()` themselves, as in the SDK docs, with options built here. Each piece follows the
official Agent SDK docs — see [`docs/sdk-conventions.md`](../../docs/sdk-conventions.md).

| Piece                                                                                                                                                                  | File                                  | Docs                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ---------------------------------------------- |
| `AgentOptions.build(mode)` — the `options` for every `query()` (modes `chat`, `scheduled`, `execute-action`; structured output; `<facts>`); `checkInit()`; `loadSdk()` | `src/agent-options.ts`, `src/sdk.ts`  | [typescript], [sessions], [structured-outputs] |
| Tool names (`mcp__agent__<tool>`)                                                                                                                                      | `src/tool-names.ts`                   | [custom-tools]                                 |
| `ToolRegistry` + tools (zod schema, prompt-style description, autonomy, annotations)                                                                                   | `src/tool-registry.ts`, `src/tools/*` | [custom-tools]                                 |
| Tool results: `ok()`, `data()` (structuredContent), `fail()` (isError + category/retryable/next)                                                                       | `src/tool-result.ts`                  | [custom-tools]                                 |
| In-process MCP server `agent`                                                                                                                                          | `src/mcp-server.ts`                   | [custom-tools]                                 |
| Run profiles (tools, allowedTools, disallowedTools, skills, limits)                                                                                                    | `src/run-profiles.ts`                 | [permissions], [skills]                        |
| Hooks: `sendGuard`, `outputPruner`, send status                                                                                                                        | `src/hooks/*`                         | [hooks]                                        |
| Researcher subagent                                                                                                                                                    | `src/agents/researcher.ts`            | [subagents]                                    |
| Prompts                                                                                                                                                                | `prompts/*.md`                        | course practice                                |
| Brief output schema                                                                                                                                                    | `src/brief-output.ts`                 | [structured-outputs]                           |
| SDK env (OAuth token, PATH, HOME, subagent caps)                                                                                                                       | `src/sdk-env.ts`                      | [subagents]                                    |

Skills are **not** in this package: they live in `apps/agent/agent-home/.claude/skills/`, the SDK
`cwd`. Only `apps/agent` may import this package (ESLint enforces it for the scheduler).

[custom-tools]: https://code.claude.com/docs/en/agent-sdk/custom-tools
[permissions]: https://code.claude.com/docs/en/agent-sdk/permissions
[hooks]: https://code.claude.com/docs/en/agent-sdk/hooks
[skills]: https://code.claude.com/docs/en/agent-sdk/skills
[subagents]: https://code.claude.com/docs/en/agent-sdk/subagents
[sessions]: https://code.claude.com/docs/en/agent-sdk/sessions
[typescript]: https://code.claude.com/docs/en/agent-sdk/typescript
[structured-outputs]: https://code.claude.com/docs/en/agent-sdk/structured-outputs
