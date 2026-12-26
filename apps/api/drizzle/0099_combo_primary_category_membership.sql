-- Combo membership model: one canonical product with a real primary
-- category (Kids, T-shirt, Jacket, ...). A combo also appears in every
-- component product's category and in a virtual combo collection.
-- The existing Combo category becomes that virtual collection; it is no
-- longer any product's primary category.
ALTER TABLE "catalog"."category"
  ADD COLUMN "membership_rule" text DEFAULT 'manual' NOT NULL;
--> statement-breakpoint
ALTER TABLE "catalog"."category"
  ADD CONSTRAINT "category_membership_rule_check"
  CHECK ("membership_rule" in ('manual', 'combo_products'));
--> statement-breakpoint
UPDATE "catalog"."category"
SET "membership_rule" = 'combo_products'
WHERE "slug" = 'combo';
--> statement-breakpoint
-- Combos whose primary category is the virtual collection move to the
-- primary category of their first component product (component order),
-- so breadcrumb, size guide and feed category describe the product
-- itself. Combos already on a real primary category are untouched.
UPDATE "catalog"."product" AS combo
SET "category_id" = first_component."category_id"
FROM (
  SELECT DISTINCT ON (component."combo_product_id")
    component."combo_product_id",
    component_product."category_id"
  FROM "catalog"."combo_component" AS component
  JOIN "catalog"."product" AS component_product
    ON component_product."id" = component."product_id"
  JOIN "catalog"."category" AS component_category
    ON component_category."id" = component_product."category_id"
    AND component_category."membership_rule" = 'manual'
  ORDER BY
    component."combo_product_id",
    component."sort_order",
    component."id"
) AS first_component
WHERE combo."id" = first_component."combo_product_id"
  AND combo."product_type" = 'combo'
  AND combo."category_id" IN (
    SELECT "id" FROM "catalog"."category"
    WHERE "membership_rule" = 'combo_products'
  );
--> statement-breakpoint
-- A combo with no size guide inherits its first component's guide, which
-- matches the new primary category; an assigned guide is never replaced.
UPDATE "catalog"."product" AS combo
SET "size_guide_id" = first_component."size_guide_id"
FROM (
  SELECT DISTINCT ON (component."combo_product_id")
    component."combo_product_id",
    component_product."size_guide_id"
  FROM "catalog"."combo_component" AS component
  JOIN "catalog"."product" AS component_product
    ON component_product."id" = component."product_id"
  WHERE component_product."size_guide_id" IS NOT NULL
  ORDER BY
    component."combo_product_id",
    component."sort_order",
    component."id"
) AS first_component
WHERE combo."id" = first_component."combo_product_id"
  AND combo."product_type" = 'combo'
  AND combo."size_guide_id" IS NULL
  AND EXISTS (
    WITH RECURSIVE ancestors AS (
      SELECT "id", "parent_id" FROM "catalog"."category"
      WHERE "id" = combo."category_id"
      UNION ALL
      SELECT category."id", category."parent_id"
      FROM "catalog"."category" AS category
      JOIN ancestors ON category."id" = ancestors."parent_id"
    )
    SELECT 1
    FROM "catalog"."size_guide" AS guide
    JOIN ancestors ON ancestors."id" = guide."category_id"
    WHERE guide."id" = first_component."size_guide_id"
  );
