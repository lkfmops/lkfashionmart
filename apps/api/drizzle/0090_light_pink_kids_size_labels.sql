-- Align the Light Pink Red Cherry baby girls set with the other five sets.
-- Its SKUs already follow the shared KID-AOP-PC-<size>Y pattern; only the
-- 4-5 and 5-6 size labels lacked "Years", which also pushed them to the end
-- of the size selector. Bump edit revisions first so an admin edit opened
-- before this deploy cannot silently revert the labels.
UPDATE "catalog"."product"
SET "edit_revision" = "edit_revision" + 1, "updated_at" = now()
WHERE "slug" = 'kidoz-girls-aop-two-piece-set-pink-cherry'
  AND EXISTS (
    SELECT 1 FROM "catalog"."product_variant" v
    WHERE v."product_id" = "catalog"."product"."id"
      AND (v."sku", v."size_label") IN (('KID-AOP-PC-4-5Y', '4-5'), ('KID-AOP-PC-5-6Y', '5-6'))
  );--> statement-breakpoint
UPDATE "catalog"."size_guide"
SET "edit_revision" = "edit_revision" + 1, "updated_at" = now()
WHERE "id" IN (
  SELECT p."size_guide_id" FROM "catalog"."product" p
  WHERE p."slug" = 'kidoz-girls-aop-two-piece-set-pink-cherry'
    AND p."size_guide_id" IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM "catalog"."size_guide_row" r
      WHERE r."guide_id" = p."size_guide_id"
        AND r."size_label" IN ('4-5', '5-6')
    )
);--> statement-breakpoint
UPDATE "catalog"."product_variant"
SET "size_label" = '4-5 Years', "updated_at" = now()
WHERE "sku" = 'KID-AOP-PC-4-5Y' AND "size_label" = '4-5';--> statement-breakpoint
UPDATE "catalog"."product_variant"
SET "size_label" = '5-6 Years', "updated_at" = now()
WHERE "sku" = 'KID-AOP-PC-5-6Y' AND "size_label" = '5-6';--> statement-breakpoint
-- The shared Kids (3-12 Years) guide carried duplicate '4-5'/'5-6' rows only
-- to satisfy publish validation for those two variants. Remove each duplicate
-- only where the matching "Years" row exists; measurements cascade.
DELETE FROM "catalog"."size_guide_row" r
USING "catalog"."product" p
WHERE p."slug" = 'kidoz-girls-aop-two-piece-set-pink-cherry'
  AND r."guide_id" = p."size_guide_id"
  AND r."size_label" IN ('4-5', '5-6')
  AND EXISTS (
    SELECT 1 FROM "catalog"."size_guide_row" y
    WHERE y."guide_id" = r."guide_id"
      AND y."size_label" = r."size_label" || ' Years'
  );
