CREATE TABLE "catalog"."product_review" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"order_line_id" uuid NOT NULL,
	"rating" integer NOT NULL,
	"comment" text NOT NULL,
	"author_name" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"merchant_reply" text,
	"merchant_replied_at" timestamp with time zone,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	"moderated_at" timestamp with time zone,
	"moderated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_review_rating_check" CHECK ("catalog"."product_review"."rating" between 1 and 5),
	CONSTRAINT "product_review_status_check" CHECK ("catalog"."product_review"."status" in ('pending', 'approved', 'rejected', 'spam')),
	CONSTRAINT "product_review_comment_check" CHECK ("catalog"."product_review"."comment" = btrim("catalog"."product_review"."comment") and length("catalog"."product_review"."comment") between 3 and 2000),
	CONSTRAINT "product_review_author_check" CHECK ("catalog"."product_review"."author_name" = btrim("catalog"."product_review"."author_name") and length("catalog"."product_review"."author_name") between 1 and 80),
	CONSTRAINT "product_review_reply_check" CHECK (("catalog"."product_review"."merchant_reply" is null and "catalog"."product_review"."merchant_replied_at" is null) or ("catalog"."product_review"."merchant_reply" is not null and "catalog"."product_review"."merchant_reply" = btrim("catalog"."product_review"."merchant_reply") and length("catalog"."product_review"."merchant_reply") between 1 and 2000 and "catalog"."product_review"."merchant_replied_at" is not null)),
	CONSTRAINT "product_review_published_check" CHECK (("catalog"."product_review"."status" = 'approved' and "catalog"."product_review"."published_at" is not null) or ("catalog"."product_review"."status" <> 'approved' and "catalog"."product_review"."published_at" is null))
);
--> statement-breakpoint
ALTER TABLE "catalog"."product_review" ADD CONSTRAINT "product_review_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "catalog"."product"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_review" ADD CONSTRAINT "product_review_variant_id_product_variant_id_fk" FOREIGN KEY ("variant_id") REFERENCES "catalog"."product_variant"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_review" ADD CONSTRAINT "product_review_order_id_order_header_id_fk" FOREIGN KEY ("order_id") REFERENCES "orders"."order_header"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_review" ADD CONSTRAINT "product_review_order_line_id_order_line_id_fk" FOREIGN KEY ("order_line_id") REFERENCES "orders"."order_line"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_review" ADD CONSTRAINT "product_review_moderated_by_user_id_fk" FOREIGN KEY ("moderated_by") REFERENCES "identity"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "product_review_order_line_uidx" ON "catalog"."product_review" USING btree ("order_line_id");--> statement-breakpoint
CREATE INDEX "product_review_product_status_idx" ON "catalog"."product_review" USING btree ("product_id","status","published_at");--> statement-breakpoint
CREATE INDEX "product_review_status_submitted_idx" ON "catalog"."product_review" USING btree ("status","submitted_at");
