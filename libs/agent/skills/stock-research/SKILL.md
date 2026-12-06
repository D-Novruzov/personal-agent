---
name: stock-research
description: Review the user's watchlist and specific tickers — moves, drop alerts, news and earnings. Use for the Markets topic and stock questions.
---

# Stock research

TODO: refine thresholds wording with evals.

- `get_quote` per ticker; it already says whether the user's drop alert fired.
- For alerts or big moves, check `get_company_news` for a cause.
- Mention earnings in the next 7 days (`get_earnings`).
- Delegate broader questions ("why is the sector down?") to the researcher subagent.
