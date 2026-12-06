# libs/agent — the agent core

Everything that makes this an _agent_ lives here; the apps only start runs.

| Piece          | File                                  | What it does                                                                                                                                               |
| -------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AgentRunner`  | `src/runner.ts`                       | The single wrapper around the SDK's `query()`. Modes: `chat`, `scheduled`, `execute-action`.                                                               |
| `ToolRegistry` | `src/tool-registry.ts`, `src/tools/*` | Tools with name, zod schema, description and autonomy (`read` / `write-reversible` / `gated`), exposed via an in-process MCP server (`src/mcp-server.ts`). |
| Run profiles   | `src/run-profiles.ts`                 | Which autonomy levels (and built-ins) each mode gets.                                                                                                      |
| Hooks          | `src/hooks/*`                         | `sendGuard` (PreToolUse), `outputPruner` (PostToolUse), send_email status (PostToolUse/Failure).                                                           |
| Skills         | `skills/<name>/SKILL.md`              | Loaded as the local plugin `personal-agent` (`.claude-plugin/plugin.json`).                                                                                |
| Prompts        | `prompts/*.md`                        | System prompts per mode + the researcher subagent prompt. Never inlined in code.                                                                           |
| Subagents      | `src/agents/researcher.ts`            | Read tools + WebSearch/WebFetch, returns a short summary.                                                                                                  |
| Auth/env       | `src/sdk-env.ts`                      | The SDK child process gets only `CLAUDE_CODE_OAUTH_TOKEN`, `PATH`, `HOME`.                                                                                 |

Only `apps/agent` may import this package (ESLint enforces that the scheduler can't).
