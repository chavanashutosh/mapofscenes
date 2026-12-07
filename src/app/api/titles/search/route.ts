import { NextResponse } from "next/server";
import { getCatalogueStats, searchTitles } from "@/lib/titles";

export const dynamic = "force-dynamic";

/** Search the whole catalogue, including titles with no location yet. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").slice(0, 120);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 8, 1), 25);
  const [results, stats] = await Promise.all([
    q.trim().length >= 2 ? searchTitles(q, limit) : Promise.resolve([]),
    getCatalogueStats(),
  ]);
  return NextResponse.json(
    { q, results, catalogue: stats },
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
}
