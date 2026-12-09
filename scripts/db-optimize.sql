-- Run on production Postgres after deploy (Dokploy postgres terminal or psql):
-- \i scripts/db-optimize.sql
-- Or: npm run db:migrate && psql $DATABASE_URL -f scripts/db-optimize.sql

\ir ../drizzle/0003_catalog_stats_and_indexes.sql

REFRESH MATERIALIZED VIEW map_catalog_stats;

ANALYZE locations;
ANALYZE titles;