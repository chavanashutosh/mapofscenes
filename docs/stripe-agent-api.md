# Stripe Agent API (Map of Scenes)

**No display ads.** Structured bulk JSON is sold as **Map of Scenes Agent Access**.

## One-time setup

1. In Stripe (prefer a Map of Scenes / business account; live mode for production):
   ```bash
   set STRIPE_SECRET_KEY=sk_live_…   # or sk_test_… for sandbox
   node scripts/setup-stripe-agent.mjs
   ```
   Default price: **€29 / month** (`STRIPE_PRICE_CENTS=2900`, `STRIPE_CURRENCY=eur`).

2. **Developers → Webhooks → Add endpoint**
   - URL: `https://mapofscenes.com/api/stripe/webhook`
   - Events: `customer.subscription.updated`, `customer.subscription.deleted`
   - Copy Signing secret → `STRIPE_WEBHOOK_SECRET`

3. Dokploy **Environment** for `mapofscenes` web:
   ```
   NEXT_PUBLIC_APP_URL=https://mapofscenes.com
   STRIPE_SECRET_KEY=sk_…
   STRIPE_PRICE_ID=price_…
   STRIPE_WEBHOOK_SECRET=whsec_…
   ```
   Save and redeploy.

## Sandbox product (test mode)

Created in LuciaAshWedding sandbox:

- Product `prod_VlcEw2zLP1oyxc` — Map of Scenes Agent Access
- Price `price_1Uk4zrRIeSyYzgs1rL5UmujH` — €29 / month

Use that `STRIPE_PRICE_ID` with a test `STRIPE_SECRET_KEY`. For production, create the same product in **live** mode and switch Dokploy to live keys + webhook.

## Smoke test

1. Open `/developers` — Buy Agent Access should work (not “Stripe not configured”).
2. Complete Checkout → `/developers/success` shows `ra_…` once.
3. `GET /api/v1/locations` with `Authorization: Bearer ra_…` returns full JSON.
4. Cancel subscription in Stripe → key revoked via webhook.

## Related surfaces

| Path | Role |
|------|------|
| `/developers` | Checkout + docs |
| `/api/locations` | Free sample (20) |
| `/api/v1/locations` | Paid bulk |
| `/api/map/points` | Browser map only |
