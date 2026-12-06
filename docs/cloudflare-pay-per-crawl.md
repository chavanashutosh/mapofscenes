# Cloudflare Pay Per Crawl (Map of Scenes)

**Status: deferred.** `mapofscenes.com` should run fully with Cloudflare DNS proxying **without** enabling Pay Per Crawl until Cloudflare billing / plan access is ready. Until then, leave AI crawlers on **Allow** (or leave charge disabled) so the site stays citeable.

Pay Per Crawl is configured in the **Cloudflare dashboard**, not in Next.js. The app stays the origin (Orbytals / Dokploy); Cloudflare sits in front and can later charge AI crawlers for successful `HTTP 200` fetches.

Pay Per Crawl is a **private beta** feature of [AI Crawl Control](https://developers.cloudflare.com/ai-crawl-control/features/pay-per-crawl/what-is-pay-per-crawl/). Apply at [cloudflare.com/paypercrawl-signup](https://www.cloudflare.com/paypercrawl-signup/) as a publisher when ready to pay.

## Prerequisites (do now)

1. Domain **mapofscenes.com** on Cloudflare (zone already in account).
2. Orange-cloud **proxied** A/CNAME to the Orbytals origin.
3. Public pages return **200** for crawlers: `/`, `/locations/*`, `/llms.txt`, markdown mirrors (no auth wall).

## Enable Pay Per Crawl (later, after billing)

1. **Account Settings → Pay Per Crawl → Domain Access**  
   Set the mapofscenes.com zone **Visibility** to **Visible**.

2. **AI Crawl Control → Payments**  
   Enable Pay Per Crawl and set a default price (minimum **$0.001** USD per successful content retrieval).

3. **AI Crawl Control → Security**  
   Per crawler, choose **Charge** / **Allow** / **Block**. Prefer **Allow** for search engines; **Charge** for training/scrape bots.

## Recommended crawler policy (when enabling)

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
| `/developers` | Paid Agent API docs |

## Env

`NEXT_PUBLIC_APP_URL=https://mapofscenes.com`
