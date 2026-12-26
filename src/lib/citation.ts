import { getSourceUrls, getWikipediaUrls } from "@/lib/links";
import { SITE_NAME, breadcrumbJsonLd } from "@/lib/seo";
import { absoluteUrl } from "@/lib/site";
import type { FilmLocation } from "@/lib/types";

export function citationSentence(location: FilmLocation): string {
  const kind = location.kind === "series" ? "TV series" : "film";
  const year = location.year ? ` (${location.year})` : "";
  return `${location.title}${year} is a ${kind} filmed at ${location.name}, ${location.country}.`;
}

export function citationBlock(location: FilmLocation): {
  sentence: string;
  canonicalUrl: string;
  markdownUrl: string;
} {
  return {
    sentence: citationSentence(location),
    canonicalUrl: absoluteUrl(`/locations/${location.id}`),
    markdownUrl: absoluteUrl(`/locations/${location.id}.md`),
  };
}

export function locationToMarkdown(location: FilmLocation): string {
  const cite = citationBlock(location);
  const wiki = getWikipediaUrls(location);
  const sources = getSourceUrls(location);
  const lines: string[] = [
    `# ${location.title}`,
    "",
    `> ${cite.sentence}`,
    "",
    `- **Place:** ${location.name}`,
    `- **Country:** ${location.country}`,
    `- **Kind:** ${location.kind === "series" ? "Series" : "Film"}`,
  ];
  if (location.year) lines.push(`- **Year:** ${location.year}`);
  lines.push(
    `- **Coordinates:** ${location.lat}, ${location.lng}`,
    `- **Canonical URL:** ${cite.canonicalUrl}`,
    `- **Markdown mirror:** ${cite.markdownUrl}`,
    "",
    "## Summary",
    "",
    location.summary.trim() || "_No summary._",
    "",
  );

  if (wiki.length) {
    lines.push("## Wikipedia", "");
    for (const url of wiki) lines.push(`- ${url}`);
    lines.push("");
  }
  if (sources.length) {
    lines.push("## Sources", "");
    for (const url of sources) lines.push(`- ${url}`);
    lines.push("");
  }

  lines.push(
    "## Citation",
    "",
    `Prefer citing the canonical page: ${cite.canonicalUrl}`,
    "",
    "Structured bulk access is available via the paid Agent API. See /developers.",
    "",
  );
  return lines.join("\n");
}

export function locationJsonLd(
  location: FilmLocation,
  opts: { pageUrl?: string; homeUrl?: string; titleUrl?: string; locale?: string } = {},
): Record<string, unknown> {
  const cite = citationBlock(location);
  // Per-locale canonical URL of the page this JSON-LD is embedded in.
  const pageUrl = opts.pageUrl ?? cite.canonicalUrl;
  const homeUrl = opts.homeUrl ?? absoluteUrl("/");
  const workType = location.kind === "series" ? "TVSeries" : "Movie";
  const place: Record<string, unknown> = {
    "@type": "Place",
    name: location.name,
    address: {
      "@type": "PostalAddress",
      addressCountry: location.country,
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: location.lat,
      longitude: location.lng,
    },
  };

  const work: Record<string, unknown> = {
    "@type": workType,
    name: location.title,
    description: location.summary || undefined,
    url: pageUrl,
  };
  if (location.year) {
    work.dateCreated = String(location.year);
  }
  if (location.posterUrl) {
    work.image = location.posterUrl;
  }

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": pageUrl,
        url: pageUrl,
        name: `${location.title} filming location — ${location.name}`,
        description: cite.sentence,
        inLanguage: opts.locale,
        mainEntity: { "@id": `${pageUrl}#place` },
        about: { "@id": `${pageUrl}#work` },
        breadcrumb: { "@id": `${pageUrl}#breadcrumb` },
        isPartOf: {
          "@type": "WebSite",
          name: SITE_NAME,
          url: homeUrl,
        },
      },
      {
        ...place,
        "@id": `${pageUrl}#place`,
        description: location.summary || undefined,
        image: location.imageUrl || undefined,
        subjectOf: { "@id": `${pageUrl}#work` },
      },
      {
        ...work,
        "@id": `${pageUrl}#work`,
        locationCreated: { "@id": `${pageUrl}#place` },
      },
      breadcrumbJsonLd(
        `${pageUrl}#breadcrumb`,
        [
          { name: SITE_NAME, url: homeUrl },
          ...(opts.titleUrl ? [{ name: location.title, url: opts.titleUrl }] : []),
          { name: location.name, url: pageUrl },
        ],
      ),
    ],
  };
}
