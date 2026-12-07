import { absoluteUrl } from "@/lib/site";
import { CONTENT_SIGNAL } from "@/lib/content-signal";

export const dynamic = "force-static";

/**
 * Agent-ready robots.txt with Content Signals + AI bot rules.
 * Prefer this over MetadataRoute.robots so Content-Signal can be declared.
 */
export async function GET() {
  const host = absoluteUrl("/");
  const sitemap = absoluteUrl("/sitemap.xml");

  const body = `# Map of Scenes — agent crawl policy
# Humans browse free. AI training scrapers: no. Search + citation input: yes.
# Monetization for AI crawlers is via Cloudflare AI Crawl Control / Pay Per Crawl.

User-agent: *
Content-Signal: ${CONTENT_SIGNAL}
Allow: /
Allow: /locations/
Allow: /llms.txt
Allow: /developers
Allow: /.well-known/
Disallow: /admin
Disallow: /audit
Disallow: /login
Disallow: /register
Disallow: /api/admin
Disallow: /api/auth
Disallow: /api/contribute
Disallow: /api/stripe
Disallow: /api/map/

# Training / bulk scrapers — prefer Cloudflare Charge when available; otherwise blocked at edge
User-agent: GPTBot
Disallow: /

User-agent: CCBot
Disallow: /

User-agent: Google-Extended
Disallow: /

User-agent: Bytespider
Disallow: /

User-agent: ClaudeBot
Disallow: /

User-agent: anthropic-ai
Disallow: /

User-agent: Amazonbot
Disallow: /

User-agent: meta-externalagent
Disallow: /

# Search / citation-oriented bots — allowed (discoverability)
User-agent: Googlebot
Allow: /

User-agent: Bingbot
Allow: /

User-agent: Applebot
Allow: /

User-agent: DuckAssistBot
Allow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: Claude-SearchBot
Allow: /

User-agent: PerplexityBot
Allow: /

Host: ${host}
Sitemap: ${sitemap}
`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "Content-Signal": CONTENT_SIGNAL,
    },
  });
}
