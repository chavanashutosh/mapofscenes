import Stripe from "stripe";
import { absoluteUrl } from "@/lib/site";

export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return null;
  return new Stripe(key);
}

export function isStripeConfigured(): boolean {
  return Boolean(
    process.env.STRIPE_SECRET_KEY?.trim() &&
      process.env.STRIPE_PRICE_ID?.trim() &&
      process.env.STRIPE_WEBHOOK_SECRET?.trim(),
  );
}

export async function createAgentCheckoutSession(input: {
  email: string;
}): Promise<{ url: string } | { error: string }> {
  const stripe = getStripe();
  const priceId = process.env.STRIPE_PRICE_ID?.trim();
  if (!stripe || !priceId) {
    return {
      error:
        "Stripe is not configured. Set STRIPE_SECRET_KEY and STRIPE_PRICE_ID.",
    };
  }

  const email = input.email.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    return { error: "Enter a valid email for the API key delivery." };
  }

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer_email: email,
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: absoluteUrl(
      "/developers/success?session_id={CHECKOUT_SESSION_ID}",
    ),
    cancel_url: absoluteUrl("/developers?cancelled=1"),
    metadata: {
      product: "mapofscenes_agent_api",
      email,
    },
    subscription_data: {
      metadata: {
        product: "mapofscenes_agent_api",
        email,
      },
    },
  });

  if (!session.url) {
    return { error: "Could not create Stripe Checkout session." };
  }
  return { url: session.url };
}
