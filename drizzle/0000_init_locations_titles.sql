CREATE TABLE "locations" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"title" text NOT NULL,
	"kind" text NOT NULL,
	"year" integer,
	"lat" real NOT NULL,
	"lng" real NOT NULL,
	"country" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"image_url" text DEFAULT '' NOT NULL,
	"image_credit" text,
	"image_licence" text,
	"poster_url" text,
	"poster_credit" text,
	"poster_licence" text,
	"wikipedia_urls" text,
	"source_urls" text,
	"status" text DEFAULT 'published' NOT NULL,
	"title_qid" text,
	"submitted_by" text,
	"submitted_by_email" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "titles" (
	"qid" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"original_title" text,
	"kind" text NOT NULL,
	"year" integer,
	"country" text,
	"poster_file" text,
	"sitelinks" integer DEFAULT 0 NOT NULL,
	"search_text" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE INDEX "locations_status_lat_lng_idx" ON "locations" USING btree ("status","lat","lng");--> statement-breakpoint
CREATE INDEX "locations_status_country_idx" ON "locations" USING btree ("status","country");--> statement-breakpoint
CREATE INDEX "locations_status_kind_idx" ON "locations" USING btree ("status","kind");--> statement-breakpoint
CREATE INDEX "locations_status_year_idx" ON "locations" USING btree ("status","year");--> statement-breakpoint
CREATE INDEX "locations_title_qid_idx" ON "locations" USING btree ("title_qid");--> statement-breakpoint
CREATE INDEX "locations_title_idx" ON "locations" USING btree ("title");--> statement-breakpoint
CREATE INDEX "locations_name_idx" ON "locations" USING btree ("name");--> statement-breakpoint
CREATE INDEX "titles_search_text_idx" ON "titles" USING btree ("search_text");--> statement-breakpoint
CREATE INDEX "titles_kind_idx" ON "titles" USING btree ("kind");