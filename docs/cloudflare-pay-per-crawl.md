# Cloudflare Pay Per Crawl (Map of Scenes)

**Status: enable.** `mapofscenes.com` is proxied through Cloudflare. Use AI Crawl Control to **Allow** search/citation crawlers and **Charge** training/bulk scrapers. Structured bulk JSON stays on the paid Agent API (`/developers`) — there are no display ads.

Pay Per Crawl is configured in the **Cloudflare dashboard**, not in Next.js. The app stays the origin (Orbytals / Dokploy); Cloudflare sits in front and charges AI crawlers for successful `HTTP 200` fetches when enabled.

Pay Per Crawl is a feature of [AI Crawl Control](https://developers.cloudflare.com/ai-crawl-control/features/pay-per-crawl/what-is-pay-per-crawl/). If Charge is not yet available on the zone, apply as a publisher at [cloudflare.com/paypercrawl-signup](https://www.cloudflare.com/paypercrawl-signup/).

## Prerequisites

1. Domain **mapofscenes.com** on Cloudflare (zone already in account).
2. Orange-cloud **proxied** A/CNAME to the Orbytals origin.
3. Public pages return **200** for crawlers: `/`, `/locations/*`, `/llms.txt`, markdown mirrors (no auth wall).
4. Stripe Agent API live in Dokploy (`STRIPE_*` secrets) for structured JSON sales.

## Enable Pay Per Crawl

1. **Account Settings → Pay Per Crawl → Domain Access**  
   Set the mapofscenes.com zone **Visibility** to **Visible**.

2. **AI Crawl Control → Payments**  
   Enable Pay Per Crawl and set a default price (minimum **$0.001** USD per successful content retrieval). Recommended start: **$0.01**.

3. **AI Crawl Control → Security / Crawlers**  
   Per crawler, choose **Charge** / **Allow** / **Block**. Prefer **Allow** for search engines; **Charge** for training/scrape bots.

4. **Monetize → Pay Per Use** (when offered)  
   Accept citation/use offers that pay without blocking discoverability.

5. **Monetization Gateway** (closed beta, US sellers only)  
   Optional for charging API-style agent traffic at the edge. Skip if not eligible — Agent API covers bulk JSON.

## Recommended crawler policy

| Category | Action | Why |
|----------|--------|-----|
| Search engine crawlers | **Allow** | Keep SEO and human discovery |
| AI citation bots you want quoting you | **Allow** (or Charge) | Citations vs crawl fees |
| Training / bulk scrapers | **Charge** | Primary PPC revenue |
| Unknown abusive bots | **Block** | No free ride |

Do **not** blanket-block all bots.

## Avoid rule conflicts

If **WAF** or **Bot Management** already **blocks** a crawler, that override wins and Pay Per Crawl **Charge** will not apply.

## App surfaces

| Path | Role |
|------|------|
| `/llms.txt` | Agent discovery index |
| `/sitemap.xml` | Full location URL list |
| `/locations/{id}` | Canonical citeable HTML |
| `/locations/{id}.md` | Markdown mirror |
| `/developers` | Paid Agent API docs + Stripe checkout |
| `/api/locations` | Free sample (20 rows) |
| `/api/v1/locations` | Paid bulk JSON (`Authorization: Bearer ra_…`) |
| `/api/map/points` | Browser map only (not for scrapers) |

## Env

`NEXT_PUBLIC_APP_URL=https://mapofscenes.com`
