"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  IconArrowOut,
  IconCheck,
  IconChevron,
  IconClose,
  IconCopy,
  IconFilm,
  IconImageOff,
  IconPin,
  IconRoute,
  IconTv,
} from "@/components/Icons";
import type { FilmGroup, PlaceGroup } from "@/lib/catalog";
import LocationShareActions from "@/components/LocationShareActions";
import { getSourceUrls, getWikipediaUrls } from "@/lib/links";
import { sizedImage } from "@/lib/media";
import type { FilmLocation, LocationKind } from "@/lib/types";

type Props = {
  location: FilmLocation | null;
  filmGroup?: FilmGroup | null;
  placeGroup?: PlaceGroup | null;
  /** Other locations of the same title as `location`. */
  related?: FilmLocation[];
  onClose: () => void;
  onSelectLocation: (location: FilmLocation) => void;
};

function hueFor(text: string) {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) % 360;
  return h;
}

/** Hero photo with a graceful, title-tinted fallback when missing or broken. */
function Hero({
  src,
  alt,
  title,
  kind,
}: {
  src?: string;
  alt: string;
  title: string;
  kind?: LocationKind;
}) {
  const [state, setState] = useState<"loading" | "loaded" | "failed">(
    src?.trim() ? "loading" : "failed",
  );
  const hue = hueFor(title);
  return (
    <div
      className={`panel-hero is-${state} ${kind ? `kind-${kind}` : ""}`}
      style={{ ["--hero-hue" as string]: String(hue) }}
    >
      {state !== "failed" && src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={sizedImage(src, 960)}
          alt={alt}
          className="panel-hero-img"
          decoding="async"
          onLoad={() => setState("loaded")}
          onError={() => setState("failed")}
        />
      )}
      {state === "failed" && (
        <div className="panel-hero-fallback" aria-hidden>
          <span className="panel-hero-fallback-title">{title}</span>
          <span className="panel-hero-fallback-note">
            <IconImageOff size={14} /> No photo of this location yet
          </span>
        </div>
      )}
      <span className="panel-hero-shade" aria-hidden />
    </div>
  );
}

function Poster({ src, title }: { src?: string; title: string }) {
  const [failed, setFailed] = useState(false);
  if (!src?.trim() || failed) return null;
  return (
    <span className="panel-poster">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={sizedImage(src, 240)}
        alt={`${title} poster`}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
      />
    </span>
  );
}

function KindTag({ kind, year, extra }: { kind: LocationKind; year?: number; extra?: string }) {
  const t = useTranslations("List");
  return (
    <p className={`panel-eyebrow kind-${kind}`}>
      {kind === "series" ? <IconTv size={14} /> : <IconFilm size={14} />}
      <span>{kind === "series" ? t("kindSeries") : t("kindFilm")}</span>
      {year ? <span className="panel-eyebrow-dim">{year}</span> : null}
      {extra ? <span className="panel-eyebrow-dim">{extra}</span> : null}
    </p>
  );
}

function CopyCoords({ lat, lng }: { lat: number; lng: number }) {
  const [copied, setCopied] = useState(false);
  const text = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  return (
    <button
      type="button"
      className="coords"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        });
      }}
      aria-label={`Copy coordinates ${text}`}
    >
      <span className="coords-value">{text}</span>
      <span className="coords-icon">{copied ? <IconCheck size={14} /> : <IconCopy size={14} />}</span>
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </button>
  );
}

