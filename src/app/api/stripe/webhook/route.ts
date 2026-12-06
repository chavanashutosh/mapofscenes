import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { findKeyByStripeSubscription, revokeApiKey } from "@/lib/api-keys";
import { getStripe } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/** Keys are issued on the Checkout success page so the raw secret is shown once. */
export async function POST(request: Request) {
  const stripe = getStripe();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!stripe || !webhookSecret) {
    return NextResponse.json(
      { error: "Stripe webhook is not configured." },
      { status: 503 },
    );
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature." }, { status: 400 });
  }

  const rawBody = await request.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch {
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  if (
    event.type === "customer.subscription.deleted" ||
    event.type === "customer.subscription.updated"
  ) {
    const subscription = event.data.object as Stripe.Subscription;
    const record = await findKeyByStripeSubscription(subscription.id);
    if (record) {
      const inactive =
        event.type === "customer.subscription.deleted" ||
        subscription.status === "canceled" ||
        subscription.status === "unpaid" ||
        subscription.status === "incomplete_expired";
      if (inactive) {
        await revokeApiKey(record.id);
      }
    }
  }

  return NextResponse.json({ received: true });
}
