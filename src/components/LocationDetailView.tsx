"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { IconArrowLeft, IconMap } from "@/components/Icons";
import MapOfScenesLogo from "@/components/MapOfScenesLogo";
import { getSourceUrls, getWikipediaUrls } from "@/lib/links";
import type { FilmLocation } from "@/lib/types";

const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => (
    <div className="map-canvas map-loading detail-map">Loading map…</div>
  ),
});

type CitationProps = {
  sentence: string;
  canonicalUrl: string;
  markdownUrl: string;
  llmsUrl: string;
};

type Props = {
  location: FilmLocation;
  citation: CitationProps;
};

function DetailImage({
  src,
  alt,
  className,
}: {
  src?: string;
  alt: string;
  className: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!src?.trim() || failed) {
    return <div className={`${className} panel-media-empty`} aria-hidden />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      className={className}
      onError={() => setFailed(true)}
    />
  );
}

export default function LocationDetailView({ location, citation }: Props) {
  const hasPoster = Boolean(location.posterUrl?.trim());

  return (
    <div className="detail-page">
      <header className="detail-header">
        <MapOfScenesLogo />
        <div className="detail-header-actions">
          <Link href="/" className="back-link">
            <IconArrowLeft size={16} /> Back to map
          </Link>
          <Link href="/contribute" className="solid-btn">
            Contribute
          </Link>
        </div>
      </header>

      <main className="detail-main">
        <p className="panel-eyebrow">
          {location.kind === "series" ? "Series" : "Film"}
          {location.year ? ` · ${location.year}` : ""}
        </p>
        <h1 className="detail-title">{location.title}</h1>
        <p className="panel-place">
          {location.name}
          <span className="panel-country"> · {location.country}</span>
        </p>

        <section className="citation-block" aria-label="How to cite">
          <h2 className="citation-heading">How to cite</h2>
          <p className="citation-sentence">{citation.sentence}</p>
          <p className="citation-meta">
            Canonical:{" "}
            <a href={citation.canonicalUrl}>{citation.canonicalUrl}</a>
          </p>
          <div className="citation-actions">
            <a href={citation.markdownUrl} className="ghost-btn">
              Markdown
            </a>
            <a href={citation.llmsUrl} className="ghost-btn">
              llms.txt
            </a>
            <Link href="/developers" className="ghost-btn">
              Agent API
            </Link>
          </div>
        </section>

        <div className={`detail-media ${hasPoster ? "is-split" : ""}`}>
          <figure className="detail-figure">
            <DetailImage
              src={location.imageUrl}
              alt={`${location.name} — filming location for ${location.title}`}
              className="detail-photo"
            />
            <figcaption className="panel-credit">
              <span className="panel-credit-label">Location photo</span>
              {location.imageCredit ? ` by ${location.imageCredit}` : ""}
              {location.imageLicence ? ` · ${location.imageLicence}` : ""}
            </figcaption>
          </figure>

          {hasPoster && (
            <figure className="detail-figure detail-figure-poster">
              <DetailImage
                src={location.posterUrl}
                alt={`${location.title} poster`}
                className="detail-poster"
              />
              <figcaption className="panel-credit panel-credit-poster">
                <span className="panel-credit-label">Poster</span>
                {location.posterCredit ? ` · ${location.posterCredit}` : ""}
                {location.posterLicence
                  ? ` — ${location.posterLicence}`
                  : " — Artwork may be © the studio; shown for identification only"}
              </figcaption>
            </figure>
          )}
        </div>

        <p className="detail-summary">{location.summary}</p>

        <div className="detail-links">
          <Link href={`/?loc=${encodeURIComponent(location.id)}`} className="ghost-btn">
            <IconMap size={15} /> Open in explorer
          </Link>
          {getWikipediaUrls(location).map((url, index) => (
            <a
              key={`wiki-${index}-${url}`}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="panel-link"
            >
              {index === 0 ? "Wikipedia" : `Wikipedia ${index + 1}`}
            </a>
          ))}
          {getSourceUrls(location).map((url, index) => (
            <a
              key={`source-${index}-${url}`}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="ghost-btn"
            >
              {index === 0 ? "Other source" : `Source ${index + 1}`}
            </a>
          ))}
        </div>

        <section className="detail-map-section" aria-label="Map">
          <h2 className="detail-map-heading">On the map</h2>
          <p className="form-hint">
            {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
          </p>
          <div className="detail-map-wrap">
            <MapView
              className="map-canvas detail-map"
              locations={[location]}
              selectedIds={[location.id]}
              onSelect={() => {}}
              flyToLocation={location}
            />
          </div>
        </section>
      </main>
    </div>
  );
}
