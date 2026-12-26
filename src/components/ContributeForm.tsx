"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useState, type FormEvent } from "react";
import { IconArrowLeft, IconFilm, IconImageOff, IconPin, IconPlus, IconTv } from "@/components/Icons";
import AuthNav from "@/components/AuthNav";
import MapOfScenesLogo from "@/components/MapOfScenesLogo";
import type { LocationKind, PublicUser } from "@/lib/types";

const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => (
    <div className="map-canvas map-loading contribute-map" role="status">
      <span className="map-status-reel" aria-hidden />
      <span>Developing the map…</span>
    </div>
  ),
});

type FormState = {
  name: string;
  title: string;
  kind: LocationKind;
  year: string;
  country: string;
  summary: string;
  imageUrl: string;
  imageCredit: string;
  posterUrl: string;
  wikipediaUrls: string[];
  sourceUrls: string[];
  lat: string;
  lng: string;
};

const initial: FormState = {
  name: "",
  title: "",
  kind: "movie",
  year: "",
  country: "",
  summary: "",
  imageUrl: "",
  imageCredit: "",
  posterUrl: "",
  wikipediaUrls: [""],
  sourceUrls: [""],
  lat: "",
  lng: "",
};

type Props = {
  user: PublicUser;
  /** Title picked from the catalogue ("Add a location" on a title page). */
  prefill?: { title: string; kind: LocationKind; year: string; titleQid: string };
};

