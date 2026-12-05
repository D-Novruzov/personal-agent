# web (placeholder)

The installable PWA (chat UI, approvals inbox, settings). **Arrives in M6.**

It will talk only to the `api` service over HTTP (`127.0.0.1:3000` behind a
reverse proxy) — never directly to the worker, sender, or database.

No package.json yet, so pnpm/TypeScript skip this directory until M6.
