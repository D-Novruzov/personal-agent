---
name: deadline-extraction
description: Extract explicit due dates (submissions, payments, registrations) from an email the user received and record them with add_deadline. Use whenever an opened email states a date by which the user must do something.
---

# Deadline extraction

## Goal

Every real deadline is in the deadlines list exactly once.

## Tools

`get_email` (already opened during triage), `add_deadline`.

## Steps

1. Find explicit dates the user must act by. Skip vague ones ("soon", "later this term") and events the user merely attends.
2. Resolve relative dates ("Friday 23:59", "in two weeks") against the email's date, in the email's time zone if stated.
3. Call `add_deadline` with `sourceMsgId` = the email id, so repeats are harmless.
4. Title: `<Course or sender> — <what is due>`.

## Output format

One line per deadline added: `Deadline added: <title>, <due date>`.

## Example

Email m1 (sent Mon 2026-12-07): "Please submit the final report by Friday 23:59."
→ `add_deadline({ title: "Distributed Systems — final report", dueAt: "2026-12-11T23:59:00+01:00", account: "UNIVERSITY", sourceMsgId: "m1" })`
