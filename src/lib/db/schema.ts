import {
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const locations = pgTable(
  "locations",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    title: text("title").notNull(),
    kind: text("kind").notNull(), // movie | series
    year: integer("year"),
    lat: real("lat").notNull(),
    lng: real("lng").notNull(),
    country: text("country").notNull(),
    summary: text("summary").notNull().default(""),
    imageUrl: text("image_url").notNull().default(""),
    imageCredit: text("image_credit"),
    imageLicence: text("image_licence"),
    posterUrl: text("poster_url"),
    posterCredit: text("poster_credit"),
    posterLicence: text("poster_licence"),
    wikipediaUrls: text("wikipedia_urls"), // JSON string array
    sourceUrls: text("source_urls"), // JSON string array
    status: text("status").notNull().default("published"), // published | pending
    titleQid: text("title_qid"),
    submittedBy: text("submitted_by"),
    submittedByEmail: text("submitted_by_email"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("locations_status_lat_lng_idx").on(t.status, t.lat, t.lng),
    index("locations_status_country_idx").on(t.status, t.country),
    index("locations_status_kind_idx").on(t.status, t.kind),
    index("locations_status_year_idx").on(t.status, t.year),
    index("locations_title_qid_idx").on(t.titleQid),
    index("locations_title_idx").on(t.title),
    index("locations_name_idx").on(t.name),
  ],
);

export const titles = pgTable(
  "titles",
  {
    qid: text("qid").primaryKey(),
    title: text("title").notNull(),
    originalTitle: text("original_title"),
    kind: text("kind").notNull(), // movie | series
    year: integer("year"),
    country: text("country"),
    posterFile: text("poster_file"),
    posterCredit: text("poster_credit"), // "Artist · Licence" for Commons posters
    facts: jsonb("facts").$type<unknown[]>(), // TitleFact[] built from Wikidata + our locations
    sitelinks: integer("sitelinks").notNull().default(0),
    searchText: text("search_text").notNull().default(""),
  },
  (t) => [
    index("titles_search_text_idx").on(t.searchText),
    index("titles_kind_idx").on(t.kind),
  ],
);

export const aiSearchCache = pgTable(
  "ai_search_cache",
  {
    cacheKey: text("cache_key").primaryKey(),
    value: jsonb("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ai_search_cache_expires_idx").on(t.expiresAt)],
);

export const aiRateLimits = pgTable("ai_rate_limits", {
  clientKey: text("client_key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull(),
});
