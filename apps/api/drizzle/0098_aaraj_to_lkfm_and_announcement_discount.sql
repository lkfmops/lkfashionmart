-- Owner decision: AARAJ is not an LKFM customer-facing brand. Replace
-- every remaining whole-word AARAJ mention in stored customer copy
-- (product name/description/document, fabric, care, fit, media alt
-- text, category name, banner alt text, announcement) with LKFM, so
-- the PDP, meta and the Google/Meta/TikTok feeds stop advertising
-- another brand. SKUs and slugs are identifiers, not copy, and are
-- deliberately untouched. Migration 0097 left emblem sentences in
-- place pending owner confirmation; this supersedes that.
UPDATE "catalog"."product"
SET "name" = regexp_replace("name", '\yAARAJ\y', 'LKFM', 'gi'),
    "description" = regexp_replace(
      "description",
      '\yAARAJ\y',
      'LKFM',
      'gi'
    ),
    "description_document" = regexp_replace(
      "description_document"::text,
      '\yAARAJ\y',
      'LKFM',
      'gi'
    )::jsonb,
    "fit" = regexp_replace("fit", '\yAARAJ\y', 'LKFM', 'gi'),
    "fabric_composition" = regexp_replace(
      "fabric_composition",
      '\yAARAJ\y',
      'LKFM',
      'gi'
    ),
    "care_instructions" = regexp_replace(
      "care_instructions",
      '\yAARAJ\y',
      'LKFM',
      'gi'
    )
WHERE "name" ~* '\yAARAJ\y'
   OR "description" ~* '\yAARAJ\y'
   OR "description_document"::text ~* '\yAARAJ\y'
   OR "fit" ~* '\yAARAJ\y'
   OR "fabric_composition" ~* '\yAARAJ\y'
   OR "care_instructions" ~* '\yAARAJ\y';--> statement-breakpoint
UPDATE "catalog"."product_media"
SET "alt_text" = regexp_replace("alt_text", '\yAARAJ\y', 'LKFM', 'gi')
WHERE "alt_text" ~* '\yAARAJ\y';--> statement-breakpoint
UPDATE "catalog"."category"
SET "name" = regexp_replace("name", '\yAARAJ\y', 'LKFM', 'gi')
WHERE "name" ~* '\yAARAJ\y';--> statement-breakpoint
UPDATE "storefront"."banner"
SET "alt_text" = regexp_replace("alt_text", '\yAARAJ\y', 'LKFM', 'gi')
WHERE "alt_text" ~* '\yAARAJ\y';--> statement-breakpoint
UPDATE "storefront"."configuration"
SET "announcement_text" = regexp_replace(
      "announcement_text",
      '\yAARAJ\y',
      'LKFM',
      'gi'
    ),
    "announcement_cta_label" = regexp_replace(
      "announcement_cta_label",
      '\yAARAJ\y',
      'LKFM',
      'gi'
    )
WHERE "announcement_text" ~* '\yAARAJ\y'
   OR "announcement_cta_label" ~* '\yAARAJ\y';--> statement-breakpoint
-- Announcement discount claim: derive it from live catalog prices
-- instead of a hand-typed number. The largest published discount
-- (active variants and combos, compare-at vs selling price) is
-- rounded to a whole percent and written into an existing
-- "up to NN%" announcement only; any other announcement text is
-- left exactly as admin entered it.
WITH "discounts" AS (
  SELECT
    ("variant"."compare_at_price_bdt" - "variant"."price_bdt")::numeric
      / "variant"."compare_at_price_bdt" AS "ratio"
  FROM "catalog"."product_variant" AS "variant"
  JOIN "catalog"."product" AS "product"
    ON "product"."id" = "variant"."product_id"
  WHERE "product"."is_published" = true
    AND "variant"."is_active" = true
    AND "variant"."price_bdt" > 0
    AND "variant"."compare_at_price_bdt" > "variant"."price_bdt"
  UNION ALL
  SELECT
    ("combo"."compare_at_price_bdt" - "combo"."price_bdt")::numeric
      / "combo"."compare_at_price_bdt" AS "ratio"
  FROM "catalog"."combo" AS "combo"
  JOIN "catalog"."product" AS "product"
    ON "product"."id" = "combo"."product_id"
  WHERE "product"."is_published" = true
    AND "combo"."price_bdt" > 0
    AND "combo"."compare_at_price_bdt" > "combo"."price_bdt"
),
"best" AS (
  SELECT round(max("ratio") * 100)::integer AS "percent"
  FROM "discounts"
)
UPDATE "storefront"."configuration" AS "config"
SET "announcement_text" = regexp_replace(
  "config"."announcement_text",
  '(up to )[0-9]+%',
  '\1' || "best"."percent"::text || '%',
  'i'
)
FROM "best"
WHERE "best"."percent" > 0
  AND "config"."announcement_text" ~* 'up to [0-9]+%';
