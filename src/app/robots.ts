import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/locations/", "/llms.txt", "/developers"],
        disallow: [
          "/admin",
          "/audit",
          "/login",
          "/register",
          "/api/admin",
          "/api/auth",
          "/api/contribute",
          "/api/stripe",
        ],
      },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
    host: absoluteUrl("/"),
  };
}
