# Stripe Agent API (optional)

**Default monetization is Cloudflare AI Crawl Control** (charge crawlers, not humans). Humans browse Map of Scenes free — no ads, no paywall.

Stripe Agent Access (`/developers` checkout, `ra_…` keys) is **optional** if you later want a separate B2B bulk JSON product. It is **not** required to earn from Cloudflare.

## If you enable Stripe later

1. Use a dedicated **Map of Scenes** live Stripe account (not an unrelated wedding/sandbox account).
2. ```bash
   set STRIPE_SECRET_KEY=sk_live_…
   node scripts/setup-stripe-agent.mjs
   ```
3. Webhook: `https://mapofscenes.com/api/stripe/webhook`  
   Events: `customer.subscription.updated`, `customer.subscription.deleted`
4. Dokploy env: `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET`

Until those are set, `/developers` shows checkout as unconfigured and the free sample API remains available.

## Related

- [docs/cloudflare-pay-per-crawl.md](./cloudflare-pay-per-crawl.md) — primary revenue path
