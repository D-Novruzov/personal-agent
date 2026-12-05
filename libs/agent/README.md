# @agent/agent (placeholder)

Wrapper around the Claude Agent SDK for the chat agent. **Not implemented in M1.**

Planned responsibilities:

- Own the Agent SDK client (configured with `CLAUDE_CODE_OAUTH_TOKEN`).
- Expose the agent's tools as thin calls into the domain ports (`MailReader`,
  `MarketDataProvider`, repositories) — never into adapters directly.
- Produce **actions** (e.g. `SEND_EMAIL`) for human approval rather than acting
  directly; the sender executes approved actions.

No package.json yet, so pnpm/TypeScript skip this directory until the lib is
built out in a later milestone.
