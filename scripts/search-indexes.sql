-- Local search indexes for Map of Scenes (Postgres only, no external service).
-- Run: docker exec -i filmlocations-postgres-1 psql -U mapofscenes -d mapofscenes < scripts/search-indexes.sql
-- Safe to re-run.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Titles: a single lowercase text column with title, original title and all
-- fun-fact names (genre, cast, director, ...), indexed for fast contains search.
ALTER TABLE titles
  ADD COLUMN IF NOT EXISTS fact_text text
  GENERATED ALWAYS AS (lower(search_text || ' ' || COALESCE(facts::text, ''))) STORED;

-- Fast prefix + contains search on the catalogue.
CREATE INDEX IF NOT EXISTS titles_search_text_pattern_idx
  ON titles (search_text text_pattern_ops);
CREATE INDEX IF NOT EXISTS titles_search_text_trgm_idx
  ON titles USING gin (search_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS titles_fact_text_trgm_idx
  ON titles USING gin (fact_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS titles_sitelinks_idx
  ON titles (sitelinks DESC);

-- Locations: substring search on place name, title and country (map search,
-- list filter and place suggestions).
CREATE INDEX IF NOT EXISTS locations_name_trgm_idx
  ON locations USING gin (name gin_trgm_ops) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS locations_title_trgm_idx
  ON locations USING gin (title gin_trgm_ops) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS locations_country_trgm_idx
  ON locations USING gin (country gin_trgm_ops) WHERE status = 'published';

-- Grouped list lookups for the map sidebar.
CREATE INDEX IF NOT EXISTS locations_status_kind_year_idx
  ON locations (status, kind, year);
