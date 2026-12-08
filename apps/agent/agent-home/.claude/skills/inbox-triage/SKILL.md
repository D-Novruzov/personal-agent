---
name: inbox-triage
description: Triage recent mail in one mailbox — find what needs a reply or contains a deadline, ignore the rest. Use for the University topic and when the user asks "anything important in my inbox/uni mail?".
---

# Inbox triage

## Goal

Surface the few emails that need the user, without opening everything.

## Tools

`search_emails` (skim), `get_email` (open only promising ones), then `add_deadline` via the
`deadline-extraction` skill when an email has a due date.

## Steps

The user's own sent messages are **not inbox items**: never report, open or count them.
`search_emails` leaves them out by default; don't set `includeSent` during triage.

Triage has two passes with different windows:

1. **Deadlines** (UNIVERSITY): `search_emails` with the deadline scan query, read **and** unread —
   `in:inbox -from:me newer_than:15d` by default; scheduled runs get the exact query (with the
   configured number of days) in `<deadlines>`, use it verbatim with `max: 50`. Never add `is:unread`:
   an email the user already opened can still hold a deadline. If the result says `omitted`,
   run the `next` search it gives so the oldest mail in the window is scanned too.
   - Skip emails whose id is listed as already recorded in `<deadlines>`.
   - Open an email with `get_email` only when its subject or snippet suggests a date or an
     obligation (deadline, due, submit, assignment, task, homework, lab, project, quiz, exam,
     midterm, presentation, registration, payment) — e.g. a course email titled "<course>, task3". Then follow `deadline-extraction`.
2. **Needs reply**: focus on recent mail — `is:unread newer_than:1d` (or the window the task
   gives), plus anything recent from pass 1. From subject + sender + snippet, pick at most 5
   candidates and open each with `get_email`.
3. Classify each opened email:
   - **needs reply** — a direct question or request to the user from a person (professor, TA, teammate, admin office).
   - **has deadline** — a dated obligation for the user: submission, registration, quiz, exam, midterm, presentation (see `deadline-extraction`).
   - **FYI** — informative, no action.
   - **ignore** — newsletters, marketing, automated notifications without action.
4. Report only "needs reply" and "has deadline" items (a deadline that was already recorded is not news unless it is inside the warning window).

## Output format

One bullet per item: `**<sender>** — <what they want> (<email id>)`.

## Example

- **Prof. Lindqvist** — asks which consistency model the group chose (m1)
- Campus newsletter → ignored, not listed
- Email m7 from 13 days ago, already read, subject "AI course — assignment deadline" → opened (subject suggests a deadline), deadline recorded
- Email m3 listed as already recorded in `<deadlines>` → skipped, not opened
