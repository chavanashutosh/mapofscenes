"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { useState } from "react";
import { IconArrowLeft, IconFilm, IconPin, IconPlus, IconTv } from "@/components/Icons";
import MapOfScenesLogo from "@/components/MapOfScenesLogo";
import { boundsOf } from "@/lib/catalog";
import { sizedImage } from "@/lib/media";
import type { TitleEntry } from "@/lib/titles";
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
      onError={() => setFailed(true)}
    />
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
          </div>
        </div>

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
      </main>
    </div>
  );
}
