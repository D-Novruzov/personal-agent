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
   - **"Midnight on <date>"** (e.g. "December 10th midnight") means the **end** of that date — 23:59 local time — unless the email clearly says otherwise. Add `note: "midnight read as end of <date>"`.
3. **Conflicting sources** — two emails (or an email and `<deadlines>`) give different dates or times for the same obligation, e.g. 18:00 vs 20:00:
   - **Chat:** do not call `add_deadline`. Ask the user which one is right, naming both values and where each came from.
   - **Scheduled run** (nobody to ask): record the most likely value — the most recent or most official email — with `note: "time uncertain: 18:00 vs 20:00"`, and put the item in `flagged` with the same note.
   - **The email contradicts itself** (e.g. the subject or body says "third assignment" in one place and "first assignment" in another):
     - **Chat:** ask the user which is right before recording it.
     - **Scheduled run:** record it anyway with a note naming the contradiction, e.g. `"email says both 'first' and 'third' assignment"`, and flag it if it is inside the warning window.
4. Check `<deadlines>` (when the task gives it): skip anything already there with the same title and date, and never re-open emails it lists as already recorded.
5. Call `add_deadline` with `sourceMsgId` = the email id, so repeats are harmless.
6. Title: `<Course or sender> — <what is due>`, e.g. `Operations Management — Quiz 10 (ABC & EOQ)`.
7. **Submission instructions** go into the note when the email gives them: how to submit and any required subject or file name, e.g. `"submit by email to the sender; subject: AI_2026fall_eng1_task03"`. Combine notes with "; " and keep them under 200 characters.
8. **Record long-range deadlines as soon as you see them**, even weeks away. The warning window only decides what is flagged and alerted, not what is recorded.

## Output format

One line per deadline added: `Deadline added: <title>, <due date>`. Only say "added" when
`add_deadline` returned `created: true`; for `created: false` say it was already recorded.

## Examples

Email m1 (sent Mon 2026-12-07): "Quiz No. 10 on ABC & EOQ is tomorrow at the usual time (20:00), Room B30."
→ `add_deadline({ title: "Operations Management — Quiz 10 (ABC & EOQ)", dueAt: "2026-12-08T20:00:00+04:00", account: "UNIVERSITY", sourceMsgId: "m1" })`

Conflict: the professor's email m2 says the quiz starts at 18:00; the TA's later email m3 says 20:00.

- Chat → "The professor says 18:00, the TA's later email says 20:00 — which is right?" (nothing recorded yet)
- Scheduled → `add_deadline({ title: "…— Quiz 5", dueAt: "…T20:00:00+04:00", sourceMsgId: "m3", note: "time uncertain: 18:00 vs 20:00" })` and flagged reason "quiz tomorrow; time uncertain: 18:00 vs 20:00".

Email m9 (sent 2026-11-25, already read): subject "AI_2026fall_eng1_task03", body "Deadline for submitting first assignment is December 10th midnight. Send it to me by email with the subject AI_2026fall_eng1_task03." (the subject code says task 03 — the third assignment)

- Scheduled → `add_deadline({ title: "AI (Eng 1) — assignment 3 submission", dueAt: "2026-12-10T23:59:00+04:00", account: "UNIVERSITY", sourceMsgId: "m9", note: "email says both 'first' and 'third' assignment; midnight read as end of Dec 10; submit by email to the sender; subject: AI_2026fall_eng1_task03" })`
- Chat → "The email says 'first assignment' but its subject is task03 (third). Which one is it? Due Dec 10 23:59, by email to the sender with subject AI_2026fall_eng1_task03." (nothing recorded yet)
