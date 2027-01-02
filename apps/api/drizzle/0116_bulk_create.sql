CREATE TABLE "catalog"."bulk_batch" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" text NOT NULL,
	"mode" text DEFAULT 'create' NOT NULL,
	"status" text DEFAULT 'committed' NOT NULL,
	"input_hash" text NOT NULL,
	"counts" jsonb NOT NULL,
	"created_product_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"summary" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bulk_batch_mode_check" CHECK ("catalog"."bulk_batch"."mode" in ('create')),
	CONSTRAINT "bulk_batch_status_check" CHECK ("catalog"."bulk_batch"."status" in ('committed', 'published', 'undone')),
	CONSTRAINT "bulk_batch_input_hash_check" CHECK ("catalog"."bulk_batch"."input_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "bulk_batch_actor_check" CHECK ("catalog"."bulk_batch"."actor_id" = btrim("catalog"."bulk_batch"."actor_id") and length("catalog"."bulk_batch"."actor_id") > 0)
);
--> statement-breakpoint
ALTER TABLE "catalog"."product" ADD COLUMN "design_code" text;--> statement-breakpoint
ALTER TABLE "catalog"."product" ADD COLUMN "colour_code" text;--> statement-breakpoint
CREATE UNIQUE INDEX "bulk_batch_input_hash_uidx" ON "catalog"."bulk_batch" USING btree ("input_hash");--> statement-breakpoint
CREATE INDEX "product_design_colour_idx" ON "catalog"."product" USING btree ("design_code","colour_code");--> statement-breakpoint
ALTER TABLE "catalog"."product" ADD CONSTRAINT "product_design_colour_code_check" CHECK (("catalog"."product"."design_code" is null or "catalog"."product"."design_code" ~ '^[A-Z0-9][A-Z0-9-]{0,31}$') and ("catalog"."product"."colour_code" is null or "catalog"."product"."colour_code" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'));