function RelatedList({
  items,
  render,
  onSelect,
  label,
}: {
  items: FilmLocation[];
  render: (loc: FilmLocation) => { title: string; meta: string; kind?: LocationKind };
  onSelect: (loc: FilmLocation) => void;
  label: string;
}) {
  if (items.length === 0) return null;
  return (
    <section className="panel-section" aria-label={label}>
      <h3 className="panel-section-title">{label}</h3>
      <ul className="panel-related">
        {items.map((loc) => {
          const r = render(loc);
          return (
            <li key={loc.id}>
              <button type="button" className="panel-related-btn" onClick={() => onSelect(loc)}>
                <span className={`kind-dot kind-${r.kind ?? loc.kind}`} aria-hidden />
                <span className="panel-related-copy">
                  <span className="panel-related-title">{r.title}</span>
                  <span className="panel-related-meta">{r.meta}</span>
                </span>
                <IconChevron size={15} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function LocationPanel({
  location,
  filmGroup = null,
  placeGroup = null,
  related = [],
  onClose,
  onSelectLocation,
}: Props) {
  const tLocation = useTranslations("Location");
  const tList = useTranslations("List");
  const panelRef = useRef<HTMLElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const open = Boolean(location || filmGroup || placeGroup);
  const identity = location?.id ?? filmGroup?.key ?? placeGroup?.key ?? "";

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    panelRef.current?.focus({ preventScroll: true });
    panelRef.current?.querySelector(".panel-scroll")?.scrollTo({ top: 0 });
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose, identity]);

  if (!open) return null;

  const shell = (content: ReactNode, label: string) => (
    <aside
      ref={panelRef}
      key={identity}
      className={`location-panel ${expanded ? "is-expanded" : ""}`}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
    >
      <button
        type="button"
        className="sheet-handle"
        aria-label={expanded ? "Collapse details" : "Expand details"}
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        <span aria-hidden />
      </button>
      <button type="button" className="panel-close" onClick={onClose} aria-label={tLocation("closeDetails")}>
        <IconClose size={18} />
      </button>
      <div className="panel-scroll">{content}</div>
    </aside>
  );

  if (location) {
    const wiki = getWikipediaUrls(location);
    const sources = getSourceUrls(location).filter((u) => !wiki.includes(u));
    const photoCredit = [location.imageCredit, location.imageLicence].filter(Boolean).join(" · ");
    const hasPoster = Boolean(location.posterUrl?.trim());
    return shell(
      <>
        <Hero
          key={location.imageUrl}
          src={location.imageUrl}
          alt={`${location.name} — filming location for ${location.title}`}
          title={location.title}
          kind={location.kind}
        />
        <div className={`panel-body ${hasPoster ? "has-poster" : ""}`}>
          <div className="panel-heading">
            <Poster key={location.posterUrl} src={location.posterUrl} title={location.title} />
            <div className="panel-heading-copy">
              <KindTag kind={location.kind} year={location.year} />
              <h2 className="panel-title">{location.title}</h2>
            </div>
          </div>

          <p className="panel-place">
            <IconPin size={16} />
            <span>
              <strong>{location.name}</strong>
              {location.country ? <span className="panel-country">{location.country}</span> : null}
            </span>
          </p>

          {location.summary && <p className="panel-summary">{location.summary}</p>}

          <div className="panel-actions">
            <Link href={`/locations/${location.id}`} className="solid-btn">
              View details
            </Link>
            {wiki.map((url, index) => (
              <a key={`wiki-${url}`} href={url} target="_blank" rel="noopener noreferrer" className="ghost-btn">
                {index === 0 ? "Wikipedia" : `Wikipedia ${index + 1}`} <IconArrowOut size={14} />
              </a>
            ))}
            {sources.map((url, index) => (
              <a key={`src-${url}`} href={url} target="_blank" rel="noopener noreferrer" className="ghost-btn">
                {index === 0 ? "Source" : `Source ${index + 1}`} <IconArrowOut size={14} />
              </a>
            ))}
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${location.lat},${location.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="ghost-btn"
            >
              <IconRoute size={15} /> Directions
            </a>
          </div>

          <LocationShareActions location={location} compact />

          <CopyCoords lat={location.lat} lng={location.lng} />

          <RelatedList
            label={`More from ${location.title}`}
            items={related.filter((l) => l.id !== location.id)}
            render={(l) => ({ title: l.name, meta: l.country })}
            onSelect={onSelectLocation}
          />

          <footer className="panel-credits">
            <p>
              <span className="panel-credit-label">{tLocation("photo")}</span>
              {photoCredit || "Credit unavailable"}
            </p>
            {hasPoster && (
              <p>
                <span className="panel-credit-label">{tLocation("poster")}</span>
                {[location.posterCredit, location.posterLicence].filter(Boolean).join(" · ") ||
                  "Artwork may be © the studio; shown for identification only"}
              </p>
            )}
          </footer>
        </div>
      </>,
      `${location.name} details`,
    );
  }

  if (filmGroup) {
    const thumb = filmGroup.imageUrl || filmGroup.posterUrl;
    const countries = [...new Set(filmGroup.locations.map((l) => l.country).filter(Boolean))];
    return shell(
      <>
        <Hero key={thumb} src={thumb} alt={filmGroup.title} title={filmGroup.title} kind={filmGroup.kind} />
        <div className={`panel-body ${filmGroup.posterUrl ? "has-poster" : ""}`}>
          <div className="panel-heading">
            <Poster key={filmGroup.posterUrl} src={filmGroup.posterUrl} title={filmGroup.title} />
            <div className="panel-heading-copy">
              <KindTag kind={filmGroup.kind} year={filmGroup.year} />
              <h2 className="panel-title">{filmGroup.title}</h2>
            </div>
          </div>
          <p className="panel-summary">
            {tList("locationsCount", { count: filmGroup.locations.length })}
            {countries.length ? ` across ${countries.slice(0, 3).join(", ")}${countries.length > 3 ? ` and ${countries.length - 3} more` : ""}` : ""}.
            {" "}Pick one to see the spot.
          </p>
          <RelatedList
            label="Filming locations"
            items={filmGroup.locations}
            render={(l) => ({ title: l.name, meta: l.country })}
            onSelect={onSelectLocation}
          />
        </div>
      </>,
      `${filmGroup.title} locations`,
    );
  }

  if (placeGroup) {
    const thumb = placeGroup.imageUrl || placeGroup.posterUrl;
    return shell(
      <>
        <Hero key={thumb} src={thumb} alt={placeGroup.name} title={placeGroup.name} />
        <div className="panel-body">
          <p className="panel-eyebrow">
            <IconPin size={14} />
            <span>{tLocation("place")}</span>
            <span className="panel-eyebrow-dim">
              {tList("titlesCount", { count: placeGroup.locations.length })}
            </span>
          </p>
          <h2 className="panel-title">{placeGroup.name}</h2>
          {placeGroup.country && (
            <p className="panel-place">
              <IconPin size={16} />
              <span>
                <strong>{placeGroup.country}</strong>
              </span>
            </p>
          )}
          <RelatedList
            label="Shot here"
            items={placeGroup.locations}
            render={(l) => ({
              title: l.title,
              meta: `${l.kind === "series" ? tList("kindSeries") : tList("kindFilm")}${l.year ? ` · ${l.year}` : ""}`,
            })}
            onSelect={onSelectLocation}
          />
        </div>
      </>,
      `${placeGroup.name} films`,
    );
  }

  return null;
}
