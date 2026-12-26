import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import DevelopersCheckout from "@/components/DevelopersCheckout";
import MapOfScenesLogo from "@/components/MapOfScenesLogo";
import { RATE_LIMIT_PER_HOUR, getFreeSampleSize } from "@/lib/api-keys";
import { absoluteUrl } from "@/lib/site";
import { seoAlternates, socialMeta } from "@/lib/seo";
import { isStripeConfigured } from "@/lib/stripe";

type Props = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Meta" });
  return {
    title: t("developersTitle"),
    description: t("developersDescription"),
    alternates: seoAlternates(locale, "/developers"),
    ...socialMeta({
      locale,
      path: "/developers",
      title: t("developersTitle"),
      description: t("developersDescription"),
    }),
  };
}

export default async function DevelopersPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations({ locale, namespace: "Developers" });
  const sampleSize = getFreeSampleSize();
  const stripeReady = isStripeConfigured();

  return (
    <div className="detail-page developers-page">
      <header className="detail-header">
        <MapOfScenesLogo />
        <div className="detail-header-actions">
          <Link href="/" className="back-link">
            {t("backToMap")}
          </Link>
          <a href="/llms.txt" className="ghost-btn">
            llms.txt
          </a>
        </div>
      </header>

      <main className="detail-main developers-main">
        <p className="panel-eyebrow">{t("eyebrow")}</p>
        <h1 className="detail-title">{t("title")}</h1>
        <p className="detail-summary">{t("summary")}</p>

        <section className="developers-section">
          <h2 className="detail-map-heading">{t("citeFirst")}</h2>
          <ul className="developers-list">
            <li>
              {t("canonicalPage")}{" "}
              <code>{absoluteUrl("/locations/{id}")}</code>
            </li>
            <li>
              {t("markdownMirror")}{" "}
              <code>{absoluteUrl("/locations/{id}.md")}</code>
            </li>
            <li>
              {t("discoveryIndex")} <a href="/llms.txt">/llms.txt</a>
            </li>
            <li>
              {t("sitemap")} <a href="/sitemap.xml">/sitemap.xml</a>
            </li>
          </ul>
        </section>

        <section className="developers-section">
          <h2 className="detail-map-heading">{t("freeSample")}</h2>
          <p className="form-hint">
            {t("freeSampleBody", { sampleSize })}
          </p>
        </section>

        <section className="developers-section">
          <h2 className="detail-map-heading">{t("agentApi")}</h2>
          <p className="form-hint">
            {t("agentApiBody", { limit: RATE_LIMIT_PER_HOUR })}
          </p>
          <pre className="developers-code">{`GET ${absoluteUrl("/api/v1/locations")}?limit=200&cursor=
GET ${absoluteUrl("/api/v1/locations/{id}")}`}</pre>
          <DevelopersCheckout stripeReady={stripeReady} />
        </section>
      </main>
    </div>
  );
}
