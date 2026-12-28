CREATE TABLE "catalog"."slug_redirect" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"old_slug" text NOT NULL,
	"product_id" uuid,
	"category_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "slug_redirect_kind_check" CHECK ("catalog"."slug_redirect"."kind" in ('product', 'category')),
	CONSTRAINT "slug_redirect_target_check" CHECK (("catalog"."slug_redirect"."kind" = 'product' and "catalog"."slug_redirect"."product_id" is not null and "catalog"."slug_redirect"."category_id" is null) or ("catalog"."slug_redirect"."kind" = 'category' and "catalog"."slug_redirect"."category_id" is not null and "catalog"."slug_redirect"."product_id" is null)),
	CONSTRAINT "slug_redirect_old_slug_format_check" CHECK ("catalog"."slug_redirect"."old_slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
--> statement-breakpoint
ALTER TABLE "catalog"."slug_redirect" ADD CONSTRAINT "slug_redirect_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "catalog"."product"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."slug_redirect" ADD CONSTRAINT "slug_redirect_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "catalog"."category"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "slug_redirect_kind_old_slug_uidx" ON "catalog"."slug_redirect" USING btree ("kind","old_slug");