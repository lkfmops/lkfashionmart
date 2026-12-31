ALTER TABLE "storefront"."configuration" DROP CONSTRAINT "configuration_announcement_theme_check";--> statement-breakpoint
ALTER TABLE "storefront"."configuration" ALTER COLUMN "brand_color" SET DEFAULT '#9472b4';--> statement-breakpoint
UPDATE "storefront"."configuration" SET "brand_color" = '#9472b4' WHERE lower("brand_color") = '#7b2220';--> statement-breakpoint
UPDATE "storefront"."configuration" SET "announcement_theme" = 'purple' WHERE "announcement_theme" = 'burgundy';--> statement-breakpoint
ALTER TABLE "storefront"."configuration" ADD CONSTRAINT "configuration_announcement_theme_check" CHECK ("storefront"."configuration"."announcement_theme" in ('black', 'purple', 'white'));
