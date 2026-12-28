CREATE TABLE "catalog"."review_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"first_sent_at" timestamp with time zone,
	"reminder_sent_at" timestamp with time zone,
	"channel" text,
	"sent_by" text,
	"opted_out_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_request_channel_check" CHECK ("catalog"."review_request"."channel" is null or "catalog"."review_request"."channel" in ('whatsapp', 'messenger', 'sms', 'other')),
	CONSTRAINT "review_request_reminder_check" CHECK ("catalog"."review_request"."reminder_sent_at" is null or "catalog"."review_request"."first_sent_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "catalog"."review_setting" (
	"id" text PRIMARY KEY NOT NULL,
	"enabled" integer DEFAULT 1 NOT NULL,
	"due_days" integer DEFAULT 4 NOT NULL,
	"reminder_days" integer DEFAULT 7 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "review_setting_singleton_check" CHECK ("catalog"."review_setting"."id" = 'default'),
	CONSTRAINT "review_setting_values_check" CHECK ("catalog"."review_setting"."enabled" in (0, 1) and "catalog"."review_setting"."due_days" between 0 and 30 and "catalog"."review_setting"."reminder_days" between 1 and 30 and "catalog"."review_setting"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "orders"."order_header" ADD COLUMN "fulfillment_outcome_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "catalog"."review_request" ADD CONSTRAINT "review_request_order_id_order_header_id_fk" FOREIGN KEY ("order_id") REFERENCES "orders"."order_header"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."review_request" ADD CONSTRAINT "review_request_sent_by_user_id_fk" FOREIGN KEY ("sent_by") REFERENCES "identity"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."review_setting" ADD CONSTRAINT "review_setting_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "identity"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "review_request_order_uidx" ON "catalog"."review_request" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "review_request_due_idx" ON "catalog"."review_request" USING btree ("due_at");--> statement-breakpoint
UPDATE "orders"."order_header" SET "fulfillment_outcome_at" = "updated_at" WHERE "fulfillment_status" IN ('delivered', 'partially_delivered') AND "fulfillment_outcome_at" IS NULL;--> statement-breakpoint
INSERT INTO "catalog"."review_setting" ("id", "enabled", "due_days", "reminder_days", "version") VALUES ('default', 1, 4, 7, 1) ON CONFLICT ("id") DO NOTHING;
