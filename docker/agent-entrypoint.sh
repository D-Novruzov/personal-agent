#!/bin/sh
set -e

# The agent container owns schema migrations: apply them before the server starts.
# The Prisma schema and CLI ship inside the deployed @agent/db package. The CLI
# shim resolves relative to its real .pnpm path, hence readlink -f.
echo "[agent-entrypoint] running prisma migrate deploy..."
"$(readlink -f node_modules/@agent/db)/node_modules/.bin/prisma" migrate deploy --schema "$(readlink -f node_modules/@agent/db)/prisma/schema.prisma"

echo "[agent-entrypoint] starting: $*"
exec "$@"