export default function ContributeForm({ user, prefill }: Props) {
  const t = useTranslations("Contribute");
  const [form, setForm] = useState<FormState>(() =>
    prefill
      ? { ...initial, title: prefill.title, kind: prefill.kind, year: prefill.year }
      : initial,
  );
  const [status, setStatus] = useState<"idle" | "saving" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  const pick =
    form.lat && form.lng && Number.isFinite(Number(form.lat)) && Number.isFinite(Number(form.lng))
      ? { lat: Number(form.lat), lng: Number(form.lng) }
      : null;

  const update = (field: keyof FormState, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const updateLink = (
    field: "wikipediaUrls" | "sourceUrls",
    index: number,
    value: string,
  ) => {
    setForm((prev) => {
      const next = [...prev[field]];
      next[index] = value;
      return { ...prev, [field]: next };
    });
  };

  const addLink = (field: "wikipediaUrls" | "sourceUrls") => {
    setForm((prev) => ({ ...prev, [field]: [...prev[field], ""] }));
  };

  const removeLink = (field: "wikipediaUrls" | "sourceUrls", index: number) => {
    setForm((prev) => {
      const next = prev[field].filter((_, i) => i !== index);
      return { ...prev, [field]: next.length ? next : [""] };
    });
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setStatus("saving");
    setMessage("");

    if (!form.imageUrl.trim()) {
      setStatus("error");
      setMessage("A location photo URL is required.");
      return;
    }

    const wikipediaUrls = form.wikipediaUrls.map((u) => u.trim()).filter(Boolean);
    const sourceUrls = form.sourceUrls.map((u) => u.trim()).filter(Boolean);

    try {
      const res = await fetch("/api/contribute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          title: form.title,
          kind: form.kind,
          titleQid:
            prefill?.titleQid && form.title.trim() === prefill.title.trim()
              ? prefill.titleQid
              : undefined,
          year: form.year ? Number(form.year) : undefined,
          country: form.country,
          summary: form.summary,
          imageUrl: form.imageUrl,
          imageCredit: form.imageCredit || undefined,
          posterUrl: form.posterUrl || undefined,
          wikipediaUrls: wikipediaUrls.length ? wikipediaUrls : undefined,
          sourceUrls: sourceUrls.length ? sourceUrls : undefined,
          lat: Number(form.lat),
          lng: Number(form.lng),
        }),
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setStatus("error");
        setMessage(data.error || t("error"));
        return;
      }

      setStatus("done");
      setMessage(t("success"));
      setForm(initial);
    } catch {
      setStatus("error");
      setMessage(t("error"));
    }
  };

  const linkSection = (
    field: "wikipediaUrls" | "sourceUrls",
    label: string,
    placeholder: string,
    addLabel: string,
    hint?: string,
  ) => (
    <div className="link-field-list">
      <p className="link-field-label">{label}</p>
      {form[field].map((url, index) => (
        <div key={`${field}-${index}`} className="link-field-row">
          <input
            id={`${field}-${index}`}
            name={`${field}-${index}`}
            type="url"
            aria-label={`${label} ${index + 1}`}
            placeholder={placeholder}
            value={url}
            onChange={(e) => updateLink(field, index, e.target.value)}
          />
          {form[field].length > 1 && (
            <button
              type="button"
              className="ghost-btn link-remove-btn"
              onClick={() => removeLink(field, index)}
            >
              Remove
            </button>
          )}
        </div>
      ))}
      <button type="button" className="ghost-btn link-add-btn" onClick={() => addLink(field)}>
        <IconPlus size={14} /> {addLabel}
      </button>
      {hint && <p className="form-hint">{hint}</p>}
    </div>
  );

  return (
    <div className="contribute-page">
      <header className="contribute-header page-header">
        <MapOfScenesLogo className="contribute-logo" />
        <div className="contribute-header-actions">
          <Link href="/" className="back-link">
            <IconArrowLeft size={16} /> Back to map
          </Link>
          <AuthNav user={user} />
        </div>
      </header>

      <div className="contribute-intro">
        <p className="eyebrow">{t("eyebrow")}</p>
        <h1 className="contribute-title">
          {t.rich("title", { em: (chunks) => <em>{chunks}</em> })}
        </h1>
        <p className="contribute-lede">
          Drop a pin, add a location photo URL (required), and tell us what was filmed
          there. Submissions stay pending until reviewed. Near-duplicates of the same
          title within ~100&nbsp;m are blocked.
        </p>
      </div>

      <div className="contribute-grid">
        {prefill?.title && (
          <p className="contribute-prefill" role="note">
            {t("prefillNote", { title: prefill.title })}
          </p>
        )}
        <form className="contribute-form" onSubmit={onSubmit}>
          <fieldset className="form-section">
            <legend>
              <span className="form-step">01</span> The production
            </legend>
            <label>
              {t("filmTitle")}
              <input
                id="contribute-title"
                name="title"
                required
                placeholder={t("titlePlaceholder")}
                value={form.title}
                onChange={(e) => update("title", e.target.value)}
              />
            </label>

            <div className="form-row">
              <div className="kind-picker" role="radiogroup" aria-label={t("type")}>
                <span className="field-label">{t("type")}</span>
                <div className="segmented">
                  {(
                    [
                      ["movie", t("film"), <IconFilm key="m" size={15} />],
                      ["series", t("series"), <IconTv key="s" size={15} />],
                    ] as const
                  ).map(([value, label, icon]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={form.kind === value}
                      className={`segment kind-${value} ${form.kind === value ? "is-active" : ""}`}
                      onClick={() => update("kind", value)}
                    >
                      <span className="segment-icon">{icon}</span>
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>
              <label>
                {t("year")}
                <input
                  id="contribute-year"
                  name="year"
                  type="number"
                  min={1888}
                  max={2100}
                  placeholder={t("yearPlaceholder")}
                  value={form.year}
                  onChange={(e) => update("year", e.target.value)}
                />
              </label>
            </div>

            <label>
              {t("summary")}
              <textarea
                id="contribute-summary"
                name="summary"
                required
                maxLength={600}
                rows={4}
                placeholder={t("summaryPlaceholder")}
                value={form.summary}
                onChange={(e) => update("summary", e.target.value)}
              />
              <span className="char-count">{form.summary.length}/600</span>
            </label>
          </fieldset>

          <fieldset className="form-section">
            <legend>
              <span className="form-step">02</span> The place
            </legend>
            <div className="form-row">
              <label>
                {t("placeName")}
                <input
                  id="contribute-place"
                  name="name"
                  required
                  placeholder={t("placePlaceholder")}
                  value={form.name}
                  onChange={(e) => update("name", e.target.value)}
                />
              </label>
              <label>
                {t("country")}
                <input
                  id="contribute-country"
                  name="country"
                  required
                  placeholder={t("countryPlaceholder")}
                  value={form.country}
                  onChange={(e) => update("country", e.target.value)}
                />
              </label>
            </div>

            <div className={`form-row coords-row ${pick ? "is-pinned" : ""}`}>
              <label>
                {t("latitude")}
                <input
                  id="contribute-lat"
                  name="lat"
                  required
                  inputMode="decimal"
                  placeholder={t("latPlaceholder")}
                  value={form.lat}
                  onChange={(e) => update("lat", e.target.value)}
                />
              </label>
              <label>
                {t("longitude")}
                <input
                  id="contribute-lng"
                  name="lng"
                  required
                  inputMode="decimal"
                  placeholder={t("lngPlaceholder")}
                  value={form.lng}
                  onChange={(e) => update("lng", e.target.value)}
                />
              </label>
            </div>
            <p className={`form-hint pin-hint ${pick ? "is-pinned" : ""}`}>
              <IconPin size={14} />
              {pick
                ? "Pin set — adjust on the map or edit the coordinates."
                : "Click the map to set coordinates."}
            </p>
          </fieldset>

          <fieldset className="form-section">
            <legend>
              <span className="form-step">03</span> Media
            </legend>
            <div className="photo-field">
              <label>
                {t("imageUrl")}
                <input
                  id="contribute-image"
                  name="imageUrl"
                  required
                  type="url"
                  placeholder={t("imagePlaceholder")}
                  value={form.imageUrl}
                  onChange={(e) => update("imageUrl", e.target.value)}
                />
              </label>
              <span className="photo-preview" aria-hidden>
                {form.imageUrl.trim().startsWith("http") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={form.imageUrl} src={form.imageUrl} alt="" />
                ) : (
                  <IconImageOff size={18} />
                )}
              </span>
            </div>
            <p className="form-hint">Required. A photo of the real-world place.</p>

            <label>
              {t("imageCredit")}
              <input
                id="contribute-image-credit"
                name="imageCredit"
                placeholder={t("imageCreditPlaceholder")}
                value={form.imageCredit}
                onChange={(e) => update("imageCredit", e.target.value)}
              />
            </label>

            <label>
              Film poster / artwork URL (optional)
              <input
                id="contribute-poster"
                name="posterUrl"
                type="url"
                placeholder="https://…"
                value={form.posterUrl}
                onChange={(e) => update("posterUrl", e.target.value)}
              />
            </label>
            <p className="form-hint">
              Posters may be copyrighted studio artwork. Only submit a link you have
              rights to share; we display them for identification with a copyright note.
            </p>
          </fieldset>

          <fieldset className="form-section">
            <legend>
              <span className="form-step">04</span> Sources
            </legend>
            {linkSection(
              "wikipediaUrls",
              "Wikipedia links (optional)",
              "https://en.wikipedia.org/wiki/…",
              "Add Wikipedia link",
              "Each link must be a wikipedia.org article.",
            )}
            {linkSection("sourceUrls", "Other source links (optional)", "https://…", "Add source link")}
          </fieldset>

          <div className="form-submit-row">
            <button
              type="submit"
              className="solid-btn contribute-submit"
              disabled={status === "saving"}
            >
              {status === "saving" ? t("submitting") : t("submit")}
            </button>
            <p className="form-hint">Reviewed by an admin before it appears on the map.</p>
          </div>

          {message && (
            <p
              className={`form-status ${status === "error" ? "is-error" : "is-ok"}`}
              role={status === "error" ? "alert" : "status"}
            >
              {message}
            </p>
          )}
        </form>

        <div className={`contribute-map-wrap ${pick ? "is-pinned" : ""}`}>
          <MapView
            className="map-canvas contribute-map"
            locations={[]}
            selectedId={null}
            onSelect={() => {}}
            interactivePick
            pickMarker={pick}
            flyToLocation={null}
            onMapClick={({ lat, lng }) => {
              setForm((prev) => ({
                ...prev,
                lat: lat.toFixed(5),
                lng: lng.toFixed(5),
              }));
            }}
          />
          <p className="contribute-map-caption">
            <IconPin size={14} />
            {pick ? `${pick.lat.toFixed(4)}, ${pick.lng.toFixed(4)}` : "Click anywhere to drop a pin"}
          </p>
        </div>
      </div>
    </div>
  );
}
