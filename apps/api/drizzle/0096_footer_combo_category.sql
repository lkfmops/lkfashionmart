-- Combo is a primary storefront category (breadcrumbs, homepage and
-- category route link to it) but was missing from the admin-selected
-- footer categories. Append the live Combo category id once; admin
-- selection remains the source of truth afterwards.
UPDATE "storefront"."configuration" AS config
SET "footer_category_ids" =
  config."footer_category_ids" || to_jsonb(category."id"::text)
FROM "catalog"."category" AS category
WHERE category."slug" = 'combo'
  AND category."is_active" = true
  AND NOT config."footer_category_ids" @> to_jsonb(category."id"::text);
