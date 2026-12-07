import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import LocationDetailView from "@/components/LocationDetailView";
import { citationBlock, locationJsonLd } from "@/lib/citation";
import { getPublishedLocationById } from "@/lib/locations";
import { absoluteUrl, getSiteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string; id: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const location = await getPublishedLocationById(id);
  if (!location) {
    const t = await getTranslations({ locale, namespace: "Meta" });
    return { title: t("locationNotFound") };
  }

  const cite = citationBlock(location);
  const title = `${location.title} filming location — ${location.name}`;
  const description =
    location.summary?.trim().slice(0, 160) || cite.sentence;

  return {
    metadataBase: new URL(getSiteUrl()),
    title,
    description,
    alternates: {
      canonical: `/locations/${location.id}`,
      types: {
        "text/markdown": `/locations/${location.id}.md`,
      },
    },
    openGraph: {
      title,
      description,
      url: cite.canonicalUrl,
      type: "article",
      siteName: "Map of Scenes",
      images: location.imageUrl
        ? [{ url: location.imageUrl, alt: location.name }]
        : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: location.imageUrl ? [location.imageUrl] : undefined,
    },
  };
}

export default async function LocationDetailPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const location = await getPublishedLocationById(id);
  if (!location) notFound();

  const cite = citationBlock(location);
  const jsonLd = locationJsonLd(location);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <LocationDetailView
        location={location}
        citation={{
          sentence: cite.sentence,
          canonicalUrl: cite.canonicalUrl,
          markdownUrl: cite.markdownUrl,
          llmsUrl: absoluteUrl("/llms.txt"),
        }}
      />
    </>
  );
}
