ALTER TABLE "whatsapp"."account" ALTER COLUMN "is_coexistence" SET DEFAULT true;--> statement-breakpoint
ALTER TABLE "whatsapp"."conversation" ALTER COLUMN "unread_count" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "catalog"."product" ADD COLUMN "fabric_gsm" integer;--> statement-breakpoint
ALTER TABLE "catalog"."product" ADD CONSTRAINT "product_fabric_gsm_check" CHECK ("catalog"."product"."fabric_gsm" is null or "catalog"."product"."fabric_gsm" > 0);