import { absoluteUrl } from "@/lib/site";
import { CONTENT_SIGNAL } from "@/lib/content-signal";

export const dynamic = "force-static";

/** Paths nobody should crawl (shared by every group: a bot group replaces `*`, it does not extend it). */
const PRIVATE_PATHS = [
  "/admin",
  "/audit",
  "/login",
  "/register",
  "/api/admin",
  "/api/auth",
  "/api/contribute",
  "/api/stripe",
  "/api/map/",
];

/** Search / citation / on-demand AI fetchers: allowed everywhere public. */
const ALLOWED_BOTS = [
  "Googlebot",
  "Bingbot",
  "Applebot",
  "DuckAssistBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
];

/** Training / bulk scrapers: blocked on purpose (Content-Signal ai-train=no). */
const BLOCKED_BOTS = [
  "GPTBot",
  "CCBot",
  "Google-Extended",
  "Bytespider",
  "ClaudeBot",
  "anthropic-ai",
  "Amazonbot",
  "meta-externalagent",
];

/**
 * Agent-ready robots.txt with Content Signals + AI bot rules.
 * Prefer this over MetadataRoute.robots so Content-Signal can be declared.
 */
export async function GET() {
  const host = absoluteUrl("/");
  const sitemap = absoluteUrl("/sitemap.xml");
  const rules = [
    "Allow: /",
    "Allow: /locations/",
    "Allow: /title/",
    "Allow: /llms.txt",
    "Allow: /llms-full.txt",
    "Allow: /developers",
    "Allow: /.well-known/",
    ...PRIVATE_PATHS.map((p) => `Disallow: ${p}`),
  ];

  const body = `# Map of Scenes — agent crawl policy
# Humans browse free. AI training scrapers: no. Search + citation input: yes.
# Monetization for AI crawlers is via Cloudflare AI Crawl Control / Pay Per Crawl.

User-agent: *
Content-Signal: ${CONTENT_SIGNAL}
${rules.join("\n")}

# Search, citation and on-demand AI fetchers — allowed (discoverability).
# Each group repeats the private paths because a named group replaces the * group.
${ALLOWED_BOTS.map((b) => `User-agent: ${b}`).join("\n")}
${rules.join("\n")}

# Training / bulk scrapers — prefer Cloudflare Charge when available; otherwise blocked
${BLOCKED_BOTS.map((b) => `User-agent: ${b}`).join("\n")}
Disallow: /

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