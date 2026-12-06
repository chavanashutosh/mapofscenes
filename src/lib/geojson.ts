import type { FilmLocation } from "./types";

export function toGeoJSON(locations: FilmLocation[]) {
  return {
    type: "FeatureCollection" as const,
    features: locations.map((loc) => ({
      type: "Feature" as const,
      properties: {
        id: loc.id,
        name: loc.name,
        title: loc.title,
        kind: loc.kind,
        year: loc.year ?? null,
        country: loc.country,
        summary: loc.summary,
        imageUrl: loc.imageUrl,
        imageCredit: loc.imageCredit ?? null,
        imageLicence: loc.imageLicence ?? null,
        posterUrl: loc.posterUrl ?? null,
        posterCredit: loc.posterCredit ?? null,
        posterLicence: loc.posterLicence ?? null,
        wikipediaUrls: loc.wikipediaUrls ?? null,
        sourceUrls: loc.sourceUrls ?? null,
        wikipediaUrl: loc.wikipediaUrl ?? null,
        sourceUrl: loc.sourceUrl ?? null,
      },
      geometry: {
        type: "Point" as const,
        coordinates: [loc.lng, loc.lat] as [number, number],
      },
    })),
  };
}
