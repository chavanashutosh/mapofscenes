import { getSeoSummary, getTopTitles } from "@/lib/seo-data";
import { absoluteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

/** Longer, fact-style listing for LLM retrieval: top titles with their recorded filming places. */
export async function GET() {
  const [summary, top] = await Promise.all([getSeoSummary(), getTopTitles(300)]);
  const n = (value: number) => value.toLocaleString("en-US");

  const lines: string[] = [
    "# Map of Scenes — full title list",
    "",
    `> ${n(summary.locations)} filming locations for ${n(summary.titles)} films and series in ${n(summary.countries)} countries. Below: the ${top.length} most widely covered titles with some of their recorded filming places. Each URL has the full list with coordinates. Overview: ${absoluteUrl("/llms.txt")}`,
    "",
  ];

  for (const t of top) {
    const kind = t.kind === "series" ? "TV series" : "film";
    const year = t.year ? ` (${t.year})` : "";
    const countries = `${n(t.countryCount)} countr${t.countryCount === 1 ? "y" : "ies"}`;
    const places = t.places.join(", ");
    const more = t.locationCount > t.places.length ? ", and more" : "";
    lines.push(
      `## ${t.title}${year}`,
      "",
      `${t.title}${year} is a ${kind} with ${n(t.locationCount)} recorded filming location${t.locationCount === 1 ? "" : "s"} in ${countries}${places ? `, including ${places}${more}` : ""}.`,
      "",
      `- Page: ${absoluteUrl(`/title/${t.qid}`)}`,
      "",
    );
  }

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=900",
    },
  });
}