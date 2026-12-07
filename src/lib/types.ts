export type LocationKind = "movie" | "series";

export type LocationStatus = "published" | "pending";

export type FilmLocation = {
  id: string;
  name: string;
  title: string;
  kind: LocationKind;
  year?: number;
  lat: number;
  lng: number;
  country: string;
  summary: string;
  imageUrl: string;
  imageCredit?: string;
  imageLicence?: string;
  posterUrl?: string;
  posterCredit?: string;
  posterLicence?: string;
  wikipediaUrls?: string[];
  sourceUrls?: string[];
  /** @deprecated Prefer wikipediaUrls; kept for reading legacy seed data. */
  wikipediaUrl?: string;
  /** @deprecated Prefer sourceUrls; kept for reading legacy seed data. */
  sourceUrl?: string;
  status: LocationStatus;
  /** Wikidata QID of the film/series in the catalogue (data/titles.json). */
  titleQid?: string;
  submittedBy?: string;
  submittedByEmail?: string;
};

export type ContributePayload = {
  name: string;
  title: string;
  kind: LocationKind;
  year?: number;
  lat: number;
  lng: number;
  country: string;
  summary: string;
  imageUrl: string;
  imageCredit?: string;
  posterUrl?: string;
  wikipediaUrls?: string[];
  sourceUrls?: string[];
  /** Wikidata QID of the catalogue title this location belongs to. */
  titleQid?: string;
};

export type UserRole = "admin" | "user";

export type PublicUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
};
