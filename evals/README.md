# Evals

Behavioural tests for the agent: given fixed inputs, does the brief flag the right things?

```
evals/
  cases/brief.jsonl   one case per line: fixtures -> expected flagged items
  run.ts              runner: per-case pass/fail breakdown (pnpm evals)
```

## Case format

```jsonc
{
  "id": "markets-drop-alert",
  "topics": ["Markets"],                // which Topic rows are enabled
  "fixtures": {                         // what the fake adapters return
    "watchlist": [...], "settings": {...}, "quotes": {...}, "news": {...}, "emails": [...]
  },
  "expected": {
    "flagged": ["AVGO"],                // must appear on a bold/flagged line
    "notFlagged": ["NVDA"],             // must NOT be flagged
    "mustMention": ["networking"]       // free-text the brief must contain
  }
}
```

## Status

The runner is a **stub**: scoring and reporting are real, but `produceBrief()` does not run the
agent yet, so cases that expect flags fail. To finish it:

1. Add in-memory adapters for `MailReader`, `MarketData` and the repositories that serve `fixtures`.
2. Build a `ToolRegistry` from them, call `query()` with
   `AgentOptions.build('scheduled', { skills: ['morning-brief'], outputSchema })`, and read
   `structured_output` from the result.
3. Run each case several times (models are non-deterministic) and report a pass rate.

Eval runs need `CLAUDE_CODE_OAUTH_TOKEN` in your shell environment; they are not part of `pnpm test`.
