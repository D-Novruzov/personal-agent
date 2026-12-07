Daily alert check ({{date}}), with the `stock-research` skill.

These items need a notification today. They were decided in code (drop thresholds, deadline windows, overdue deadlines) and none of them has been notified today. Do not re-check prices or second-guess the list.

<alerts>
{{alerts}}
</alerts>

<market>
{{market}}
</market>

1. For each `drop` item, call `get_company_news` (2 days) and take the most likely cause in a few words; "no clear cause" if the news does not explain it.
2. Call `notify_user` exactly once. Title: the most urgent item (e.g. "NVDA -7.1%" or "Overdue: OM report"). Body: one short line per item — tickers with % move and cause; deadlines with their due time, saying "overdue" for overdue ones. Pass `about` exactly as: {{about}}
3. Report what `notify_user` returned, in one line.
