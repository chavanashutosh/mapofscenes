import { setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import MapOfScenesLogo from "@/components/MapOfScenesLogo";
import { getCurrentUser, requireAdmin } from "@/lib/auth";
import { findDuplicateClusters } from "@/lib/duplicates";
import { getPublishedLocations } from "@/lib/locations";
import {
  hasCompleteMedia,
  hasLocationPhoto,
  hasPoster,
} from "@/lib/media";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
};

export default async function AuditPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await getCurrentUser();
  if (!user) redirect({ href: "/login?next=/audit", locale });
  const admin = await requireAdmin();
  if (!admin) redirect({ href: "/", locale });

  const locations = await getPublishedLocations();
  const missingPhoto = locations.filter((loc) => !hasLocationPhoto(loc));
  const missingPoster = locations.filter((loc) => !hasPoster(loc));
  const complete = locations.filter((loc) => hasCompleteMedia(loc));
  const clusters = findDuplicateClusters(locations);

  return (
    <div className="audit-page">
      <header className="audit-header">
        <MapOfScenesLogo />
        <div className="audit-header-actions">
          <Link href="/" className="back-link">
            ← Map
          </Link>
          <Link href="/admin" className="ghost-btn">
            Admin
          </Link>
          <Link href="/contribute" className="solid-btn">
            Contribute
          </Link>
        </div>
      </header>

      <main className="audit-main">
        <h1 className="audit-title">Data audit</h1>
        <p className="audit-lede">
          Incomplete media and near-duplicate clusters (same title within ~100&nbsp;m).
        </p>

        <section className="audit-stats" aria-label="Summary">
          <div className="audit-stat">
            <span className="audit-stat-value">{locations.length}</span>
            <span className="audit-stat-label">Published</span>
          </div>
          <div className={`audit-stat ${missingPhoto.length ? "has-issue" : ""}`}>
            <span className="audit-stat-value">{missingPhoto.length}</span>
            <span className="audit-stat-label">
              Missing photo
              {missingPhoto.length > 0 && (
                <span className="media-badge media-badge-no-photo">Photo</span>
              )}
            </span>
          </div>
          <div className={`audit-stat ${missingPoster.length ? "has-issue" : ""}`}>
            <span className="audit-stat-value">{missingPoster.length}</span>
            <span className="audit-stat-label">
              Missing poster
              {missingPoster.length > 0 && (
                <span className="media-badge media-badge-no-poster">Poster</span>
              )}
            </span>
          </div>
          <div className="audit-stat">
            <span className="audit-stat-value">{complete.length}</span>
            <span className="audit-stat-label">Complete media</span>
          </div>
          <div className="audit-stat audit-stat-wide">
            <span className="audit-stat-value">{clusters.length}</span>
            <span className="audit-stat-label">Duplicate clusters</span>
          </div>
        </section>

        <section className="audit-section">
          <p className="audit-eyebrow">Media gaps</p>
          <h2>Missing location photos ({missingPhoto.length})</h2>
          {missingPhoto.length === 0 ? (
            <p className="audit-empty">All published locations have a photo URL.</p>
          ) : (
            <ul className="audit-card-list">
              {missingPhoto.slice(0, 100).map((loc) => (
                <li key={loc.id}>
                  <div className="audit-card-row">
                    <div>
                      <strong>{loc.title}</strong>
                      <span className="audit-card-meta">
                        {loc.name} · {loc.country}
                      </span>
                      <span className="audit-id">{loc.id}</span>
                    </div>
                    <Link href="/" className="ghost-btn audit-open-map">
                      Open map
                    </Link>
                  </div>
                </li>
              ))}
              {missingPhoto.length > 100 && (
                <li className="audit-more">…and {missingPhoto.length - 100} more</li>
              )}
            </ul>
          )}
        </section>

        <section className="audit-section">
          <p className="audit-eyebrow">Artwork</p>
          <h2>Missing posters ({missingPoster.length})</h2>
          {missingPoster.length === 0 ? (
            <p className="audit-empty">All published locations have a poster URL.</p>
          ) : (
            <ul className="audit-card-list">
              {missingPoster.slice(0, 100).map((loc) => (
                <li key={loc.id}>
                  <div className="audit-card-row">
                    <div>
                      <strong>{loc.title}</strong>
                      <span className="audit-card-meta">
                        {loc.name} · {loc.country}
                      </span>
                      <span className="audit-id">{loc.id}</span>
                    </div>
                    <Link href="/" className="ghost-btn audit-open-map">
                      Open map
                    </Link>
                  </div>
                </li>
              ))}
              {missingPoster.length > 100 && (
                <li className="audit-more">…and {missingPoster.length - 100} more</li>
              )}
            </ul>
          )}
        </section>

        <section className="audit-section">
          <p className="audit-eyebrow">Duplicates</p>
          <h2>Near-duplicate clusters ({clusters.length})</h2>
          {clusters.length === 0 ? (
            <p className="audit-empty">No near-duplicate title clusters found.</p>
          ) : (
            <ul className="audit-clusters">
              {clusters.slice(0, 50).map((cluster) => (
                <li key={`${cluster.titleKey}-${cluster.locations[0].id}`}>
                  <h3>
                    {cluster.title}{" "}
                    <span className="audit-count">{cluster.locations.length}</span>
                  </h3>
                  <ul>
                    {cluster.locations.map((loc) => (
                      <li key={loc.id}>
                        {loc.name} · {loc.country} · {loc.lat.toFixed(4)},{" "}
                        {loc.lng.toFixed(4)}
                        <span className="audit-id">{loc.id}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
