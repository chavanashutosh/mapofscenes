import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import {
  SITEMAP_CHUNK,
  getSitemapLayout,
  listLocationSitemapPage,
  listTitleSitemapPage,
} from "@/lib/seo-data";
import { absoluteUrl } from "@/lib/site";
import { localizedPath } from "@/lib/seo";

export const dynamic = "force-dynamic";

/** hreflang alternates (all locales + x-default) for one path. */
function languagesFor(path: string): Record<string, string> {
  return {
    ...Object.fromEntries(
      routing.locales.map((l) => [l, absoluteUrl(localizedPath(l, path))]),
    ),
    "x-default": absoluteUrl(localizedPath(routing.defaultLocale, path)),
  };
}

function entry(
  path: string,
  extra: Partial<MetadataRoute.Sitemap[number]> = {},
): MetadataRoute.Sitemap[number] {
  return {
    url: absoluteUrl(path),
    alternates: { languages: languagesFor(path) },
    ...extra,
  };
}

/**
 * Sitemap files served at /sitemap/{id}.xml (index at /sitemap.xml).
 * ids 0..L-1 = location pages, then title pages (titles with at least one pin).
 */
export async function generateSitemaps() {
  // Build runs without Postgres; fall back to a single chunk and fill at runtime.
  try {
    const { locationChunks, titleChunks } = await getSitemapLayout();
    return Array.from({ length: locationChunks + titleChunks }, (_, id) => ({ id }));
  } catch {
    return [{ id: 0 }];
  }
}

export default async function sitemap(props: {
  id: number | string | Promise<number | string>;
}): Promise<MetadataRoute.Sitemap> {
  const id = Number(await props.id);
  if (!Number.isFinite(id) || id < 0) return [];

  const entries: MetadataRoute.Sitemap = [];
  // lastModified is only set where we have a real timestamp (locations.updated_at).
  if (id === 0) {
    entries.push(
      entry("/", { changeFrequency: "daily", priority: 1 }),
      entry("/developers", { changeFrequency: "monthly", priority: 0.6 }),
    );
  }

  try {
    const { locationChunks } = await getSitemapLayout();
    if (id < locationChunks) {
      const rows = await listLocationSitemapPage(id, SITEMAP_CHUNK);
      for (const row of rows) {
        entries.push(
          entry(`/locations/${encodeURIComponent(row.id)}`, {
            lastModified: row.updatedAt,
            changeFrequency: "weekly",
            priority: 0.8,
          }),
        );
      }
    } else {
      const qids = await listTitleSitemapPage(id - locationChunks, SITEMAP_CHUNK);
      for (const qid of qids) {
        entries.push(
          entry(`/title/${qid}`, { changeFrequency: "weekly", priority: 0.7 }),
        );
      }
    }
  } catch {
    // No DATABASE_URL during docker build — site URLs above still ship.
  }

  return entries;
}