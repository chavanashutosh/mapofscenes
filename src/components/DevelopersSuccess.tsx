"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

type Props = {
  sessionId: string;
};

type Payload = {
  email?: string;
  keyPrefix?: string;
  rawKey?: string | null;
  message?: string;
  error?: string;
};

export default function DevelopersSuccess({ sessionId }: Props) {
  const t = useTranslations("Developers");
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/stripe/session?session_id=${encodeURIComponent(sessionId)}`,
        );
        const json = (await res.json()) as Payload;
        if (!cancelled) setData(json);
      } catch {
        if (!cancelled) setData({ error: "Could not load session." });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  if (loading) {
    return <p className="form-hint">{t("issuingKey")}</p>;
  }

  if (data?.error) {
    return <p className="form-error">{data.error}</p>;
  }

  return (
    <div className="developers-success">
      <p className="detail-summary">{data?.message}</p>
      {data?.email && (
        <p className="form-hint">
          Account email: <strong>{data.email}</strong>
        </p>
      )}
      {data?.rawKey ? (
        <pre className="developers-key">{data.rawKey}</pre>
      ) : (
        data?.keyPrefix && (
          <p className="form-hint">
            Existing key prefix: <code>{data.keyPrefix}…</code>
          </p>
        )
      )}
      <pre className="developers-code">{`Authorization: Bearer ${data?.rawKey || "ra_…"}`}</pre>
    </div>
  );
}
