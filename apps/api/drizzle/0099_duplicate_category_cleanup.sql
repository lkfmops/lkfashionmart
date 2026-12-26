-- Duplicate category cleanup (data-driven, no product loss).
--
-- Live taxonomy before this migration:
--   Pants > Trousers > Ramie Cotton   (all three list the same 5 trousers)
--   Jacket > Full Zipper Jacket / Plain Velvet Jacket (genuine subcategories)
--
-- "Pants" and "Trousers" are synonyms, so the Pants layer is the duplicate:
-- Trousers (the name already used in header nav, footer and featured
-- categories) becomes the root category, Ramie Cotton stays as its genuine
-- leaf subcategory holding the products, and Pants is deactivated rather
-- than deleted. /shop/categories/pants permanently redirects to
-- /shop/categories/trousers in the web app, so old links keep working.
-- Jacket and its two subcategories are distinct product types and stay;
-- only their display names are aligned with the product names
-- ("Full-Zip Jacket", "Ramie Cotton Trousers"). Slugs never change.
--
-- Every statement is guarded by slug/parent checks, so a database whose
-- taxonomy was already cleaned up in admin is left untouched. Products and
-- size guides assigned directly to Pants (none expected: products must use
-- a leaf category) are moved to Trousers, never deleted, and Pants is only
-- deactivated once nothing references it as an active parent/product/guide.
UPDATE "catalog"."category" AS trousers
SET "parent_id" = NULL,
    "edit_revision" = trousers."edit_revision" + 1,
    "updated_at" = now()
FROM "catalog"."category" AS pants
WHERE trousers."slug" = 'trousers'
  AND trousers."parent_id" = pants."id"
  AND pants."slug" = 'pants';--> statement-breakpoint
UPDATE "catalog"."product" AS product
SET "category_id" = trousers."id",
    "edit_revision" = product."edit_revision" + 1,
    "updated_at" = now()
FROM "catalog"."category" AS pants,
     "catalog"."category" AS trousers
WHERE product."category_id" = pants."id"
  AND pants."slug" = 'pants'
  AND trousers."slug" = 'trousers'
  AND trousers."is_active" = true;--> statement-breakpoint
UPDATE "catalog"."size_guide" AS guide
SET "category_id" = trousers."id",
    "edit_revision" = guide."edit_revision" + 1,
    "updated_at" = now()
FROM "catalog"."category" AS pants,
     "catalog"."category" AS trousers
WHERE guide."category_id" = pants."id"
  AND pants."slug" = 'pants'
  AND trousers."slug" = 'trousers'
  AND trousers."is_active" = true;--> statement-breakpoint
-- Storefront settings reference categories by id (header nav, footer and
-- homepage category lists). Point any Pants reference at Trousers, or drop
-- it when Trousers is already listed, so navigation never links to the
-- deactivated category and never shows Trousers twice.
UPDATE "storefront"."configuration" AS config
SET "footer_category_ids" = CASE
      WHEN config."footer_category_ids" @> to_jsonb(trousers."id"::text)
        THEN (
          SELECT coalesce(jsonb_agg(entry ORDER BY ordinality), '[]'::jsonb)
          FROM jsonb_array_elements(config."footer_category_ids")
            WITH ORDINALITY AS item(entry, ordinality)
          WHERE entry <> to_jsonb(pants."id"::text)
        )
      ELSE replace(
        config."footer_category_ids"::text,
        pants."id"::text,
        trousers."id"::text
      )::jsonb
    END,
    "homepage_category_ids" = CASE
      WHEN config."homepage_category_ids" @> to_jsonb(trousers."id"::text)
        THEN (
          SELECT coalesce(jsonb_agg(entry ORDER BY ordinality), '[]'::jsonb)
          FROM jsonb_array_elements(config."homepage_category_ids")
            WITH ORDINALITY AS item(entry, ordinality)
          WHERE entry <> to_jsonb(pants."id"::text)
        )
      ELSE replace(
        config."homepage_category_ids"::text,
        pants."id"::text,
        trousers."id"::text
      )::jsonb
    END,
    "header_navigation" = CASE
      WHEN config."header_navigation"::text LIKE '%' || trousers."id"::text || '%'
        THEN (
          SELECT coalesce(jsonb_agg(entry ORDER BY ordinality), '[]'::jsonb)
          FROM jsonb_array_elements(config."header_navigation")
            WITH ORDINALITY AS item(entry, ordinality)
          WHERE entry ->> 'categoryId' IS DISTINCT FROM pants."id"::text
        )
      ELSE replace(
        config."header_navigation"::text,
        pants."id"::text,
        trousers."id"::text
      )::jsonb
    END,
    "footer_links" = replace(
      config."footer_links"::text,
      '/shop/categories/pants',
      '/shop/categories/trousers'
    )::jsonb,
    "footer_link_groups" = replace(
      config."footer_link_groups"::text,
      '/shop/categories/pants',
      '/shop/categories/trousers'
    )::jsonb,
    "announcement_cta_url" = replace(
      config."announcement_cta_url",
      '/shop/categories/pants',
      '/shop/categories/trousers'
    )
FROM "catalog"."category" AS pants,
     "catalog"."category" AS trousers
WHERE pants."slug" = 'pants'
  AND trousers."slug" = 'trousers';--> statement-breakpoint
UPDATE "storefront"."banner"
SET "href" = replace(
  "href",
  '/shop/categories/pants',
  '/shop/categories/trousers'
)
WHERE "href" LIKE '%/shop/categories/pants%';--> statement-breakpoint
UPDATE "catalog"."category" AS pants
SET "is_active" = false,
    "edit_revision" = pants."edit_revision" + 1,
    "updated_at" = now()
WHERE pants."slug" = 'pants'
  AND pants."is_active" = true
  AND EXISTS (
    SELECT 1 FROM "catalog"."category" AS trousers
    WHERE trousers."slug" = 'trousers'
      AND trousers."is_active" = true
      AND trousers."parent_id" IS NULL
  )
  AND NOT EXISTS (
    SELECT 1 FROM "catalog"."category" AS child
    WHERE child."parent_id" = pants."id"
      AND child."is_active" = true
  )
  AND NOT EXISTS (
    SELECT 1 FROM "catalog"."product" AS product
    WHERE product."category_id" = pants."id"
  )
  AND NOT EXISTS (
    SELECT 1 FROM "catalog"."size_guide" AS guide
    WHERE guide."category_id" = pants."id"
  );--> statement-breakpoint
-- Display names aligned with the products they hold; slugs are unchanged,
-- so URLs, feeds and schema keep working and only read more clearly.
UPDATE "catalog"."category" AS ramie
SET "name" = 'Ramie Cotton Trousers',
    "edit_revision" = ramie."edit_revision" + 1,
    "updated_at" = now()
FROM "catalog"."category" AS trousers
WHERE ramie."slug" = 'ramie-cotton'
  AND ramie."name" = 'Ramie Cotton'
  AND ramie."parent_id" = trousers."id"
  AND trousers."slug" = 'trousers';--> statement-breakpoint
UPDATE "catalog"."category" AS zipper
SET "name" = 'Full-Zip Jacket',
    "edit_revision" = zipper."edit_revision" + 1,
    "updated_at" = now()
FROM "catalog"."category" AS jacket
WHERE zipper."slug" = 'full-zipper-jacket'
  AND zipper."name" = 'Full Zipper Jacket'
  AND zipper."parent_id" = jacket."id"
  AND jacket."slug" = 'jacket';
