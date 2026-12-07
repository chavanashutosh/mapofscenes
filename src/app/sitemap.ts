import type { MetadataRoute } from "next";
import { countPublishedLocations, listPublishedIdsPage } from "@/lib/locations";
import { absoluteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

const CHUNK = 10_000;

/** Sitemap index entries — Next serves /sitemap/{id}.xml per chunk. */
export async function generateSitemaps() {
  // Build runs without Postgres; fall back to a single chunk and fill at runtime.
  try {
    const total = await countPublishedLocations();
    const pages = Math.max(1, Math.ceil(total / CHUNK));
    return Array.from({ length: pages }, (_, id) => ({ id }));
  } catch {
    return [{ id: 0 }];
  }
}

export default async function sitemap(props: {
  id: number | string | Promise<number | string>;
}): Promise<MetadataRoute.Sitemap> {
  const rawId = await props.id;
  const id = Number(rawId);
  const now = new Date();

  if (!Number.isFinite(id) || id < 0) {
    return [];
  }

  // First chunk also lists core site URLs.
  const entries: MetadataRoute.Sitemap = [];
  if (id === 0) {
    entries.push(
      {
        url: absoluteUrl("/"),
        lastModified: now,
        changeFrequency: "daily",
        priority: 1,
      },
      {
        url: absoluteUrl("/developers"),
        lastModified: now,
        changeFrequency: "monthly",
        priority: 0.6,
      },
      {
        url: absoluteUrl("/llms.txt"),
        lastModified: now,
        changeFrequency: "daily",
        priority: 0.7,
      },
    );
  }

  try {
    const { ids } = await listPublishedIdsPage(id, CHUNK);
    for (const locationId of ids) {
      entries.push({
        url: absoluteUrl(`/locations/${locationId}`),
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
  } catch {
    // No DATABASE_URL during docker build — site URLs above still ship.
  }

  return entries;
}
