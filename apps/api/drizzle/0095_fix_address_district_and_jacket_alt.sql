-- Showroom is in Narayanganj district, not Dhaka: correct the stored
-- admin address so footer, About/Contact/Delivery, FAQs and JSON-LD
-- (all read from storefront.configuration.business_address) agree with
-- the verified Google Business Profile. Only the known wrong string is
-- rewritten; any other admin-entered address is left untouched.
UPDATE "storefront"."configuration"
SET "business_address" = replace(
  "business_address",
  'Narayanganj - 1421, Dhaka',
  'Narayanganj 1421'
)
WHERE "business_address" LIKE '%Narayanganj - 1421, Dhaka%';--> statement-breakpoint
-- Full-Zip Jacket media carried a copied "Maroon quarter-zip fleece
-- pullover" alt on every colour sibling. Rewrite only that wrong alt,
-- deriving the product name from the catalog row itself so each
-- sibling's alt matches its own title.
UPDATE "catalog"."product_media" AS media
SET "alt_text" = product."name" || ' with a stand collar, gold-tone zipper, side pockets, and embroidered gold chest logo.'
FROM "catalog"."product" AS product
WHERE media."product_id" = product."id"
  AND product."slug" LIKE 'full-zip-jacket-%'
  AND media."alt_text" ILIKE '%quarter-zip%';
