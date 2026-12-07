---
name: deadline-extraction
description: Extract dated obligations (submissions, registrations, payments, quizzes, exams, midterms, presentations) from an email the user received and record them with add_deadline. Use whenever an opened email states a date by which, or at which, the user must do something.
---

# Deadline extraction

## Goal

Every dated obligation of the user is in the deadlines list exactly once.

## What counts as a deadline

Any dated obligation: submissions, registrations, payments, **quizzes, exams, midterms and
presentations**. In-class quizzes and exams count too — their due time (`dueAt`) is the class start
time. Not deadlines: vague dates ("soon", "later this term"), events the user may attend without
an obligation, and anything in the user's own sent messages (those are not inbox items).

## Tools

`get_email` (already opened during triage), `add_deadline`.

## Steps

1. Find the dated obligations in the email.
2. Resolve relative dates ("tomorrow", "Friday 23:59", "usual class time") against the email's date and anything the email or `<deadlines>` says about the class time. If the time is genuinely unknown, use the date at 09:00 and say the time is unconfirmed.
3. Check `<deadlines>` (when the task gives it): skip anything already there with the same title and date.
4. Call `add_deadline` with `sourceMsgId` = the email id, so repeats are harmless.
5. Title: `<Course or sender> — <what is due>`, e.g. `Operations Management — Quiz 10 (ABC & EOQ)`.

## Output format

One line per deadline added: `Deadline added: <title>, <due date>`. Only say "added" when
`add_deadline` returned `created: true`; for `created: false` say it was already recorded.

## Example

Email m1 (sent Mon 2026-12-07): "Quiz No. 10 on ABC & EOQ is tomorrow at the usual time (20:00), Room B30."
→ `add_deadline({ title: "Operations Management — Quiz 10 (ABC & EOQ)", dueAt: "2026-12-08T20:00:00+04:00", account: "UNIVERSITY", sourceMsgId: "m1" })`
