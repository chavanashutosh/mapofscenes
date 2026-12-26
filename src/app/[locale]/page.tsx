import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import FilmMapApp from "@/components/FilmMapApp";
import { getCurrentUser } from "@/lib/auth";
import { getPublishedLocationById } from "@/lib/locations";
import { SITE_NAME, jsonLdString, localizedUrl, seoAlternates, socialMeta } from "@/lib/seo";
import { getSeoSummary, getTopTitles } from "@/lib/seo-data";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ loc?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Meta" });
  return {
    alternates: {
      ...seoAlternates(locale, "/"),
      types: { "text/plain": "/llms.txt" },
    },
    ...socialMeta({
      locale,
      path: "/",
      title: t("titleDefault"),
      description: t("description"),
    }),
  };
}

export default async function HomePage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [user, sp] = await Promise.all([getCurrentUser(), searchParams]);
  const loc = typeof sp.loc === "string" ? sp.loc : null;
  // Pins load in the browser from /api/map/points; only a shared ?loc= is
  // rendered up front so share links open straight to their spot.
  const initialLocation = loc ? await getPublishedLocationById(loc) : null;

  // Crawler-visible copy: the map itself is client-only, so give bots (and screen
  // readers) an h1, real totals and links to popular title pages in the first HTML.
  const t = await getTranslations({ locale, namespace: "Seo" });
  const [summary, top] = await Promise.all([
    getSeoSummary().catch(() => null),
    getTopTitles(24).catch(() => []),
  ]);
  const fmt = new Intl.NumberFormat(locale);
  const homeUrl = localizedUrl(locale, "/");
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${homeUrl}#website`,
        url: homeUrl,
        name: SITE_NAME,
        inLanguage: locale,
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }}
      />
      <section className="sr-only">
        <h1>{t("homeH1")}</h1>
        {summary && summary.locations > 0 ? (
          <p>
            {t("homeIntro", {
              locations: fmt.format(summary.locations),
              titles: fmt.format(summary.titles),
              countries: fmt.format(summary.countries),
            })}
          </p>
        ) : null}
        {top.length ? (
          <nav aria-label={t("popularTitles")}>
            <h2>{t("popularTitles")}</h2>
            <ul>
              {top.map((title) => (
                <li key={title.qid}>
                  {/* Plain anchors: crawlable, but kept out of the keyboard tab order. */}
                  <a
                    href={localizedUrl(locale, `/title/${title.qid}`)}
                    tabIndex={-1}
                  >
                    {title.title}
                    {title.year ? ` (${title.year})` : ""}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </section>
      <FilmMapApp user={user} initialLocation={initialLocation} />
    </>
  );
}