#!/bin/sh
set -e
# Load seed JSON into Postgres once (locations and/or titles if empty).
# Run in the background so the HTTP server can pass health checks during import.
if [ -n "$DATABASE_URL" ] && [ -f /app/scripts/bootstrap-import.mjs ]; then
  (
    export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=1024}"
    node /app/scripts/bootstrap-import.mjs || echo "[entrypoint] bootstrap-import failed"
  ) &
fi
exec "$@"
