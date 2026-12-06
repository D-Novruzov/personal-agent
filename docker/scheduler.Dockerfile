# syntax=docker/dockerfile:1
# scheduler: NestJS standalone (no HTTP). Cron + enqueue only; no Claude/Gmail.
# Build context = repo root. Multi-arch (linux/arm64 + linux/amd64).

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

FROM deps AS build
WORKDIR /repo
RUN pnpm --filter @agent/db exec prisma generate
RUN pnpm build
RUN pnpm deploy --filter=@agent/scheduler-app --prod /app
RUN cd /app && "$(readlink -f node_modules/@agent/db)/node_modules/.bin/prisma" generate --schema "$(readlink -f node_modules/@agent/db)/prisma/schema.prisma"

FROM node:22-slim AS runtime
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build --chown=node:node /app .
USER node
CMD ["node", "dist/main.js"]
