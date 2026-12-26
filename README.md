# Map of Scenes

Interactive web map of real-world film and TV filming locations — **[mapofscenes.com](https://mapofscenes.com)**.

Inspired by the *idea* of film-location discovery sites — **not** scraped from Atlas of Wonders or any copyrighted blog content. Seed entries use original short summaries and Wikimedia Commons images (credited on each card).

## Stack

- Next.js (App Router) + TypeScript + Tailwind CSS
- MapLibre GL JS on OpenFreeMap tiles
- **Postgres** (Drizzle ORM) for locations + titles — viewport map queries scale to 500k+ rows
- JSON files under `data/` for submissions, users, sessions, and Agent API keys
- Cloudflare AI Crawl Control / Agent Readiness (primary monetization)
- Optional Stripe Agent API (off by default — humans are never charged)
- Deploy: Orbytals (Dokploy) behind Cloudflare DNS

## Getting started

```bash
npm install
cp .env.example .env.local   # set NEXT_PUBLIC_APP_URL + DATABASE_URL
npm run db:up                # Postgres on localhost:5433
npm run db:import            # load data/locations.json + titles.json
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Database

| Command | Purpose |
|---------|---------|
| `npm run db:up` | Start Postgres via Docker Compose (port **5433**) |
| `npm run db:push` | Push Drizzle schema (optional; import also creates tables) |
| `npm run db:import` | One-shot import from `data/*.json` into Postgres |

`DATABASE_URL` is required at runtime. Example:

```
DATABASE_URL=postgres://mapofscenes:mapofscenes@127.0.0.1:5433/mapofscenes
```

On Dokploy: attach a Postgres service, set `DATABASE_URL`, run `npm run db:import` once against that database (or bake import into your release job). Mount `/app/data` only for submissions/users/api-keys JSON.

## Agent discovery & monetization

**Humans never pay.** No display ads. Earn by charging **AI crawlers** at Cloudflare:

- **Cloudflare AI Crawl Control + Pay Per Crawl / Pay Per Use** — see [docs/cloudflare-pay-per-crawl.md](docs/cloudflare-pay-per-crawl.md)
- **Agent Readiness** — Content Signals, markdown negotiation, `llms.txt`, API catalog

Also:

- `/llms.txt`, `/sitemap.xml` (chunked), `/locations/{id}`, `/locations/{id}.md`, `Accept: text/markdown`
- `/.well-known/api-catalog` — RFC 9727 discovery
- `GET /api/locations` — free sample (SQL `LIMIT`)
- `GET /api/map/points?bbox=&zoom=` — browser viewport feed (not for scrapers)
- Optional Stripe bulk API: [docs/stripe-agent-api.md](docs/stripe-agent-api.md) — `GET /api/v1/locations?limit=&cursor=`
- Cloudflare Web Analytics: set `NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN` in Dokploy when using the beacon
- Instagram: set `NEXT_PUBLIC_INSTAGRAM_URL` (and optional `INSTAGRAM_APP_*` for admin publishing). See [docs/instagram.md](docs/instagram.md)

## Data

| Store | Purpose |
|-------|---------|
| Postgres `locations` | Published (+ approved) map locations |
| Postgres `titles` | Film/series catalogue for search |
| `data/submissions.json` | Pending user contributions |
| `data/users.json` / `data/sessions.json` | Auth |
| `data/api-keys.json` | Hashed Agent API keys |
| `data/instagram-auth.json` | Instagram long-lived token (gitignored) |
| `data/locations.json` | Seed / import source (not read at runtime) |

Promote submissions via **Admin** (`/admin`) when signed in as an admin.

## Contribute flow

`/contribute` requires login. Posts go to `POST /api/contribute` and stay `pending` until an admin approves them into Postgres.

## Scripts

```bash
npm run dev      # development server
npm run build    # production build
npm run start    # run production build
npm run lint     # eslint
npm run db:up    # local Postgres
npm run db:import
npm run enrich:wikidata   # free Wikidata/Wikipedia data: locations, facts, titles, posters
npm run update:weekly     # run the weekly catalogue update now (same job the app runs)
npm run seed:export       # write current Postgres data back into data/*.json seed files
npm run seed:check        # verify data/*.json counts match Postgres
npm run test:core         # offline checks: AI parser, seed files, migration journal
```

`npm run enrich:wikidata` also runs `seed:export` at the end, so the seed files stay in step with Postgres.

### Weekly update job

In production the app starts `scripts/weekly-update.mjs` on its own. It checks every 6 hours and runs when 7 days have passed since the last good run. The job adds new films/series, new filming locations, facts, posters and place photos from free Wikidata/Wikipedia data. It also runs `seed:export`. State is stored in Postgres (`bootstrap_meta` keys `weekly_update_*`), and a lock stops two runs at the same time. On a fresh database it waits until the first seed import is done. Set `WEEKLY_UPDATE_ENABLED=0` to turn it off, or `=1` to turn it on in development. Run it by hand with `npm run update:weekly`.

If the in-app scheduler is off, an external cron can trigger the same job. Set `CRON_SECRET` on the server, then schedule a request to `POST /api/cron/weekly` (GET also works):

```bash
curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://mapofscenes.com/api/cron/weekly
```

The route returns `202` and the job runs in the background. It uses the same 7-day rule and lock as the in-app scheduler. Add `?force=1` to skip the 7-day rule. Without `CRON_SECRET` the route returns `503`; a wrong or missing secret returns `401`.

### Search indexes

Search runs on local Postgres only (no external search service or API key):

- `scripts/search-indexes.sql` — creates the `pg_trgm` text indexes and the `titles.fact_text` column. Run it once on an existing database:
  `docker exec -i filmlocations-postgres-1 psql -U mapofscenes -d mapofscenes < scripts/search-indexes.sql`
- `drizzle/0004_search_indexes.sql` — the same SQL as a migration.
- `scripts/bootstrap-import.mjs` and `scripts/import-locations-json.ts` also create these indexes on a fresh database. Each step is guarded, so a missing `pg_trgm` extension never stops a boot or import.

## Image & poster credits

Every location panel shows:

- **Location photo** — Wikimedia photographer credit and licence where available
- **Film poster** — Wikipedia/studio artwork with a clear note that posters may be copyrighted and are shown for identification only

Prefer Commons URLs when contributing location photos. Only submit poster links you have rights to share.
