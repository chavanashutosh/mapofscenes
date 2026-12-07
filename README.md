# Map of Scenes

Interactive web map of real-world film and TV filming locations — **[mapofscenes.com](https://mapofscenes.com)**.

Inspired by the *idea* of film-location discovery sites — **not** scraped from Atlas of Wonders or any copyrighted blog content. Seed entries use original short summaries and Wikimedia Commons images (credited on each card).

## Stack

- Next.js (App Router) + TypeScript + Tailwind CSS
- MapLibre GL JS on OpenFreeMap tiles
- JSON files under `data/` for published locations, submissions, users, and Agent API keys
- Cloudflare AI Crawl Control / Agent Readiness (primary monetization)
- Optional Stripe Agent API (off by default — humans are never charged)
- Deploy: Orbytals (Dokploy) behind Cloudflare DNS

## Getting started

```bash
npm install
cp .env.example .env.local   # set NEXT_PUBLIC_APP_URL
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Agent discovery & monetization

**Humans never pay.** No display ads. Earn by charging **AI crawlers** at Cloudflare:

- **Cloudflare AI Crawl Control + Pay Per Crawl / Pay Per Use** — see [docs/cloudflare-pay-per-crawl.md](docs/cloudflare-pay-per-crawl.md)
- **Agent Readiness** — Content Signals, markdown negotiation, `llms.txt`, API catalog

Also:

- `/llms.txt`, `/sitemap.xml`, `/locations/{id}`, `/locations/{id}.md`, `Accept: text/markdown`
- `/.well-known/api-catalog` — RFC 9727 discovery
- `GET /api/locations` — free sample (20 rows)
- `/api/map/points` — browser map pin feed (not for scrapers)
- Optional Stripe bulk API: [docs/stripe-agent-api.md](docs/stripe-agent-api.md)
- Cloudflare Web Analytics: set `NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN` in Dokploy when using the beacon
- Instagram: set `NEXT_PUBLIC_INSTAGRAM_URL` (and optional `INSTAGRAM_APP_*` for admin publishing). See [docs/instagram.md](docs/instagram.md)

## Data

| File | Purpose |
|------|---------|
| `data/locations.json` | Published locations shown on the map |
| `data/submissions.json` | Pending user contributions |
| `data/users.json` / `data/sessions.json` | Auth |
| `data/api-keys.json` | Hashed Agent API keys |
| `data/instagram-auth.json` | Instagram long-lived token (gitignored) |

Promote submissions via **Admin** (`/admin`) when signed in as an admin.

## Contribute flow

`/contribute` requires login. Posts go to `POST /api/contribute` and stay `pending` until an admin approves them.

## Scripts

```bash
npm run dev      # development server
npm run build    # production build
npm run start    # run production build
npm run lint     # eslint
```

## Image & poster credits

Every location panel shows:

- **Location photo** — Wikimedia photographer credit and licence where available
- **Film poster** — Wikipedia/studio artwork with a clear note that posters may be copyrighted and are shown for identification only

Prefer Commons URLs when contributing location photos. Only submit poster links you have rights to share.
