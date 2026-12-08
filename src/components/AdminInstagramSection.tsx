"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
type Status = {
  configured: boolean;
  connected: boolean;
  userId?: string;
  username?: string;
  expiresAt?: string;
  expired?: boolean;
  appIdConfigured: boolean;
};

const SEED_IDS = [
  "hobbiton-matamata",
  "glenfinnan-viaduct",
  "skellig-michael",
  "dubrovnik-kings-landing",
  "plaza-espana-seville",
  "alnwick-castle",
];

export default function AdminInstagramSection() {
  const t = useTranslations("Admin");
  const [status, setStatus] = useState<Status | null>(null);
  const [locationId, setLocationId] = useState(SEED_IDS[0]);
  const [caption, setCaption] = useState("");
  const [placePageId, setPlacePageId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [userId, setUserId] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/instagram/status")
      .then((res) => (res.ok ? (res.json() as Promise<Status>) : null))
      .then((nextStatus) => {
        if (!cancelled && nextStatus) setStatus(nextStatus);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/admin/instagram/preview?locationId=${encodeURIComponent(locationId)}`,
        );
        if (!res.ok) return;
        const data = (await res.json()) as { caption?: string };
        if (!cancelled && data.caption) setCaption(data.caption);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [locationId]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="admin-section">
      <p className="audit-eyebrow">{t("instagram")}</p>
      <h2>{t("instagram")}</h2>
      <p className="admin-lede">{t("instagramLede")}</p>

      {status && (
        <p className="form-hint">
          {!status.appIdConfigured
            ? t("igNotConfigured")
            : status.connected
              ? status.expired
                ? t("igExpired")
                : t("igConnected", {
                    username: status.username || status.userId || "mapofscenes",
                  })
              : t("igDisconnected")}
          {status.expiresAt ? ` · expires ${new Date(status.expiresAt).toLocaleString()}` : ""}
        </p>
      )}

      <div className="admin-card-actions" style={{ marginBottom: "1rem" }}>
        {/* This route starts an external OAuth redirect, so client-side navigation is intentional. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/api/admin/instagram/connect" className="solid-btn">
          {t("igConnect")}
        </a>
        <button
          type="button"
          className="ghost-btn"
          disabled={busy || !status?.connected}
          onClick={() =>
            void run(async () => {
              const res = await fetch("/api/admin/instagram/refresh", {
                method: "POST",
              });
              const data = (await res.json()) as { error?: string; status?: Status };
              if (!res.ok) throw new Error(data.error || "Refresh failed");
              if (data.status) setStatus(data.status);
              setMessage("Token refreshed.");
            })
          }
        >
          {t("igRefresh")}
        </button>
      </div>

      <div className="form-grid" style={{ gap: "0.75rem", marginBottom: "1rem" }}>
        <label className="form-field">
          <span>{t("igLocationId")}</span>
          <input
            value={locationId}
            onChange={(e) => setLocationId(e.target.value.trim())}
            list="ig-seed-locations"
            placeholder="hobbiton-matamata"
          />
          <datalist id="ig-seed-locations">
            {SEED_IDS.map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>
        </label>
        <label className="form-field">
          <span>{t("igCaption")}</span>
          <textarea
            rows={6}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
          />
        </label>
        <label className="form-field">
          <span>{t("igPlacePageId")}</span>
          <input
            value={placePageId}
            onChange={(e) => setPlacePageId(e.target.value)}
            placeholder="Optional"
          />
        </label>
        <div className="admin-card-actions">
          <button
            type="button"
            className="solid-btn"
            disabled={busy || !status?.connected || status.expired}
            onClick={() =>
              void run(async () => {
                const res = await fetch("/api/admin/instagram/publish", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    locationId,
                    caption,
                    locationPageId: placePageId || undefined,
                  }),
                });
                const data = (await res.json()) as {
                  error?: string;
                  mediaId?: string;
                };
                if (!res.ok) throw new Error(data.error || "Publish failed");
                setMessage(`Published media ${data.mediaId}.`);
              })
            }
          >
            {t("igPublish")}
          </button>
          <button
            type="button"
            className="ghost-btn"
            disabled={busy || !status?.connected || status.expired}
            onClick={() =>
              void run(async () => {
                const res = await fetch("/api/admin/instagram/seed", {
                  method: "POST",
                });
                const data = (await res.json()) as {
                  error?: string;
                  results?: Array<{ id: string; ok: boolean; error?: string }>;
                };
                if (!res.ok) throw new Error(data.error || "Seed publish failed");
                const ok = data.results?.filter((r) => r.ok).length ?? 0;
                const fail = data.results?.filter((r) => !r.ok).length ?? 0;
                setMessage(`Seed pack: ${ok} published, ${fail} failed.`);
              })
            }
          >
            {t("igPublishSeed")}
          </button>
        </div>
      </div>

      <details className="admin-ig-manual">
        <summary>{t("igManualToken")}</summary>
        <label className="form-field">
          <span>{t("igAccessToken")}</span>
          <input
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            autoComplete="off"
          />
        </label>
        <label className="form-field">
          <span>{t("igUserId")}</span>
          <input value={userId} onChange={(e) => setUserId(e.target.value)} />
        </label>
        <button
          type="button"
          className="ghost-btn"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const res = await fetch("/api/admin/instagram/token", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ accessToken, userId }),
              });
              const data = (await res.json()) as {
                error?: string;
                status?: Status;
              };
              if (!res.ok) throw new Error(data.error || "Could not save token");
              if (data.status) setStatus(data.status);
              setAccessToken("");
              setMessage("Token saved.");
            })
          }
        >
          {t("igSaveToken")}
        </button>
      </details>

      {message ? <p className="form-status is-ok">{message}</p> : null}
    </section>
  );
}
