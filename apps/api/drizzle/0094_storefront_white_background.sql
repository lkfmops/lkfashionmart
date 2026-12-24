ALTER TABLE "storefront"."configuration" ALTER COLUMN "background_color" SET DEFAULT '#ffffff';--> statement-breakpoint
UPDATE "storefront"."configuration" SET "background_color" = '#ffffff' WHERE lower("background_color") IN ('#fafafa', '#fafafafa');
