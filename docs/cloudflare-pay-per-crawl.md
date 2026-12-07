# Cloudflare AI Crawl Control & Agent Readiness (Map of Scenes)

**Policy: humans never pay.** No display ads, no user checkout. Money comes from **Cloudflare charging AI crawlers** (Pay Per Crawl / Pay Per Use / Monetization Gateway when available).

`mapofscenes.com` is proxied through Cloudflare (Free plan today). Use **AI Crawl Control** + **Agent Readiness** so crawlers that should pay get a clear Charge/402 path, while search/citation bots stay discoverable.

## Goals

1. **Maximize Cloudflare crawl revenue** — Charge training/bulk scrapers; never give them a free ride.
2. **Stay agent-ready** — high Agent Readiness so citation/search bots find citeable HTML/Markdown (and paid crawlers can complete 200s when they pay).
3. **Zero user charges** — map, location pages, and human browsing stay free.

## AI Crawl Control (Security)

Path: **Domain → AI Crawl Control → Security**

| Category | Action | Why |
|----------|--------|-----|
| Search (Googlebot, BingBot, Applebot, DuckAssistBot, OAI-SearchBot, Claude-SearchBot) | **Allow** (do not block) | SEO + human discovery |
| Citation / answer bots you want quoting you (e.g. PerplexityBot, ChatGPT-User) | **Allow** or **Charge** | Citations vs crawl fees — prefer **Charge** once PPC is live |
| Training / bulk scrapers (GPTBot, ClaudeBot, CCBot, Bytespider, Amazonbot, Meta-ExternalAgent, Google-Extended, …) | **Charge** if available, else **Block** | Primary revenue / no free training corpus |
| Unknown abusive bots | **Block** | No free ride |

**Critical:** If WAF / Bot Fight Mode **blocks** a crawler, that wins and **Charge never runs**. Unblock scrapers only when switching them to **Charge**.

### Pay Per Crawl (when unlocked)

Pay Per Crawl is a feature of [AI Crawl Control](https://developers.cloudflare.com/ai-crawl-control/features/pay-per-crawl/what-is-pay-per-crawl/) (closed beta). Apply at [cloudflare.com/paypercrawl-signup](https://www.cloudflare.com/paypercrawl-signup/) if Charge is missing.

1. **Account → Pay Per Crawl → Domain Access** — set mapofscenes.com **Visible**.
2. **AI Crawl Control → Payments / Preferences** — enable PPC; start at **$0.01** USD per successful content retrieval (min $0.001). Raise after you see paying crawlers.
3. Flip training bots from **Block → Charge**.
4. Configure **payouts** (Cloudflare merchant of record / Stripe Connect for publishers) when prompted.
5. Optional: **Monetize → Monetization Gateway** and **Pay Per Use** citation offers when shown.

Until Charge appears: keep training scrapers **Blocked** (already done for GPTBot / CCBot / Bytespider / ClaudeBot) so they do not scrape for free.

### 402 messaging (paid plans / when offered)

Prefer **Charge** or a **402 Payment Required** with a short licensing line over a silent 403 — crawlers learn a commercial path exists.

## Agent Readiness

Path: **Domain → Agent Readiness → Overview**

Rescan after each deploy. Origin already ships:

| Check | Origin support |
|-------|----------------|
| robots.txt + Content Signals | `/robots.txt` — `Content-Signal: ai-train=no, search=yes, ai-input=yes` + AI bot rules |
| Sitemap | `/sitemap.xml` |
| Markdown negotiation | `Accept: text/markdown` on `/locations/{id}` → markdown body; also `/locations/{id}.md` |
| llms.txt | `/llms.txt` |
| API catalog (RFC 9727) | `/.well-known/api-catalog` |
| Content-Signal response header | Set on HTML/Markdown responses via `proxy.ts` |
| Link headers | `api-catalog`, `llms.txt`, alternate markdown |

### Cloudflare Markdown for Agents

Dashboard toggle under **Agent Readiness → Markdown for Agents** requires **Pro+** (`mapofscenes.com` is Free today). Origin Accept negotiation covers the same Agent Readiness check without upgrading. Upgrade to Pro only if you want edge HTML→Markdown conversion for every page (not just location markdown).

## App surfaces (crawler-facing)

| Path | Role |
|------|------|
| `/llms.txt` | Agent discovery index |
| `/sitemap.xml` | Full location URL list |
| `/locations/{id}` | Canonical citeable HTML (free for humans) |
| `/locations/{id}.md` | Markdown mirror |
| `Accept: text/markdown` | Same markdown via content negotiation |
| `/.well-known/api-catalog` | API discovery |
| `/developers` | Agent docs + free sample JSON |
| `/api/locations` | Free sample (20 rows) |
| `/api/map/points` | Browser map only (not for scrapers) |

## Env

`NEXT_PUBLIC_APP_URL=https://mapofscenes.com`

No Stripe keys required for this monetization path.
