# syntax=docker/dockerfile:1
# Multi-stage build for the api service. Build context = repo root.
# Supports linux/arm64 and linux/amd64.

# ---- deps: install the full workspace (for building) ----
FROM node:22-slim AS deps
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /repo
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile

# ---- build: generate the Prisma client, compile TypeScript ----
FROM deps AS build
WORKDIR /repo
RUN pnpm --filter @agent/db generate
RUN pnpm build
# Build the PWA (Vite) — it is not part of the root `tsc -b` solution.
RUN pnpm --filter @agent/web build
# Produce a pruned, production-only deployment of just this app.
RUN pnpm deploy --filter=@agent/api --prod /app

# ---- runtime: minimal image, non-root ----
FROM node:22-slim AS runtime
ENV NODE_ENV=production
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
# Prisma needs openssl at runtime.
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app .
# Bundle the built PWA; api serves it at "/" (see ServeStaticModule).
COPY --from=build /repo/apps/web/dist ./public
ENV WEB_DIST_PATH=/app/public
COPY --chmod=0755 docker/api-entrypoint.sh /usr/local/bin/api-entrypoint.sh
USER node
EXPOSE 3000
ENTRYPOINT ["api-entrypoint.sh"]
CMD ["node", "dist/main.js"]
