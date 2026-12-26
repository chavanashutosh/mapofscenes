# Map of Scenes — production image for Orbytals / Dokploy
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_PUBLIC_APP_URL=https://mapofscenes.com
ENV NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN=phc_1ieV8mL8EVcX1xhGO0vlBuvwqevGcwdliZ2ITwUw1wA
ENV NEXT_PUBLIC_POSTHOG_HOST=https://eu.i.posthog.com
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV NEXT_PUBLIC_APP_URL=https://mapofscenes.com

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# Mutable JSON (auth/submissions/api-keys). Safe to volume-mount /app/data.
COPY --from=builder --chown=nextjs:nodejs /app/data ./data
# Immutable seed catalog for Postgres bootstrap (not volume-mounted).
COPY --from=builder --chown=nextjs:nodejs /app/data/locations.json ./seed/locations.json
COPY --from=builder --chown=nextjs:nodejs /app/data/studio-locations.json ./seed/studio-locations.json
COPY --from=builder --chown=nextjs:nodejs /app/data/titles.json ./seed/titles.json
COPY --from=builder --chown=nextjs:nodejs /app/data/title-extras.json ./seed/title-extras.json
# One-shot seed into Postgres when tables are empty.
COPY --from=builder /app/scripts/bootstrap-import.mjs ./scripts/bootstrap-import.mjs
# Weekly catalogue update job (started by the app scheduler).
COPY --from=builder /app/scripts/enrich-wikidata.mjs ./scripts/enrich-wikidata.mjs
COPY --from=builder /app/scripts/export-seed-json.mjs ./scripts/export-seed-json.mjs
COPY --from=builder /app/scripts/weekly-update.mjs ./scripts/weekly-update.mjs
COPY --from=builder /app/node_modules/postgres ./node_modules/postgres
COPY docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x /app/docker-entrypoint.sh

USER nextjs
EXPOSE 3000
# Requires DATABASE_URL pointing at Postgres. Empty DB auto-imports data/*.json on boot.
ENTRYPOINT ["/app/docker-entrypoint.sh"]
CMD ["node", "server.js"]
