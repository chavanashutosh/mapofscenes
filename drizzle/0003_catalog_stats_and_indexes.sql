CREATE MATERIALIZED VIEW IF NOT EXISTS map_catalog_stats AS
SELECT
  COUNT(*)::int AS total,
  SUM(CASE WHEN kind = 'movie' THEN 1 ELSE 0 END)::int AS movies,
  MIN(year) AS year_min,
  MAX(year) AS year_max
FROM locations
WHERE status = 'published';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS map_catalog_stats_singleton_idx ON map_catalog_stats ((true));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS locations_published_lat_lng_idx ON locations (lat, lng) WHERE status = 'published';
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS titles_search_text_trgm_idx ON titles USING gin (search_text gin_trgm_ops);
