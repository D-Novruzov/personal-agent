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

1. `search_emails` with `is:unread newer_than:1d` (or the window the task gives).
2. From subject + sender + snippet, pick at most 5 candidates. Open each with `get_email`.
3. Classify each opened email:
   - **needs reply** — a direct question or request to the user from a person (professor, TA, teammate, admin office).
   - **has deadline** — a dated obligation for the user: submission, registration, quiz, exam, midterm, presentation (see `deadline-extraction`).
   - **FYI** — informative, no action.
   - **ignore** — newsletters, marketing, automated notifications without action.
4. Report only "needs reply" and "has deadline" items.

## Output format

One bullet per item: `**<sender>** — <what they want> (<email id>)`.

## Example

- **Prof. Lindqvist** — asks which consistency model the group chose (m1)
- Campus newsletter → ignored, not listed
