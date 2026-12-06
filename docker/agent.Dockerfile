# syntax=docker/dockerfile:1
# agent: NestJS (Fastify) HTTP API + every agent run. Build context = repo root.
# Multi-arch (linux/arm64 + linux/amd64).

# ---- deps: fetch from the lockfile only (cache-friendly), then offline install ----
FROM node:22-slim AS deps
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /repo
# package.json pins pnpm (packageManager) for corepack.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm fetch
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --offline --frozen-lockfile

# ---- build: Prisma client, TypeScript, PWA, pruned production deploy ----
FROM deps AS build
WORKDIR /repo
RUN pnpm --filter @agent/db exec prisma generate
RUN pnpm build
# The PWA served by the agent always talks to the real API (dev default is mock).
# VITE_* values are public and baked into the bundle at build time.
ARG VITE_VAPID_PUBLIC_KEY=
RUN VITE_API_MODE=http VITE_VAPID_PUBLIC_KEY=$VITE_VAPID_PUBLIC_KEY pnpm --filter @agent/web build
RUN pnpm deploy --filter=@agent/agent-app --prod /app
# The deployed @agent/db copy needs its own generated Prisma client.
RUN cd /app && "$(readlink -f node_modules/@agent/db)/node_modules/.bin/prisma" generate --schema "$(readlink -f node_modules/@agent/db)/prisma/schema.prisma"

# ---- runtime: minimal, non-root ----
FROM node:22-slim AS runtime
ENV NODE_ENV=production
# openssl: Prisma engines. ca-certificates: HTTPS to Anthropic/Google/Finnhub.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build --chown=node:node /app .
COPY --from=build --chown=node:node /repo/apps/web/dist ./public
# Agent home: SDK cwd with .claude/skills (settingSources: ['project']).
COPY --from=build --chown=node:node /repo/apps/agent/agent-home ./agent-home
ENV AGENT_HOME=/app/agent-home
ENV WEB_DIST_PATH=/app/public
COPY --chmod=0755 docker/agent-entrypoint.sh /usr/local/bin/agent-entrypoint.sh
USER node
# The SDK keeps chat session transcripts under $HOME/.claude (container-local, ephemeral).
ENV HOME=/home/node
EXPOSE 3000
ENTRYPOINT ["agent-entrypoint.sh"]
CMD ["node", "dist/main.js"]
