Run the daily alert check ({{date}}).

1. Watchlist drop alerts — default threshold {{defaultPct}}% with these per-ticker overrides: {{overrides}}.
   Check the watchlist tickers with `get_quote` (it reports whether the alert fired). For any that fired, look for a cause with `get_company_news`.
2. Deadlines due within the next {{warningHours}} hours:
{{deadlines}}

If anything fired, call `notify_user` once with a short summary (tickers with % move and cause; deadlines with due time). If nothing fired, do nothing.
