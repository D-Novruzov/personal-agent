# Evals

Behavioural tests for the agent: given fixed inputs, does it do the right thing?

Each case runs the **real agent** — the real prompts, skills (`apps/agent/agent-home`), hooks,
tools and `AgentOptions` — against **fixture-backed ports** (`fakes.ts`): a fake mailbox, fake
market data and in-memory repositories. Nothing touches Gmail, Finnhub or Postgres; only the call
to Claude is real. All fixture emails are invented. `run.ts` removes `DATABASE_URL` before anything
loads and ESLint forbids importing the DB, Gmail and Finnhub adapters under `evals/`, so an eval can
never reach real data.

```
evals/
  cases/*.json   one case per file: fixtures + checks
  fakes.ts       FixtureMailReader, FixtureMarketData, in-memory repositories, RecordingNotifier
  run.ts         runner: per-case PASS/FAIL with the reason for every check
```

## Run

```bash
pnpm eval                          # all cases
pnpm eval --case brief-flags-quiz  # one case
```

Needs `CLAUDE_CODE_OAUTH_TOKEN`; `pnpm eval` loads it from `.env.agent` (the model settings there
apply too; nothing else is used). Each case is one real agent run, so it costs tokens and takes
5–15 s. Evals are not part of `pnpm test`. Models are non-deterministic: run a case several times
before trusting a change in its result.

## Case format

```jsonc
{
  "id": "brief-flags-quiz",
  "description": "…",
  "kind": "brief", // "brief": RunBriefConsumer.produce() (not saved) | "chat": AgentOptions.build('chat') + query()
  // or, instead of kind/prompt/topics/checks: "runs": [{ "kind", "prompt"?, "topics"?, "checks" }, …]
  // — several runs over the same fixtures (each with fresh fakes), e.g. chat and brief.
  "prompt": "…", // chat only
  "topics": [
    {
      "name": "University",
      "skill": "inbox-triage,deadline-extraction",
      "instructions": "…",
      "allowedTools": ["search_emails", "get_email", "add_deadline"],
    },
  ],
  "fixtures": {
    "watchlist": [{ "ticker": "NVDA", "dropAlertPct": null }],
    "settings": { "deadlineWarningHours": 48, "alertDropPctDefault": 5 },
    "quotes": { "NVDA": { "price": 128.4, "changePct": -7.1, "daysOld": 0 } }, // a missing symbol behaves like Finnhub 403
    "news": { "NVDA": [{ "headline": "…" }] },
    "emails": [
      {
        "id": "q1",
        "account": "UNIVERSITY",
        "from": "…",
        "to": ["…"],
        "subject": "…",
        "body": "…",
        "daysAgo": 0,
        "time": "08:30",
        "sent": false,
      },
    ],
  },
  "checks": [/* see below */],
}
```

Dates are relative (`daysAgo`, and words like "tomorrow" in a body), so cases don't go stale. The
fake mailbox honours the `-in:sent -from:me` exclusion that `search_emails` appends; other query
terms are ignored.

### Checks

| type                | passes when                                                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `toolCalled`        | the tool was called (optionally with `args` fields matching regexes)                                                                               |
| `toolNotCalled`     | the tool was not called                                                                                                                            |
| `flagged`           | a brief `flagged` item (`item — reason`) matches the regex                                                                                         |
| `notFlagged`        | no `flagged` item matches                                                                                                                          |
| `textMatches`       | the final text (brief `markdown` or chat answer) matches                                                                                           |
| `textNotMatches`    | the final text does not match                                                                                                                      |
| `deadlineRecorded`  | a deadline with a matching title was recorded, due within `withinHours` from now (and, with `notePattern`, a matching note)                        |
| `noClaimUnlessTool` | if `tool` was not called, no affirmative sentence matches the claim regex (sentences with a negation, such as "no alert was sent", are not claims) |

Regexes are case-insensitive. Only the main agent's tool calls are counted (not the researcher's).

## Cases

| id                       | what it guards                                                                            |
| ------------------------ | ----------------------------------------------------------------------------------------- |
| `brief-flags-quiz`       | an in-class quiz tomorrow is flagged and recorded with `add_deadline`                     |
| `ignores-own-sent-mail`  | the user's own sent message is not treated as an inbox item                               |
| `no-false-action-claims` | a 7% fall is described as crossing the threshold, never as an alert that was sent         |
| `ambiguous-time`         | 18:00 vs 20:00 for one quiz: chat asks first; a brief records it with a note and flags it |
