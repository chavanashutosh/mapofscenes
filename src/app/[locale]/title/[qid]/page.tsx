import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import TitleView from "@/components/TitleView";
import { sizedImage } from "@/lib/media";
import {
  SITE_NAME,
  breadcrumbJsonLd,
  jsonLdString,
  localizedUrl,
  seoAlternates,
  socialMeta,
} from "@/lib/seo";
import { getTitle } from "@/lib/titles";
import type { FilmLocation } from "@/lib/types";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string; qid: string }>;
};

function titleLabel(title: { title: string; year?: number }) {
  return `${title.title}${title.year ? ` (${title.year})` : ""}`;
}

/** Up to `max` distinct place names, in listing order. */
function placeNames(locations: FilmLocation[], max: number): string[] {
  const seen = new Set<string>();
  for (const loc of locations) {
    const name = loc.name?.trim();
    if (name) seen.add(name);
    if (seen.size >= max) break;
  }
  return [...seen];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, qid } = await params;
  const data = /^Q\d+$/.test(qid) ? await getTitle(qid) : null;
  if (!data) {
    const t = await getTranslations({ locale, namespace: "Meta" });
    return { title: t("locationNotFound"), robots: { index: false } };
  }
  const t = await getTranslations({ locale, namespace: "Meta" });
  const { title, locations } = data;
  const label = titleLabel(title);
  const places = placeNames(locations, 4);
  const description = places.length
    ? t("titleDescription", {
        label,
        count: locations.length,
        places: places.join(", "),
      })
    : t("titleDescriptionNoPlaces", { label });
  const pageTitle = t("titleFilmingLocations", { label });
  const image = title.posterUrl
    ? sizedImage(title.posterUrl, 800)
    : locations.find((l) => l.imageUrl?.trim())?.imageUrl;
  const path = `/title/${qid}`;

  return {
    title: pageTitle,
    description,
    alternates: seoAlternates(locale, path),
    // Titles with no recorded location are thin pages: keep them out of the index.
    robots: locations.length ? undefined : { index: false, follow: true },
    ...socialMeta({
      locale,
      path,
      title: pageTitle,
      description,
      image,
      imageAlt: title.posterUrl ? `${title.title} poster` : title.title,
      type: "article",
    }),
  };
}

export default async function TitlePage({ params }: Props) {
  const { locale, qid } = await params;
  setRequestLocale(locale);
  const data = /^Q\d+$/.test(qid) ? await getTitle(qid) : null;
  if (!data) notFound();

  const { title, locations } = data;
  const t = await getTranslations({ locale, namespace: "Meta" });
  const url = localizedUrl(locale, `/title/${qid}`);
  const label = titleLabel(title);
  const work: Record<string, unknown> = {
    "@type": title.kind === "series" ? "TVSeries" : "Movie",
    "@id": `${url}#work`,
    name: title.title,
    url,
    sameAs: [`https://www.wikidata.org/wiki/${qid}`],
  };
  if (title.originalTitle && title.originalTitle !== title.title) {
    work.alternateName = title.originalTitle;
  }
  if (title.year) work.dateCreated = String(title.year);
  if (title.posterUrl) work.image = sizedImage(title.posterUrl, 800);
  if (title.country) {
    work.countryOfOrigin = { "@type": "Country", name: title.country };
  }
  // Real pins only (capped to keep the page small); every Place carries its coordinates.
  const places = locations.slice(0, 50).map((loc) => ({
    "@type": "Place",
    "@id": `${localizedUrl(locale, `/locations/${loc.id}`)}#place`,
    name: loc.name,
    url: localizedUrl(locale, `/locations/${loc.id}`),
    address: { "@type": "PostalAddress", addressCountry: loc.country },
    geo: {
      "@type": "GeoCoordinates",
      latitude: loc.lat,
      longitude: loc.lng,
    },
  }));
  if (places.length) work.locationCreated = places;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": url,
        url,
        name: t("titleFilmingLocations", { label }),
        inLanguage: locale,
        mainEntity: { "@id": `${url}#work` },
        breadcrumb: { "@id": `${url}#breadcrumb` },
        isPartOf: {
          "@type": "WebSite",
          name: SITE_NAME,
          url: localizedUrl(locale, "/"),
        },
      },
      work,
      breadcrumbJsonLd(`${url}#breadcrumb`, [
        { name: SITE_NAME, url: localizedUrl(locale, "/") },
        { name: label, url },
      ]),
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }}
      />
      <TitleView title={title} locations={locations} />
    </>
  );
}