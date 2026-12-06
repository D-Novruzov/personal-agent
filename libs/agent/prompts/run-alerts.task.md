Run the daily alert check ({{date}}) with the `stock-research` skill.

<watchlist>
Default drop alert: {{defaultPct}}%. Per-ticker thresholds:
{{watchlist}}
</watchlist>

<deadlines>
Due within the next {{warningHours}} hours:
{{deadlines}}
</deadlines>

1. Check each watchlist ticker with `get_quote` (it reports whether the alert fired). For any that fired, find a likely cause with `get_company_news`.
2. If anything fired or a deadline above is due within 24 hours, call `notify_user` once with a short summary: tickers with % move and cause; deadlines with due time. If nothing qualifies, do nothing.
