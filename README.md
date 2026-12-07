# Map of Scenes

Interactive web map of real-world film and TV filming locations — **[mapofscenes.com](https://mapofscenes.com)**.

Inspired by the *idea* of film-location discovery sites — **not** scraped from Atlas of Wonders or any copyrighted blog content. Seed entries use original short summaries and Wikimedia Commons images (credited on each card).

## Stack

- Next.js (App Router) + TypeScript + Tailwind CSS
- MapLibre GL JS on OpenFreeMap tiles
- JSON files under `data/` for published locations, submissions, users, and Agent API keys
- Stripe for paid Agent API (no ads)
- Deploy: Orbytals (Dokploy) behind Cloudflare DNS

## Getting started

```bash
npm install
cp .env.example .env.local   # set NEXT_PUBLIC_APP_URL; add Stripe keys for checkout
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Agent discovery & monetization

- `/llms.txt`, `/sitemap.xml`, `/locations/{id}`, `/locations/{id}.md` — citeable public pages
- `/developers` — paid Agent API docs + Stripe checkout
- `GET /api/locations` — free sample only; full dump at `GET /api/v1/locations` with `Authorization: Bearer ra_…`
- Cloudflare Pay Per Crawl: deferred until billing — see [docs/cloudflare-pay-per-crawl.md](docs/cloudflare-pay-per-crawl.md)
- Cloudflare Web Analytics: create a site under **Web Analytics** in the Cloudflare dashboard, set `NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN` in Dokploy, and redeploy. Zone Traffic Analytics work automatically while DNS is proxied (orange cloud).

## Data

| File | Purpose |
|------|---------|
| `data/locations.json` | Published locations shown on the map |
| `data/submissions.json` | Pending user contributions |
| `data/users.json` / `data/sessions.json` | Auth |
| `data/api-keys.json` | Hashed Agent API keys |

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
