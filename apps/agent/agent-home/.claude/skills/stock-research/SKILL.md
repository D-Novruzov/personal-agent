---
name: stock-research
description: Check watchlist stocks or specific tickers — price moves, drop alerts, the news behind a move, upcoming earnings. Use for the Markets topic, alert runs and any question about a stock.
---

# Stock research

## Goal

Say which stocks need attention and why, in a few lines.

## Tools

`<market>` in the task when present (today's quotes and threshold decisions, made in code),
`get_quotes` / `get_quote` (price + whether the fall crosses the user's drop threshold; facts only, they send nothing) only for tickers NOT in `<market>`, `get_company_news`, `get_earnings`,
`update_watchlist` only when the user asks. Delegate open questions ("why is the whole sector
down?") to the `researcher` subagent with the full question and the numbers you already have.

## Steps

1. Take the quotes from `<market>`. Without `<market>` (chat), call `get_quotes` once for the tickers asked about (or `get_quote` for one). Unavailable tickers are listed once as unavailable.
2. A move is **critical** when it crosses its threshold (`crossesThreshold yes` / `crossesDropThreshold: true`), or the absolute change is ≥ 2× the ticker's threshold in either direction. Describe it as crossing the threshold — never as an alert that fired (the app decides and sends alerts, not you).
   If the markets are closed (`<market>` says so, or `stale: true`), nothing is critical: say "markets closed" and give the last session's moves only if asked.
3. For each critical move, call `get_company_news` (2 days) and give the most likely cause in one line. If no news explains it, say "no clear cause".
4. `get_earnings` for the next 7 days; mention watchlist names reporting soon.

## Output format

`**<TICKER> <change>%** — <cause or "no clear cause">` for critical moves; plain bullets for earnings.

## Example

- **AVGO -3.4%** — crosses your 3% drop threshold; soft networking guidance (Reuters).
- NVDA reports Thursday after close.
