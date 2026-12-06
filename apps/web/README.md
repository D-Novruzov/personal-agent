# @agent/web — PWA frontend (M6a)

Installable React PWA: **Dashboard**, **Chat**, **Brief**, **Approvals**, **Deadlines**,
**Settings**. It talks to the `agent` service over HTTP under `/api/*` — never to
the scheduler or the database.

## Architecture (why it's structured this way)

- **Contract first.** Every endpoint is a zod schema + inferred type in
  `@agent/contracts` (`libs/contracts/src/web.ts`), shared by web now and the
  `api` later. HTTP responses are validated against those schemas at runtime.
- **Adapter pattern for the backend.** `src/api/client.ts` defines the
  `ApiClient` port. Two adapters implement it:
  - `MockApiClient` — in-memory data for tests and explicit development use;
    production builds always enforce HTTP.
  - `HttpApiClient` — real `fetch` + SSE parsing, validates responses.
    The application always uses HTTP; production builds explicitly enforce it.
- **Components never call `fetch`.** They go through React Query hooks
  (`src/hooks/queries.ts`) that use the injected `ApiClient`. Enforced by
  ESLint: `apps/web` may import only `@agent/contracts` from `libs/*`.
- **Voice is isolated** in `src/hooks/useSpeechInput.ts` (push-to-talk STT) and
  `src/hooks/useSpeaker.ts` (TTS), so a server-side STT/TTS can replace them
  later without touching screens. The mic is hidden when `SpeechRecognition`
  is unsupported. **Approvals are tap-only — never actionable by voice.**

## Run it

```bash
# Live API mode (default) — the agent API must be running on :3000
pnpm --filter @agent/web dev
# → http://localhost:5173
```

The dashboard opens at `/` and provides Executive Bento, Morning Digest, and
Command Center views. Composing from its safety modal creates a **pending
approval draft**; nothing is sent until the user explicitly approves it in
Approvals.

Dashboard sections display API results only: deadlines, watchlist symbols and
alert thresholds, pending email actions, and the latest saved brief. Quotes,
unread inbox listings, and a separate news feed are not currently exposed as
dashboard API resources; use Command Center chat to ask the configured agent
to retrieve email or market information. When an endpoint has no data or
fails, the dashboard shows an empty or error state rather than sample records.

The dev server proxies `/api` → `http://localhost:3000` (see `vite.config.ts`).

## Test / build

```bash
pnpm --filter @agent/web test     # Vitest + Testing Library
pnpm --filter @agent/web build    # tsc --noEmit && vite build → apps/web/dist
```

The production build is served by the `agent` service at `/` (see
`ServeStaticModule` in `apps/agent`); the `agent` Docker image bundles `dist`.

## PWA & push

- Manifest + service worker via `vite-plugin-pwa` (injectManifest). Only the
  app shell is precached — **`/api` responses are never cached.**
- **Enable notifications** (Settings) requests permission, subscribes with
  `VITE_VAPID_PUBLIC_KEY`, and POSTs the subscription to `/api/push/subscribe`
  (a no-op in mock mode). The service worker shows the notification and, on
  click, opens Brief / Approvals / Deadlines based on `payload.screen`.
- **iOS:** push requires installing the app first — open in **Safari → Share →
  Add to Home Screen**, then enable notifications from the installed app.

## Env (public values only — no secrets)

| Var                     | Values           | Meaning                            |
| ----------------------- | ---------------- | ---------------------------------- |
| `VITE_VAPID_PUBLIC_KEY` | string           | public Web Push key (safe to ship) |
