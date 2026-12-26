import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  output: "standalone",
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "upload.wikimedia.org",
      },
      {
        protocol: "https",
        hostname: "thumb.wikimedia.org",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Signal",
            value: "ai-train=no, search=yes, ai-input=yes",
          },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/mos-ph/static/:path*",
        destination: "https://eu-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/mos-ph/array/:path*",
        destination: "https://eu-assets.i.posthog.com/array/:path*",
      },
      {
        source: "/mos-ph/:path*",
        destination: "https://eu.i.posthog.com/:path*",
      },
      // Sitemap index (the generated /sitemap/{id}.xml files own the /sitemap.xml route name).
      {
        source: "/sitemap.xml",
        destination: "/sitemap-index.xml",
      },
      {
        source: "/locations/:id.md",
        destination: "/locations/:id/markdown",
      },
      {
        source: "/:locale/locations/:id.md",
        destination: "/locations/:id/markdown",
      },
    ];
  },
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
