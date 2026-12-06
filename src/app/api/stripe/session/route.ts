import { NextResponse } from "next/server";
import { createApiKey, listApiKeys } from "@/lib/api-keys";
import { getStripe } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/**
 * After Checkout success, exchange session_id for the API key once.
 * Creates the key if the webhook has not run yet (local/dev fallback).
 */
export async function GET(request: Request) {
  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json(
      { error: "Stripe is not configured." },
      { status: 503 },
    );
  }

  const sessionId = new URL(request.url).searchParams.get("session_id");
  if (!sessionId) {
    return NextResponse.json({ error: "Missing session_id." }, { status: 400 });
  }

  const session = await stripe.checkout.sessions.retrieve(sessionId);
  if (session.payment_status !== "paid" && session.status !== "complete") {
    return NextResponse.json(
      { error: "Checkout session is not complete." },
      { status: 400 },
    );
  }

  const email =
    session.metadata?.email ||
    session.customer_details?.email ||
    session.customer_email ||
    "";
  const subscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : session.subscription?.id;
  const customerId =
    typeof session.customer === "string"
      ? session.customer
      : session.customer?.id;

  if (!email || !subscriptionId) {
    return NextResponse.json(
      { error: "Session is missing email or subscription." },
      { status: 400 },
    );
  }

  const keys = await listApiKeys();
  const existing = keys.find(
    (k) =>
      k.stripeSubscriptionId === subscriptionId && k.status === "active",
  );

  if (existing) {
    return NextResponse.json({
      email: existing.email,
      keyPrefix: existing.keyPrefix,
      message:
        "Your API key was already issued. Check the email used at checkout, or contact support if you lost it. For security we only show the full key once at creation.",
      rawKey: null,
    });
  }

  const { record, rawKey } = await createApiKey({
    email,
    label: "Agent Access",
    stripeCustomerId: customerId,
    stripeSubscriptionId: subscriptionId,
  });

  return NextResponse.json({
    email: record.email,
    keyPrefix: record.keyPrefix,
    rawKey,
    message: "Copy this API key now. It will not be shown again.",
  });
}
