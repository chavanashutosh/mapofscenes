"use client";

import { useState } from "react";

type Props = {
  stripeReady: boolean;
};

export default function DevelopersCheckout({ stripeReady }: Props) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setError(data.error || "Could not start checkout.");
        return;
      }
      window.location.href = data.url;
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!stripeReady) {
    return (
      <p className="form-hint">
        Stripe is not configured yet. Set{" "}
        <code>STRIPE_SECRET_KEY</code>, <code>STRIPE_PRICE_ID</code>, and{" "}
        <code>STRIPE_WEBHOOK_SECRET</code> to enable checkout.
      </p>
    );
  }

  return (
    <form className="developers-form" onSubmit={onSubmit}>
      <label className="form-label" htmlFor="agent-email">
        Work email for the API key
      </label>
      <div className="developers-form-row">
        <input
          id="agent-email"
          type="email"
          required
          className="form-input"
          placeholder="agents@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={busy}
        />
        <button type="submit" className="solid-btn" disabled={busy}>
          {busy ? "Redirecting…" : "Get Agent API access"}
        </button>
      </div>
      {error && <p className="form-error">{error}</p>}
    </form>
  );
}
