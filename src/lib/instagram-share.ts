import { absoluteUrl } from "@/lib/site";
import type { FilmLocation } from "@/lib/types";

export const INSTAGRAM_HANDLE = "mapofscenes";

export function getInstagramProfileUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_INSTAGRAM_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/?$/, "/");
  return `https://www.instagram.com/${INSTAGRAM_HANDLE}/`;
}

export function locationPageUrl(locationId: string): string {
  return absoluteUrl(`/locations/${locationId}`);
}

/** Caption visitors can paste into Instagram when sharing a filming location. */
export function buildLocationShareCaption(
  location: Pick<FilmLocation, "id" | "name" | "title" | "country" | "year">,
): string {
  const titleLine = location.year
    ? `${location.title} (${location.year})`
    : location.title;
  const lines = [
    `📍 ${location.name} — filmed in ${titleLine}`,
    location.country?.trim() || null,
    "",
    "Explore on Map of Scenes:",
    locationPageUrl(location.id),
    "",
    `@${INSTAGRAM_HANDLE} #MapOfScenes #FilmLocations`,
  ];
  return lines.filter((line) => line !== null).join("\n");
}

export function buildIntroShareCaption(): string {
  return [
    "Map of Scenes — where the story was shot.",
    "Explore real-world film & TV filming locations on an interactive map.",
    "",
    absoluteUrl("/"),
    "",
    `@${INSTAGRAM_HANDLE} #MapOfScenes #FilmLocations`,
  ].join("\n");
}
