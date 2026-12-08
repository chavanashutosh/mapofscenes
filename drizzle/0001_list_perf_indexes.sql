CREATE INDEX IF NOT EXISTS "locations_status_title_kind_year_idx" ON "locations" USING btree ("status","title","kind","year");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "locations_status_name_lower_idx" ON "locations" USING btree ("status", lower("name"), lower("country"));
