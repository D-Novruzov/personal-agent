---
name: stock-research
description: Check watchlist stocks or specific tickers — price moves, drop alerts, the news behind a move, upcoming earnings. Use for the Markets topic, alert runs and any question about a stock.
---

# Stock research

## Goal

Say which stocks need attention and why, in a few lines.

## Tools

`get_quote` (price + whether the fall crosses the user's drop threshold; facts only, it sends nothing), `get_company_news`, `get_earnings`,
`update_watchlist` only when the user asks. Delegate open questions ("why is the whole sector
down?") to the `researcher` subagent with the full question and the numbers you already have.

## Steps

1. `get_quote` for each ticker in `<watchlist>` (or the ones asked about). If it returns `available: false`, list the ticker once as unavailable and move on.
2. A move is **critical** when `crossesDropThreshold` is true, or the absolute change is ≥ 2× the ticker's threshold in either direction. Describe it as crossing the threshold — never as an alert that fired unless `notify_user` was called.
3. For each critical move, call `get_company_news` (2 days) and give the most likely cause in one line. If no news explains it, say "no clear cause".
4. `get_earnings` for the next 7 days; mention watchlist names reporting soon.

## Output format

`**<TICKER> <change>%** — <cause or "no clear cause">` for critical moves; plain bullets for earnings.

## Example

- **AVGO -3.4%** — crosses your 3% drop threshold; soft networking guidance (Reuters).
- NVDA reports Thursday after close.
