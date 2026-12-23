ALTER TABLE "delivery"."tariff" ADD COLUMN "inside_dhaka_min_days" integer;--> statement-breakpoint
ALTER TABLE "delivery"."tariff" ADD COLUMN "inside_dhaka_max_days" integer;--> statement-breakpoint
ALTER TABLE "delivery"."tariff" ADD COLUMN "suburban_min_days" integer;--> statement-breakpoint
ALTER TABLE "delivery"."tariff" ADD COLUMN "suburban_max_days" integer;--> statement-breakpoint
ALTER TABLE "delivery"."tariff" ADD COLUMN "outside_dhaka_min_days" integer;--> statement-breakpoint
ALTER TABLE "delivery"."tariff" ADD COLUMN "outside_dhaka_max_days" integer;--> statement-breakpoint
ALTER TABLE "delivery"."tariff" ADD CONSTRAINT "tariff_zone_estimate_group_check" CHECK (("delivery"."tariff"."inside_dhaka_min_days" is null) = ("delivery"."tariff"."inside_dhaka_max_days" is null) and ("delivery"."tariff"."suburban_min_days" is null) = ("delivery"."tariff"."suburban_max_days" is null) and ("delivery"."tariff"."outside_dhaka_min_days" is null) = ("delivery"."tariff"."outside_dhaka_max_days" is null) and ("delivery"."tariff"."inside_dhaka_min_days" is null or ("delivery"."tariff"."inside_dhaka_min_days" between 0 and 30 and "delivery"."tariff"."inside_dhaka_max_days" between "delivery"."tariff"."inside_dhaka_min_days" and 30)) and ("delivery"."tariff"."suburban_min_days" is null or ("delivery"."tariff"."suburban_min_days" between 0 and 30 and "delivery"."tariff"."suburban_max_days" between "delivery"."tariff"."suburban_min_days" and 30)) and ("delivery"."tariff"."outside_dhaka_min_days" is null or ("delivery"."tariff"."outside_dhaka_min_days" between 0 and 30 and "delivery"."tariff"."outside_dhaka_max_days" between "delivery"."tariff"."outside_dhaka_min_days" and 30)));--> statement-breakpoint
-- Owner-confirmed 2026-12-23: inside Dhaka ৳80 in 1-2 days, outside Dhaka
-- ৳120 in 2-3 days. Suburban fee/timeframe stay as configured in admin.
-- Only zone-priced tariffs are touched; district pricing is left alone.
UPDATE "delivery"."tariff"
SET "inside_dhaka_fee_bdt" = 80,
    "outside_dhaka_fee_bdt" = 120,
    "inside_dhaka_min_days" = 1,
    "inside_dhaka_max_days" = 2,
    "outside_dhaka_min_days" = 2,
    "outside_dhaka_max_days" = 3
WHERE "inside_dhaka_fee_bdt" IS NOT NULL
  AND "suburban_fee_bdt" IS NOT NULL
  AND "outside_dhaka_fee_bdt" IS NOT NULL
  AND "geography_version" IS NOT NULL
  AND "effective_to" IS NULL;
