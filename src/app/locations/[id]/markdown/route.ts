import { NextResponse } from "next/server";
import { locationToMarkdown } from "@/lib/citation";
import { getPublishedLocationById } from "@/lib/locations";
import { absoluteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, { params }: Props) {
  const { id } = await params;
  const location = await getPublishedLocationById(id);
  if (!location) {
    return new NextResponse("Not found", { status: 404 });
  }

  const body = locationToMarkdown(location);
  const canonical = absoluteUrl(`/locations/${location.id}`);
  const markdownUrl = absoluteUrl(`/locations/${location.id}.md`);

  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      Link: `<${markdownUrl}>; rel="alternate"; type="text/markdown", <${canonical}>; rel="canonical", </llms.txt>; rel="describedby"`,
    },
  });
}
