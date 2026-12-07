#!/bin/sh
set -e
# Load seed JSON into Postgres once (skip if table already has rows).
# Run in the background so the HTTP server can pass health checks during import.
if [ -n "$DATABASE_URL" ] && [ -f /app/scripts/bootstrap-import.mjs ]; then
  (node /app/scripts/bootstrap-import.mjs || echo "[entrypoint] bootstrap-import failed") &
fi
exec "$@"
