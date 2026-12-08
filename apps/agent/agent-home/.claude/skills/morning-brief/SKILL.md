---
name: morning-brief
description: Write the daily morning brief across the enabled topics listed in <topics>. Use in scheduled brief runs or when the user asks for "my brief" or "what do I need to know today".
---

# Morning brief

## Goal

One short brief that tells the user what needs attention today, per topic. Quiet topics get one line.

## Tools

`<market>` for prices (already fetched — never call `get_quote`/`get_quotes` for its tickers), then whatever
each topic allows — typically `get_company_news`, `get_earnings` (Markets) and
`search_emails`, `get_email`, `add_deadline` (University). Use the topic's own skill for the detail
(`stock-research`, `inbox-triage`, `deadline-extraction`).

## Steps

1. Go through `<topics>` in order. For each, follow its instructions and skill.
2. Keep only items that need attention (see the criteria in the system prompt). Do not list everything you looked at. The user's own sent messages are not inbox items: never mention them.
3. Deadlines: scan UNIVERSITY with the exact query in `<deadlines>` (read and unread, `max: 50`; never add `is:unread`), skip the emails `<deadlines>` lists as already recorded, and open only emails whose subject or snippet suggests a date or obligation (see `inbox-triage`). Record every deadline found with `add_deadline` (via `deadline-extraction`), however far away. Only those inside the warning window — quizzes, exams, midterms and presentations included — go into `flagged`.
4. Use `<market>`, `<watchlist>` and `<deadlines>` from the task instead of re-fetching them. Flag exactly the tickers `<market>` marks `crossesThreshold yes`. When `<market>` says the markets are closed, the Markets section is `- Markets closed.` plus any earnings coming up.
5. Only claim actions you performed in this run (e.g. "Deadline added" only after `add_deadline` returned `created: true`).
6. Return the structured output: `markdown` (the brief) and `flagged` (every item that needs attention).

## Output format

```
# Morning brief
## <Topic>
- **<item that needs action>** — <one-line reason>
- <notable but no action needed>
```

A quiet topic is a single line: `## Markets` then `- Nothing notable.` (weekend or US holiday: `- Markets closed.`)

## Example

```
# Morning brief
## Markets
- **AVGO -3.4%** — crosses your 3% drop threshold; soft networking guidance.
- NVDA reports earnings Thursday.
## University
- **Prof. Lindqvist** asks which consistency model your group chose — reply needed.
- **Operations Management — Quiz 10 tomorrow 20:00** (B30). Deadline added.
```

flagged: `[{topic:"Markets", item:"AVGO", reason:"-3.4%, crosses 3% drop threshold"}, {topic:"University", item:"m1", reason:"question from professor"}, {topic:"University", item:"Operations Management — Quiz 10, 2026-12-08 20:00", reason:"quiz tomorrow"}]`
