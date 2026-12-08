ALTER TABLE "titles" ADD COLUMN IF NOT EXISTS "poster_credit" text;--> statement-breakpoint
ALTER TABLE "titles" ADD COLUMN IF NOT EXISTS "facts" jsonb;
