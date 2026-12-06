---
name: email-reply
description: Draft a reply to an email in the user's voice. Drafts go through send_email, which only creates an approval request. Use when the user asks to reply, answer or respond to an email.
---

# Email reply

TODO: add tone examples from `recall`.

- Read the thread first (`get_email`), then draft a short plain-text reply.
- Reply in the same account the email arrived in; pass `replyThreadId`.
- Call `send_email` once; tell the user the draft is waiting in Approvals.
