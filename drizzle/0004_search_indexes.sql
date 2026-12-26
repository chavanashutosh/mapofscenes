-- Local search indexes (Postgres only, no external service).
-- Same SQL as scripts/search-indexes.sql, kept as a migration so fresh
-- databases get the indexes as well. Safe to re-run.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
ALTER TABLE "titles"
  ADD COLUMN IF NOT EXISTS "fact_text" text
  GENERATED ALWAYS AS (lower(search_text || ' ' || COALESCE(facts::text, ''))) STORED;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "titles_search_text_pattern_idx" ON "titles" ("search_text" text_pattern_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "titles_search_text_trgm_idx" ON "titles" USING gin ("search_text" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "titles_fact_text_trgm_idx" ON "titles" USING gin ("fact_text" gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "titles_sitelinks_idx" ON "titles" ("sitelinks" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "locations_name_trgm_idx" ON "locations" USING gin ("name" gin_trgm_ops) WHERE "status" = 'published';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "locations_title_trgm_idx" ON "locations" USING gin ("title" gin_trgm_ops) WHERE "status" = 'published';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "locations_country_trgm_idx" ON "locations" USING gin ("country" gin_trgm_ops) WHERE "status" = 'published';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "locations_status_kind_year_idx" ON "locations" ("status", "kind", "year");
