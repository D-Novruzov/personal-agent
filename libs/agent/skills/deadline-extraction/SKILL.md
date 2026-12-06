---
name: deadline-extraction
description: Extract dated obligations (submissions, payments, registrations) from emails and record them with add_deadline. Use whenever an email mentions a due date.
---

# Deadline extraction

TODO: refine with evals (cases/brief.jsonl has deadline fixtures).

- Only record explicit dates; resolve relative dates ("next Friday") against the email's date.
- Always pass `sourceMsgId` so the same email never creates two deadlines.
- Title format: `<Course or sender> — <what is due>`.
