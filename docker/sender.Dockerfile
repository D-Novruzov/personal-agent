# syntax=docker/dockerfile:1
# Multi-stage build for the sender service (NestJS standalone, no HTTP).
# The ONLY image that carries the Gmail SEND adapter.
# Build context = repo root. Supports linux/arm64 and linux/amd64.

FROM node:22-slim AS deps
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /repo
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile

FROM deps AS build
WORKDIR /repo
RUN pnpm --filter @agent/db generate
RUN pnpm build
RUN pnpm deploy --filter=@agent/sender --prod /app

FROM node:22-slim AS runtime
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app .
USER node
CMD ["node", "dist/main.js"]
