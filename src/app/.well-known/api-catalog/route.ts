import { absoluteUrl } from "@/lib/site";
import { CONTENT_SIGNAL } from "@/lib/content-signal";

export const dynamic = "force-static";

/**
 * RFC 9727 API catalog — discoverability for agents (Agent Readiness).
 * Site is free for humans; structured bulk may require a key when Stripe is configured.
 */
export async function GET() {
  const catalog = {
    linkset: [
      {
        anchor: absoluteUrl("/api/locations"),
        "service-desc": [
          {
            href: absoluteUrl("/developers"),
            type: "text/html",
          },
        ],
        "service-doc": [
          {
            href: absoluteUrl("/developers"),
            type: "text/html",
          },
        ],
        status: absoluteUrl("/llms.txt"),
      },
      {
        anchor: absoluteUrl("/api/v1/locations"),
        "service-desc": [
          {
            href: absoluteUrl("/developers"),
            type: "text/html",
          },
        ],
        "service-doc": [
          {
            href: absoluteUrl("/developers"),
            type: "text/html",
          },
        ],
      },
      {
        anchor: absoluteUrl("/llms.txt"),
        "service-doc": [
          {
            href: absoluteUrl("/llms.txt"),
            type: "text/plain",
          },
        ],
      },
    ],
  };

  return Response.json(catalog, {
    headers: {
      "Cache-Control": "public, max-age=3600",
      "Content-Type": "application/linkset+json",
      Link: `</.well-known/api-catalog>; rel="api-catalog"`,
      "Content-Signal": CONTENT_SIGNAL,
    },
  });
}
