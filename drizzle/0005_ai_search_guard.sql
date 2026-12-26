CREATE TABLE IF NOT EXISTS "ai_search_cache" (
	"cache_key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_search_cache_expires_idx" ON "ai_search_cache" ("expires_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ai_rate_limits" (
	"client_key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer NOT NULL
);
