Write today's morning brief ({{date}}) with the `morning-brief` skill.

<topics>
{{topics}}
</topics>

<watchlist>
{{watchlist}}
</watchlist>

<deadlines>
Open deadlines already recorded (warning window: the next {{warningHours}} hours):
{{deadlines}}
</deadlines>

Go through the topics in order and follow each topic's instructions and skills. If you delegate to the `researcher`, wait for its summary before writing the brief.

Quizzes, exams, midterms and presentations are deadlines. When mail announces one inside the warning window, put it in `flagged`, and record it with `add_deadline` (dueAt = the class start time) unless it is already in `<deadlines>` with the same title and date.

Return the brief as structured output: `markdown` (the full brief) and `flagged` (every item that needs attention; an empty list on a quiet day).
