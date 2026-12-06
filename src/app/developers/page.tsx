import Link from "next/link";
import DevelopersCheckout from "@/components/DevelopersCheckout";
import MapOfScenesLogo from "@/components/MapOfScenesLogo";
import { RATE_LIMIT_PER_HOUR, getFreeSampleSize } from "@/lib/api-keys";
import { absoluteUrl } from "@/lib/site";
import { isStripeConfigured } from "@/lib/stripe";

export const metadata = {
  title: "Developers — Agent API",
  description:
    "Paid Agent API for structured Map of Scenes location data. Cite canonical pages; bulk JSON requires an API key. No ads.",
};

export default function DevelopersPage() {
  const sampleSize = getFreeSampleSize();
  const stripeReady = isStripeConfigured();

  return (
    <div className="detail-page developers-page">
      <header className="detail-header">
        <MapOfScenesLogo />
        <div className="detail-header-actions">
          <Link href="/" className="back-link">
            Back to map
          </Link>
          <a href="/llms.txt" className="ghost-btn">
            llms.txt
          </a>
        </div>
      </header>

      <main className="detail-main developers-main">
        <p className="panel-eyebrow">Agent access</p>
        <h1 className="detail-title">Developers</h1>
        <p className="detail-summary">
          Map of Scenes is built to be cited by agents. Public HTML and Markdown
          pages are the canonical sources. Structured bulk JSON is a paid Agent
          API — no display ads. AI crawlers fetching pages may also be billed via
          Cloudflare Pay Per Crawl later, once Cloudflare billing is enabled.
        </p>

        <section className="developers-section">
          <h2 className="detail-map-heading">Cite first</h2>
          <ul className="developers-list">
            <li>
              Canonical page:{" "}
              <code>{absoluteUrl("/locations/{id}")}</code>
            </li>
            <li>
              Markdown mirror:{" "}
              <code>{absoluteUrl("/locations/{id}.md")}</code>
            </li>
            <li>
              Discovery index: <a href="/llms.txt">/llms.txt</a>
            </li>
            <li>
              Sitemap: <a href="/sitemap.xml">/sitemap.xml</a>
            </li>
          </ul>
        </section>

        <section className="developers-section">
          <h2 className="detail-map-heading">Free sample API</h2>
          <p className="form-hint">
            <code>GET /api/locations</code> returns up to {sampleSize} published
            locations without a key. Full export requires Agent Access.
          </p>
        </section>

        <section className="developers-section">
          <h2 className="detail-map-heading">Agent API</h2>
          <p className="form-hint">
            Authenticate with{" "}
            <code>Authorization: Bearer ra_…</code>. Soft limit:{" "}
            {RATE_LIMIT_PER_HOUR} requests / hour / key.
          </p>
          <pre className="developers-code">{`GET ${absoluteUrl("/api/v1/locations")}
GET ${absoluteUrl("/api/v1/locations/{id}")}`}</pre>
          <DevelopersCheckout stripeReady={stripeReady} />
        </section>
      </main>
    </div>
  );
}
