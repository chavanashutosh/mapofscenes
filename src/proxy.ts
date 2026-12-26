import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { CONTENT_SIGNAL, CONTENT_SIGNAL_HEADER } from "./lib/content-signal";
import { routing } from "./i18n/routing";

const intlMiddleware = createMiddleware(routing);

function prefersMarkdown(accept: string | null): boolean {
  if (!accept) return false;
  const lower = accept.toLowerCase();
  if (!lower.includes("text/markdown")) return false;
  // Explicit markdown preference (agents often send only text/markdown)
  if (lower.trim() === "text/markdown" || lower.startsWith("text/markdown")) {
    return true;
  }
  const mdQ = /text\/markdown\s*;\s*q=([0-9.]+)/i.exec(accept);
  const htmlQ = /text\/html\s*;\s*q=([0-9.]+)/i.exec(accept);
  const mdScore = mdQ ? Number(mdQ[1]) : lower.includes("text/markdown") ? 1 : 0;
  const htmlScore = htmlQ
    ? Number(htmlQ[1])
    : lower.includes("text/html")
      ? 1
      : 0;
  return mdScore > htmlScore;
}

function locationIdFromPath(pathname: string): string | null {
  const match = pathname.match(
    /^\/(?:[a-z]{2}\/)?locations\/([^/]+?)(?:\.md)?\/?$/i,
  );
  if (!match) return null;
  const id = match[1];
  if (!id || id === "markdown") return null;
  return id;
}

function withAgentHeaders(response: NextResponse, request: NextRequest) {
  response.headers.set(CONTENT_SIGNAL_HEADER, CONTENT_SIGNAL);
  const existingVary = response.headers.get("Vary");
  const varyParts = new Set(
    (existingVary || "")
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean),
  );
  varyParts.add("Accept");
  response.headers.set("Vary", Array.from(varyParts).join(", "));

  const path = request.nextUrl.pathname;
  const links: string[] = [
    `</llms.txt>; rel="describedby"`,
    `</.well-known/api-catalog>; rel="api-catalog"`,
    `</sitemap.xml>; rel="index"`,
  ];
  const locId = locationIdFromPath(path);
  if (locId && !path.endsWith(".md")) {
    links.unshift(
      `</locations/${locId}.md>; rel="alternate"; type="text/markdown"`,
    );
  }
  const existingLink = response.headers.get("Link");
  response.headers.set(
    "Link",
    existingLink ? `${existingLink}, ${links.join(", ")}` : links.join(", "),
  );
  return response;
}

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Origin Markdown negotiation (Agent Readiness) — CF Pro Markdown for Agents is optional
  if (prefersMarkdown(request.headers.get("accept"))) {
    const locId = locationIdFromPath(pathname);
    if (locId && !pathname.endsWith(".md") && !pathname.includes("/markdown")) {
      const url = request.nextUrl.clone();
      url.pathname = `/locations/${locId}/markdown`;
      const rewritten = NextResponse.rewrite(url);
      return withAgentHeaders(rewritten, request);
    }
  }

  const response = intlMiddleware(request);
  if (response instanceof NextResponse) {
    return withAgentHeaders(response, request);
  }
  return response;
}

export const config = {
  matcher: "/((?!api|trpc|mos-ph|_next|_vercel|llms\\.txt|.*\\..*).*)",
};
