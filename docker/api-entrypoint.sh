#!/bin/sh
set -e

# api owns schema migrations: apply them before the server starts.
# The Prisma schema ships inside the deployed @agent/db package.
echo "[api-entrypoint] running prisma migrate deploy..."
pnpm exec prisma migrate deploy --schema node_modules/@agent/db/prisma/schema.prisma

echo "[api-entrypoint] starting: $*"
exec "$@"
