import type { Metadata } from "next";
import { routing } from "@/i18n/routing";
import { absoluteUrl } from "@/lib/site";

export const SITE_NAME = "Map of Scenes";

/** Fallback social image for pages that have no poster or location photo. */
export const DEFAULT_OG_IMAGE = "/brand/mapofscenes-ig-avatar.png";

const OG_LOCALE: Record<string, string> = {
  en: "en_US",
  de: "de_DE",
  sk: "sk_SK",
  cs: "cs_CZ",
  fr: "fr_FR",
  es: "es_ES",
};

/** Path for a locale: the default locale is unprefixed (`localePrefix: "as-needed"`). */
export function localizedPath(locale: string, path: string): string {
  const clean = path === "/" ? "" : path;
  if (locale === routing.defaultLocale) return clean || "/";
  return `/${locale}${clean}`;
}

/** Self-referencing canonical + hreflang set (incl. x-default) for one page. */
export function seoAlternates(locale: string, path: string) {
  return {
    canonical: localizedPath(locale, path),
    languages: {
      ...Object.fromEntries(
        routing.locales.map((l) => [l, localizedPath(l, path)]),
      ),
      "x-default": localizedPath(routing.defaultLocale, path),
    },
  };
}

export function localizedUrl(locale: string, path: string): string {
  return absoluteUrl(localizedPath(locale, path));
}

/** Open Graph + Twitter tags with an image (falls back to the brand image). */
export function socialMeta(opts: {
  locale: string;
  path: string;
  title: string;
  description: string;
  image?: string | null;
  imageAlt?: string;
  type?: "website" | "article";
}): Pick<Metadata, "openGraph" | "twitter"> {
  const image = opts.image?.trim() || DEFAULT_OG_IMAGE;
  const alt = opts.imageAlt || opts.title;
  return {
    openGraph: {
      type: opts.type ?? "website",
      siteName: SITE_NAME,
      title: opts.title,
      description: opts.description,
      url: localizedPath(opts.locale, opts.path),
      locale: OG_LOCALE[opts.locale] ?? "en_US",
      images: [{ url: image, alt }],
    },
    twitter: {
      card: opts.image?.trim() ? "summary_large_image" : "summary",
      title: opts.title,
      description: opts.description,
      images: [image],
    },
  };
}

/** JSON for a <script type="application/ld+json"> body; `<` is escaped so data can never close the tag. */
export function jsonLdString(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

type Crumb = { name: string; url: string };

export function breadcrumbJsonLd(id: string, crumbs: Crumb[]) {
  return {
    "@type": "BreadcrumbList",
    "@id": id,
    itemListElement: crumbs.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      item: c.url,
    })),
  };
}