Daily alert check ({{date}}), with the `stock-research` skill.

These watchlist drops crossed their threshold today. They were decided in code; the app sends one notification per item itself — you only write the text. Do not re-check prices or second-guess the list.

<drops>
{{drops}}
</drops>

<market>
{{market}}
</market>

For each drop, call `get_company_news` (2 days) and find the most likely cause in a few words; say "no clear cause" if the news does not explain it. Then return structured output: `items`, one per drop, with its `key` exactly as given and a `body` of one or two short sentences in {{language}}: the move with its % and threshold, then the cause. Keep tickers and numbers exactly as given.
