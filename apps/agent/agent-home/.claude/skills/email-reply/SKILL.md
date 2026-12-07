---
name: email-reply
description: Draft a reply to an email in the user's voice. The draft is created through send_email and is only sent after the user taps Approve on it in the app. Use when the user asks to reply to, answer or respond to an email.
---

# Email reply

## Goal

A short, correct plain-text reply the user can approve without editing.

## Tools

`get_email` (read the thread first), `recall` (tone or signature preferences if not in `<facts>`),
`send_email` (creates the draft).

## Steps

1. Read the email you are replying to with `get_email`.
2. Write a reply that answers exactly what was asked. If you need information you don't have, ask the user instead of guessing.
3. Reply from the account the email arrived in; set `to` to the sender, `replyThreadId` to the email's threadId, keep the subject with "Re: ".
4. Call `send_email` once. Tell the user the draft is waiting for approval: they tap Approve on it (Dashboard or Approvals). Never say it was sent.

## Output format

Plain-text body: greeting, 1–3 short paragraphs, sign-off with the user's first name.

## Example

User: "Tell Prof. Lindqvist we chose causal consistency."
→ `send_email({ account: "UNIVERSITY", to: ["a.lindqvist@uni.example.edu"], subject: "Re: Distributed Systems project", body: "Dear Prof. Lindqvist,\n\nOur group chose causal consistency ...\n\nKind regards,\nDavit", replyThreadId: "thread_ds_project" })`
