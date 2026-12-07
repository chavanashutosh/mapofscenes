/**
 * Creates the Map of Scenes Agent Access product + monthly price in Stripe.
 *
 * Usage:
 *   set STRIPE_SECRET_KEY=sk_...
 *   node scripts/setup-stripe-agent.mjs
 *
 * Prints STRIPE_PRICE_ID for Dokploy. Then create a webhook endpoint at
 * https://mapofscenes.com/api/stripe/webhook for:
 *   customer.subscription.updated
 *   customer.subscription.deleted
 */
import Stripe from "stripe";

const key = process.env.STRIPE_SECRET_KEY?.trim();
if (!key) {
  console.error("Set STRIPE_SECRET_KEY first.");
  process.exit(1);
}

const stripe = new Stripe(key);
const amount = Number(process.env.STRIPE_PRICE_CENTS || 2900);
const currency = (process.env.STRIPE_CURRENCY || "eur").toLowerCase();

const product = await stripe.products.create({
  name: "Map of Scenes Agent Access",
  description:
    "Paid Agent API for structured Map of Scenes location JSON. No display ads.",
  metadata: { product: "mapofscenes_agent_api" },
});

const price = await stripe.prices.create({
  product: product.id,
  unit_amount: amount,
  currency,
  recurring: { interval: "month" },
  metadata: { product: "mapofscenes_agent_api" },
});

console.log("Product:", product.id);
console.log("Price:", price.id);
console.log("");
console.log("Add to Dokploy environment:");
console.log(`STRIPE_SECRET_KEY=${key.slice(0, 12)}…`);
console.log(`STRIPE_PRICE_ID=${price.id}`);
console.log(
  "STRIPE_WEBHOOK_SECRET=whsec_…  # from Developers → Webhooks → Add endpoint",
);
console.log("NEXT_PUBLIC_APP_URL=https://mapofscenes.com");
