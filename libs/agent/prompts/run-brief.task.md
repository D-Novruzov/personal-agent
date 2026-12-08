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

Deadline scan query for UNIVERSITY (read and unread mail): `{{deadlineQuery}}`
Emails that already produced a recorded deadline (skip them; do not open them again): {{recordedSources}}
</deadlines>

Go through the topics in order and follow each topic's instructions and skills. If you delegate to the `researcher`, wait for its summary before writing the brief.

`<market>` already has today's quote for every watchlist ticker, computed in code: price, change %, threshold and whether the fall crosses it. Use it as is — do not call `get_quote` or `get_quotes` for those tickers. Flag exactly the tickers marked `crossesThreshold yes`. If `<market>` says the markets are closed, the Markets section says "Markets closed" and flags no drops.

Deadlines: run `search_emails` on UNIVERSITY with exactly the scan query above and `max: 50`, read or unread — do not add `is:unread`. If the result has `omitted`, you must run its `next` search before writing the brief, so the oldest mail in the window is scanned too. Skip every email whose id is in the recorded list. Open an email with `get_email` only when its subject or snippet suggests a date or an obligation (deadline, due, submit, assignment, task, homework, lab, project, quiz, exam, midterm, presentation, registration, payment); a course email titled like "<course>, task3" is an assignment, so open it. Record every deadline you find with `add_deadline` (via `deadline-extraction`), however far away it is; the warning window only decides what goes into `flagged`. The "needs a reply" part of triage still looks only at recent mail (the last day or two).

Quizzes, exams, midterms and presentations are deadlines; their dueAt is the class start time. Put the ones inside the warning window in `flagged`. If emails disagree on a date or time, or one email contradicts itself, record the most likely value with a `note` naming the contradiction (e.g. "time uncertain: 18:00 vs 20:00") and put the same note in the flagged reason.

Return the brief as structured output: `markdown` (the full brief) and `flagged` (every item that needs attention; an empty list on a quiet day).
