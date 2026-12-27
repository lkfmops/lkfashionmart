-- Trousers and T-shirt are primary storefront categories (header,
-- homepage and category routes link to them) but were missing from the
-- admin-selected footer categories. Append their live category ids
-- once, in that order; admin selection remains the source of truth.
UPDATE "storefront"."configuration" AS config
SET "footer_category_ids" =
  config."footer_category_ids" || to_jsonb(category."id"::text)
FROM "catalog"."category" AS category
WHERE category."slug" = 'trousers'
  AND category."is_active" = true
  AND NOT config."footer_category_ids" @> to_jsonb(category."id"::text);
--> statement-breakpoint
UPDATE "storefront"."configuration" AS config
SET "footer_category_ids" =
  config."footer_category_ids" || to_jsonb(category."id"::text)
FROM "catalog"."category" AS category
WHERE category."slug" = 't-shirt'
  AND category."is_active" = true
  AND NOT config."footer_category_ids" @> to_jsonb(category."id"::text);
