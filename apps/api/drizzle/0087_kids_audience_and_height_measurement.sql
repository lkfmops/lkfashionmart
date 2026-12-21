-- Year-based kids sizing: allow a "kids" product audience and a "height"
-- (body height) size-guide measurement, so age labels such as
-- "4-5 Years" can be shown with the height they fit. Existing rows and
-- guides are unaffected; both changes only widen check constraints.
ALTER TABLE "catalog"."product"
  DROP CONSTRAINT "product_audience_check";
--> statement-breakpoint
ALTER TABLE "catalog"."product"
  ADD CONSTRAINT "product_audience_check"
  CHECK ("audience" is null or "audience" in ('men', 'women', 'unisex', 'kids'));
--> statement-breakpoint
ALTER TABLE "catalog"."size_guide_measurement"
  DROP CONSTRAINT "size_guide_measurement_key_check";
--> statement-breakpoint
ALTER TABLE "catalog"."size_guide_measurement"
  ADD CONSTRAINT "size_guide_measurement_key_check"
  CHECK ("key" in ('height', 'chest_width', 'body_length', 'shoulder_width', 'sleeve_length', 'waist', 'hip', 'inseam', 'outseam', 'rise', 'thigh', 'hem'));
