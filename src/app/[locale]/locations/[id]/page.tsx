import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import LocationDetailView from "@/components/LocationDetailView";
import { citationBlock, locationJsonLd } from "@/lib/citation";
import { getPublishedLocationById } from "@/lib/locations";
import { jsonLdString, localizedUrl, seoAlternates, socialMeta } from "@/lib/seo";
import { getSiteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string; id: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: "Meta" });
  const location = await getPublishedLocationById(id);
  if (!location) {
    return { title: t("locationNotFound"), robots: { index: false } };
  }

  const cite = citationBlock(location);
  const title = t("locationTitle", { title: location.title, name: location.name });
  const description =
    location.summary?.trim().slice(0, 160) || cite.sentence;
  const path = `/locations/${location.id}`;

  return {
    metadataBase: new URL(getSiteUrl()),
    title,
    description,
    alternates: {
      ...seoAlternates(locale, path),
      types: {
        "text/markdown": `/locations/${location.id}.md`,
      },
    },
    ...socialMeta({
      locale,
      path,
      title,
      description,
      image: location.imageUrl,
      imageAlt: location.name,
      type: "article",
    }),
  };
}

export default async function LocationDetailPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const location = await getPublishedLocationById(id);
  if (!location) notFound();

  const jsonLd = locationJsonLd(location, {
    locale,
    pageUrl: localizedUrl(locale, `/locations/${location.id}`),
    homeUrl: localizedUrl(locale, "/"),
    titleUrl: location.titleQid
      ? localizedUrl(locale, `/title/${location.titleQid}`)
      : undefined,
  });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }}
      />
      <LocationDetailView location={location} />
    </>
  );
}