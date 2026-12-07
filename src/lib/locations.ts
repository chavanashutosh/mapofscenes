import { promises as fs } from "fs";
import path from "path";
import type { ContributePayload, FilmLocation } from "./types";

export { toGeoJSON } from "./geojson";

const dataDir = path.join(process.cwd(), "data");
const locationsPath = path.join(dataDir, "locations.json");
const studioLocationsPath = path.join(dataDir, "studio-locations.json");
const submissionsPath = path.join(dataDir, "submissions.json");

type Cache = { key: string; all: FilmLocation[]; published: FilmLocation[]; byId: Map<string, FilmLocation> };
let cache: Cache | null = null;
let loading: Promise<Cache> | null = null;

async function mtimeKey(filePath: string): Promise<string> {
  try {
    const st = await fs.stat(filePath);
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return "none";
  }
}

/**
 * Parsed datasets are kept in memory and reloaded only when a data file
 * changes, so large catalogues are not re-parsed on every request.
 * `studio-locations.json` (studio shoots) is merged in when present.
 */
async function loadCache(): Promise<Cache> {
  const key = `${await mtimeKey(locationsPath)}|${await mtimeKey(studioLocationsPath)}`;
  if (cache && cache.key === key) return cache;
  if (loading) return loading;
  loading = (async () => {
    const [main, studio] = await Promise.all([
      readJson<FilmLocation[]>(locationsPath, []),
      readJson<FilmLocation[]>(studioLocationsPath, []),
    ]);
    const seen = new Set(main.map((l) => l.id));
    const all = [...main, ...studio.filter((l) => !seen.has(l.id))];
    const published = all.filter((loc) => loc.status === "published");
    const byId = new Map(published.map((l) => [l.id, l]));
    cache = { key, all, published, byId };
    return cache;
  })();
  try {
    return await loading;
  } finally {
    loading = null;
  }
}

/** Cache key that changes whenever the published data changes. */
export async function getDataVersion(): Promise<string> {
  return (await loadCache()).key;
}

async function readJson<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function getPublishedLocations(): Promise<FilmLocation[]> {
  return (await loadCache()).published;
}

/** Main dataset only (what `writeLocations` persists), unfiltered. */
export async function getAllLocations(): Promise<FilmLocation[]> {
  return readJson<FilmLocation[]>(locationsPath, []);
}

export async function getSubmissions(): Promise<FilmLocation[]> {
  return readJson<FilmLocation[]>(submissionsPath, []);
}

export async function getPublishedLocationById(
  id: string,
): Promise<FilmLocation | null> {
  return (await loadCache()).byId.get(id) ?? null;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 48);
}

export async function addSubmission(
  payload: ContributePayload,
  submitter?: { id: string; email: string },
): Promise<FilmLocation> {
  const submissions = await getSubmissions();
  const id = `${slugify(payload.name) || "location"}-${Date.now()}`;

  const entry: FilmLocation = {
    id,
    name: payload.name.trim(),
    title: payload.title.trim(),
    kind: payload.kind,
    year: payload.year,
    lat: payload.lat,
    lng: payload.lng,
    country: payload.country.trim(),
    summary: payload.summary.trim(),
    imageUrl: payload.imageUrl.trim(),
    imageCredit: payload.imageCredit?.trim() || undefined,
    imageLicence: "User submission",
    posterUrl: payload.posterUrl?.trim() || undefined,
    posterCredit: payload.posterUrl?.trim()
      ? "User submission / studio artwork"
      : undefined,
    posterLicence: payload.posterUrl?.trim()
      ? "May be copyrighted — shown for identification only"
      : undefined,
    wikipediaUrls: payload.wikipediaUrls?.length
      ? payload.wikipediaUrls
      : undefined,
    sourceUrls: payload.sourceUrls?.length ? payload.sourceUrls : undefined,
    status: "pending",
    submittedBy: submitter?.id,
    submittedByEmail: submitter?.email,
  };

  submissions.push(entry);
  await fs.writeFile(submissionsPath, JSON.stringify(submissions, null, 2), "utf8");
  return entry;
}

async function writeLocations(locations: FilmLocation[]): Promise<void> {
  await fs.writeFile(locationsPath, JSON.stringify(locations, null, 2), "utf8");
}

async function writeSubmissions(submissions: FilmLocation[]): Promise<void> {
  await fs.writeFile(
    submissionsPath,
    JSON.stringify(submissions, null, 2),
    "utf8",
  );
}

export async function approveSubmission(
  id: string,
): Promise<{ ok: true; location: FilmLocation } | { error: string }> {
  const submissions = await getSubmissions();
  const index = submissions.findIndex((s) => s.id === id);
  if (index < 0) return { error: "Submission not found." };

  const [entry] = submissions.splice(index, 1);
  const published: FilmLocation = { ...entry, status: "published" };

  const locations = await getAllLocations();
  if (locations.some((l) => l.id === published.id)) {
    published.id = `${published.id}-approved-${Date.now()}`;
  }
  locations.push(published);

  await writeSubmissions(submissions);
  await writeLocations(locations);
  return { ok: true, location: published };
}

export async function rejectSubmission(
  id: string,
): Promise<{ ok: true } | { error: string }> {
  const submissions = await getSubmissions();
  const next = submissions.filter((s) => s.id !== id);
  if (next.length === submissions.length) {
    return { error: "Submission not found." };
  }
  await writeSubmissions(next);
  return { ok: true };
}
