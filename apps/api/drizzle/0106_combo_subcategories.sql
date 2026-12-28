-- Combo sections on /shop/categories/combo (Kids Combos, Henley
-- Full-sleeve T-shirt Combos, Sweatshirt & Jacket Combos) were only
-- client-side headings with no direct route, so ads/SEO could not land
-- on a subcategory. Give each section a real subcategory: a
-- combo_products virtual collection scoped by its manual parent
-- (kids / t-shirt / jacket), resolved in catalog.service. Names match
-- the live section headings; no product assignment changes.
INSERT INTO "catalog"."category" ("name", "slug", "parent_id", "membership_rule")
SELECT 'Kids Combos', 'kids-combos', parent."id", 'combo_products'
FROM "catalog"."category" AS parent
WHERE parent."slug" = 'kids' AND parent."is_active" = true
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
INSERT INTO "catalog"."category" ("name", "slug", "parent_id", "membership_rule")
SELECT 'Henley Full-sleeve T-shirt Combos', 'henley-full-sleeve-t-shirt-combos', parent."id", 'combo_products'
FROM "catalog"."category" AS parent
WHERE parent."slug" = 't-shirt' AND parent."is_active" = true
ON CONFLICT ("slug") DO NOTHING;
--> statement-breakpoint
INSERT INTO "catalog"."category" ("name", "slug", "parent_id", "membership_rule")
SELECT 'Sweatshirt & Jacket Combos', 'sweatshirt-jacket-combos', parent."id", 'combo_products'
FROM "catalog"."category" AS parent
WHERE parent."slug" = 'jacket' AND parent."is_active" = true
ON CONFLICT ("slug") DO NOTHING;
