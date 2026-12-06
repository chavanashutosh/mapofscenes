import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { findNearbyDuplicate } from "@/lib/duplicates";
import {
  isHttpUrl,
  isWikipediaUrl,
  normalizeLinkList,
} from "@/lib/links";
import {
  addSubmission,
  getAllLocations,
  getSubmissions,
} from "@/lib/locations";
import type { ContributePayload, LocationKind } from "@/lib/types";

export const dynamic = "force-dynamic";

function isKind(value: unknown): value is LocationKind {
  return value === "movie" || value === "series";
}

function readLinkList(body: Partial<ContributePayload>, plural: string, singular: string) {
  const record = body as Record<string, unknown>;
  const fromPlural = normalizeLinkList(record[plural] as string | string[] | undefined);
  const fromSingular = normalizeLinkList(record[singular] as string | string[] | undefined);
  return normalizeLinkList([...fromPlural, ...fromSingular]);
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to contribute a location." },
      { status: 401 },
    );
  }

  let body: Partial<ContributePayload>;

  try {
    body = (await request.json()) as Partial<ContributePayload>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const country = typeof body.country === "string" ? body.country.trim() : "";
  const summary = typeof body.summary === "string" ? body.summary.trim() : "";
  const imageUrl = typeof body.imageUrl === "string" ? body.imageUrl.trim() : "";
  const kind = body.kind;
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const year =
    body.year === undefined || body.year === null || body.year === ("" as never)
      ? undefined
      : Number(body.year);

  if (!name || !title || !country || !summary || !imageUrl) {
    return NextResponse.json(
      { error: "Name, title, country, summary, and location photo URL are required." },
      { status: 400 },
    );
  }

  if (!isKind(kind)) {
    return NextResponse.json(
      { error: "Kind must be movie or series." },
      { status: 400 },
    );
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json(
      { error: "Valid latitude and longitude are required." },
      { status: 400 },
    );
  }

  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return NextResponse.json(
      { error: "Coordinates are out of range." },
      { status: 400 },
    );
  }

  if (!isHttpUrl(imageUrl)) {
    return NextResponse.json(
      { error: "Location photo URL must be a valid http(s) link." },
      { status: 400 },
    );
  }

  if (summary.length > 600) {
    return NextResponse.json(
      { error: "Summary must be 600 characters or fewer." },
      { status: 400 },
    );
  }

  if (year !== undefined && (!Number.isFinite(year) || year < 1888 || year > 2100)) {
    return NextResponse.json(
      { error: "Year looks invalid." },
      { status: 400 },
    );
  }

  const posterUrl =
    typeof body.posterUrl === "string" && body.posterUrl.trim()
      ? body.posterUrl.trim()
      : undefined;

  if (posterUrl && !isHttpUrl(posterUrl)) {
    return NextResponse.json(
      { error: "Poster URL must be a valid http(s) link." },
      { status: 400 },
    );
  }

  const wikipediaUrls = readLinkList(body, "wikipediaUrls", "wikipediaUrl");
  const sourceUrls = readLinkList(body, "sourceUrls", "sourceUrl");

  for (const url of wikipediaUrls) {
    if (!isWikipediaUrl(url)) {
      return NextResponse.json(
        { error: "Each Wikipedia URL must be a valid wikipedia.org http(s) link." },
        { status: 400 },
      );
    }
  }

  for (const url of sourceUrls) {
    if (!isHttpUrl(url)) {
      return NextResponse.json(
        { error: "Each source URL must be a valid http(s) link." },
        { status: 400 },
      );
    }
  }

  const [published, pending] = await Promise.all([
    getAllLocations(),
    getSubmissions(),
  ]);
  const duplicate = findNearbyDuplicate(
    { title, lat, lng },
    [...published, ...pending],
  );
  if (duplicate) {
    return NextResponse.json(
      {
        error: `Looks like a duplicate of “${duplicate.name}” (${duplicate.title}) nearby.`,
        duplicateId: duplicate.id,
      },
      { status: 409 },
    );
  }

  const entry = await addSubmission(
    {
      name,
      title,
      kind,
      year,
      lat,
      lng,
      country,
      summary,
      imageUrl,
      imageCredit:
        typeof body.imageCredit === "string" ? body.imageCredit.trim() : undefined,
      posterUrl,
      wikipediaUrls: wikipediaUrls.length ? wikipediaUrls : undefined,
      sourceUrls: sourceUrls.length ? sourceUrls : undefined,
    },
    { id: user.id, email: user.email },
  );

  return NextResponse.json({ ok: true, submission: entry }, { status: 201 });
}
