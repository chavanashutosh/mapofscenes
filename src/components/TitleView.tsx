"use client";

import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { useState } from "react";
import { IconArrowLeft, IconFilm, IconPin, IconPlus, IconTv } from "@/components/Icons";
import MapOfScenesLogo from "@/components/MapOfScenesLogo";
import { boundsOf } from "@/lib/catalog";
import { sizedImage } from "@/lib/media";
import type { TitleEntry, TitleFact } from "@/lib/titles";
import type { FilmLocation } from "@/lib/types";

const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => <div className="map-canvas map-loading detail-map">Loading map…</div>,
});

type Props = {
  title: TitleEntry;
  locations: FilmLocation[];
};

function Poster({ src, title }: { src?: string; title: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={sizedImage(src, 360)}
      alt={`${title} poster`}
      className="title-poster"
      decoding="async"
      fetchPriority="high"
      onError={() => setFailed(true)}
    />
  );
}

function FunFacts({ facts }: { facts: TitleFact[] }) {
  const t = useTranslations("Title");
  const locale = useLocale();
  const list = (names: string[]) => {
    try {
      return new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(names);
    } catch {
      return names.join(", ");
    }
  };
  // Plain comma list (no "and"), so "Filmed in A, B, C and 2 other countries" has a single "and".
  // Plain comma-separated list, never "and", so "Filmed in A, B, C and 2 other countries"
  // has a single "and" (the one in the filmedInMore template) in all 6 locales.
  const listPlain = (names: string[]) => names.join(", ");
  const money = (amount: number, currency: string) => {
    try {
      return new Intl.NumberFormat(locale, {
        style: "currency",
        currency,
        notation: amount >= 1e6 ? "compact" : "standard",
        maximumFractionDigits: amount >= 1e6 ? 1 : 0,
      }).format(amount);
    } catch {
      return `${amount.toLocaleString(locale)} ${currency}`;
    }
  };
  const render = (f: TitleFact): string | null => {
    switch (f.t) {
      case "locations":
        return f.country
          ? t("fact.locationsOneCountry", { count: f.count, country: f.country })
          : t("fact.locations", { count: f.count, countries: f.countries });
      case "shared":
        return f.others > 0
          ? t("fact.sharedMore", { place: f.place, example: f.example, others: f.others })
          : t("fact.shared", { place: f.place, example: f.example });
      case "studio":
        return t("fact.studio", { place: f.place });
      case "pins":
        return t("fact.pins", { count: f.count });
      case "filmedIn":
        return f.more
          ? t("fact.filmedInMore", { names: listPlain(f.names), more: f.more })
          : t("fact.filmedIn", { names: list(f.names) });
      case "standIn":
        return t("fact.standIn", { place: f.place, as: f.as });
      case "seriesSize":
        return t("fact.seriesSize", {
          seasons: f.seasons || 0,
          episodes: f.episodes || 0,
          both: f.seasons && f.episodes ? "yes" : "no",
        });
      case "run":
        return t("fact.run", { start: String(f.start), end: String(f.end) });
      case "runSince":
        return t("fact.runSince", { start: String(f.start) });
      case "creator":
      case "network":
      case "genre":
      case "production":
      case "screenwriter":
      case "cinematography":
      case "editing":
      case "setIn":
      case "director":
      case "cast":
      case "composer":
      case "basedOn":
      case "language":
      case "country":
        return f.names?.length ? t(`fact.${f.t}`, { names: list(f.names) }) : null;
      case "awards":
        if (f.count === 1) return t("fact.awardsOne", { top: f.top });
        return f.top
          ? t("fact.awards", { count: f.count, top: f.top })
          : t("fact.awardsCount", { count: f.count });
      case "nominations":
        return t("fact.nominations", { count: f.count });
      case "boxOffice":
      case "budget":
        return t(`fact.${f.t}`, { amount: money(f.amount, f.currency) });
      case "runtime":
        return t("fact.runtime", { minutes: f.minutes });
      case "yearPeers":
        return t("fact.yearPeers", { count: f.count, year: String(f.year) });
      default:
        return null;
    }
  };
  const lines = facts.map(render).filter((x): x is string => Boolean(x));
  if (!lines.length) return null;
  return (
    <section className="title-facts" aria-labelledby="title-facts-heading">
      <h2 id="title-facts-heading" className="detail-map-heading">
        {t("funFacts")}
      </h2>
      <ul className="title-facts-list">
        {lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    </section>
  );
}

export default function TitleView({ title, locations }: Props) {
  const t = useTranslations("Title");
  const router = useRouter();
  const tList = useTranslations("List");
  const tAuth = useTranslations("Auth");
  const addHref = {
    pathname: "/contribute",
    query: {
      title: title.title,
      kind: title.kind,
      ...(title.year ? { year: String(title.year) } : {}),
      qid: title.qid,
    },
  };
  const bounds = locations.length > 1 ? boundsOf(locations) : null;

  return (
    <div className="detail-page">
      <header className="detail-header">
        <MapOfScenesLogo />
        <div className="detail-header-actions">
          <Link href="/" className="back-link">
            <IconArrowLeft size={16} /> {tAuth("backToMap").replace("← ", "")}
          </Link>
          <Link href={addHref} className="solid-btn">
            <IconPlus size={15} /> {t("addLocation")}
          </Link>
        </div>
      </header>

      <main className="detail-main">
        <div className={`title-head ${title.posterUrl ? "has-poster" : ""}`}>
          <Poster src={title.posterUrl} title={title.title} />
          <div>
            <p className="panel-eyebrow">
              {title.kind === "series" ? tList("kindSeries") : tList("kindFilm")}
              {title.year ? ` · ${title.year}` : ""}
              {title.country ? ` · ${title.country}` : ""}
            </p>
            <h1 className="detail-title">{title.title}</h1>
            {title.originalTitle && title.originalTitle !== title.title && (
              <p className="title-original">{title.originalTitle}</p>
            )}
          </div>
        </div>

        {title.facts?.length ? <FunFacts facts={title.facts} /> : null}

        {locations.length === 0 ? (
          <section className="list-empty title-empty" aria-live="polite">
            <span className="list-empty-art" aria-hidden>
              {title.kind === "series" ? <IconTv size={22} /> : <IconFilm size={22} />}
            </span>
            <h2 className="list-empty-title">{t("noLocationTitle")}</h2>
            <p>{t("noLocationBody")}</p>
            <Link href={addHref} className="solid-btn">
              <IconPlus size={15} /> {t("addLocation")}
            </Link>
          </section>
        ) : (
          <>
            <section className="detail-map-section" aria-label={t("locationsHeading")}>
              <h2 className="detail-map-heading">
                {tList("locationsCount", { count: locations.length })}
              </h2>
              <div className="detail-map-wrap">
                <MapView
                  className="map-canvas detail-map"
                  locations={locations}
                  selectedIds={[]}
                  onSelect={(loc) => {
                    router.push(`/?loc=${encodeURIComponent(loc.id)}`);
                  }}
                  flyToLocation={locations.length === 1 ? locations[0] : null}
                  flyToBounds={bounds}
                />
              </div>
            </section>
            <ul className="title-locations">
              {locations.map((loc) => (
                <li key={loc.id}>
                  <Link href={`/?loc=${encodeURIComponent(loc.id)}`} className="title-location">
                    <IconPin size={15} />
                    <span>
                      <strong>{loc.name}</strong>
                      {loc.country ? <span className="panel-country"> · {loc.country}</span> : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        <footer className="title-source">
          <p className="form-hint">
            <a
              href={`https://www.wikidata.org/wiki/${title.qid}`}
              target="_blank"
              rel="noopener noreferrer"
              className="panel-link"
            >
              Wikidata {title.qid}
            </a>
          </p>
          {title.posterUrl && title.posterCredit ? (
            <p className="form-hint title-poster-credit">
              {t("posterCredit", { credit: title.posterCredit })}
            </p>
          ) : null}
          {title.facts?.length ? (
            <p className="form-hint">{t("factsSource")}</p>
          ) : null}
        </footer>
      </main>
    </div>
  );
}
