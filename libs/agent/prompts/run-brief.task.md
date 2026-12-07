Write today's morning brief ({{date}}) with the `morning-brief` skill.

<topics>
{{topics}}
</topics>

<watchlist>
{{watchlist}}
</watchlist>

<market>
{{market}}
</market>

<deadlines>
Open deadlines already recorded (warning window: the next {{warningHours}} hours):
{{deadlines}}
</deadlines>

Go through the topics in order and follow each topic's instructions and skills. If you delegate to the `researcher`, wait for its summary before writing the brief.

`<market>` already has today's quote for every watchlist ticker, computed in code: price, change %, threshold and whether the fall crosses it. Use it as is — do not call `get_quote` or `get_quotes` for those tickers. Flag exactly the tickers marked `crossesThreshold yes`. If `<market>` says the markets are closed, the Markets section says "Markets closed" and flags no drops.

Quizzes, exams, midterms and presentations are deadlines. When mail announces one inside the warning window, put it in `flagged`, and record it with `add_deadline` (dueAt = the class start time) unless it is already in `<deadlines>` with the same title and date. If emails disagree on its date or time, record the most likely one with a `note` such as "time uncertain: 18:00 vs 20:00" and put the same note in the flagged reason.

Return the brief as structured output: `markdown` (the full brief) and `flagged` (every item that needs attention; an empty list on a quiet day).
