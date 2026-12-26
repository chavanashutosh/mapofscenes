import { getSitemapLayout } from "@/lib/seo-data";
import { absoluteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

/** Sitemap index: robots.txt points here; it lists every /sitemap/{id}.xml file. */
export async function GET() {
  let files = 1;
  try {
    const { locationChunks, titleChunks } = await getSitemapLayout();
    files = locationChunks + titleChunks;
  } catch {
    /* no database: advertise the first file only */
  }

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...Array.from(
      { length: files },
      (_, id) => `  <sitemap><loc>${absoluteUrl(`/sitemap/${id}.xml`)}</loc></sitemap>`,
    ),
    "</sitemapindex>",
    "",
  ].join("\n");

  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}