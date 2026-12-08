#!/bin/sh
set -e
# Load seed JSON into Postgres once (locations and/or titles if empty).
# Run in the background so the HTTP server can pass health checks during import.
# On managed platforms Postgres may not be ready when this container starts;
# retrying prevents one transient connection failure from leaving production empty.
if [ -n "$DATABASE_URL" ] && [ -f /app/scripts/bootstrap-import.mjs ]; then
  (
    export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=1024}"
    attempt=1
    max_attempts="${BOOTSTRAP_MAX_ATTEMPTS:-30}"
    while [ "$attempt" -le "$max_attempts" ]; do
      if node /app/scripts/bootstrap-import.mjs; then
        exit 0
      fi
      echo "[entrypoint] bootstrap-import attempt $attempt/$max_attempts failed; retrying in 10s"
      attempt=$((attempt + 1))
      sleep 10
    done
    echo "[entrypoint] bootstrap-import gave up after $max_attempts attempts"
  ) &
fi
exec "$@"
