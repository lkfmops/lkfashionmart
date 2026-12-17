-- Run ONLY on the staging copy of Aaraj's database (never on Aaraj production),
-- as lkfashionmart_migrator, right after pg_restore.
--
-- Aaraj and LK Fashion Mart share the same tables, but three migrations seed
-- brand-specific data (0014, 0015, 0028), so their Drizzle hashes differ and
-- LKFM's migrate tool refuses the copy. This script converts the Aaraj copy so
-- it is indistinguishable from a database built by LKFM's own migrations:
--   * tariff versions AARAJ_DELIVERY_* -> LKFASHIONMART_DELIVERY_*
--   * quote policy AARAJ_QUOTE_VALIDITY_* -> LKFASHIONMART_QUOTE_VALIDITY_*
--   * Matamuhuri upazila location id d482a28c... -> e88d214a...
--   * geography snapshot checksums -> LKFM values
--   * storefront site_name default -> 'LK Fashion Mart'
--   * drizzle hashes for 0014/0015/0028 -> LKFM values
-- Fails and rolls back as a whole on any error.
BEGIN;

-- Drop the two brand CHECK constraints; re-added with LKFM's exact text below.
ALTER TABLE "delivery"."tariff" DROP CONSTRAINT "tariff_version_format_check";
ALTER TABLE "quote"."snapshot" DROP CONSTRAINT "snapshot_quote_policy_check";
-- Quote snapshots are immutable by trigger; lift it for the rename only.
ALTER TABLE "quote"."snapshot" DISABLE TRIGGER "quote_snapshot_immutable_row";

DO $$
DECLARE
  r record;
  readd text[] := '{}';
  stmt text;
  old_loc constant text := 'd482a28c-0c66-8b2a-8a75-e080ffa1b2be';
  new_loc constant text := 'e88d214a-93c1-8542-81cc-fbbcdca8343c';
BEGIN
  -- Temporarily drop every FK that points at delivery.tariff or geography.location.
  FOR r IN
    SELECT conrelid::regclass AS tbl, conname, pg_get_constraintdef(oid) AS def
    FROM pg_constraint
    WHERE contype = 'f'
      AND confrelid IN ('delivery.tariff'::regclass, 'geography.location'::regclass)
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
    readd := readd || format('ALTER TABLE %s ADD CONSTRAINT %I %s', r.tbl, r.conname, r.def);
  END LOOP;

  UPDATE delivery.tariff SET version = replace(version, 'AARAJ_DELIVERY_', 'LKFASHIONMART_DELIVERY_') WHERE version LIKE 'AARAJ\_DELIVERY\_%';
  UPDATE delivery.tariff_area SET tariff_version = replace(tariff_version, 'AARAJ_DELIVERY_', 'LKFASHIONMART_DELIVERY_') WHERE tariff_version LIKE 'AARAJ\_DELIVERY\_%';
  UPDATE delivery.tariff_district SET tariff_version = replace(tariff_version, 'AARAJ_DELIVERY_', 'LKFASHIONMART_DELIVERY_') WHERE tariff_version LIKE 'AARAJ\_DELIVERY\_%';
  UPDATE quote.snapshot SET delivery_tariff_version = replace(delivery_tariff_version, 'AARAJ_DELIVERY_', 'LKFASHIONMART_DELIVERY_') WHERE delivery_tariff_version LIKE 'AARAJ\_DELIVERY\_%';
  UPDATE quote.snapshot SET validity_policy_version = 'LKFASHIONMART_QUOTE_VALIDITY_2026_10_07_V1' WHERE validity_policy_version = 'AARAJ_QUOTE_VALIDITY_2026_10_07_V1';

  UPDATE geography.location SET id = new_loc WHERE id = old_loc;
  UPDATE geography.location SET parent_id = new_loc WHERE parent_id = old_loc;
  UPDATE delivery.tariff_area SET location_id = new_loc WHERE location_id = old_loc;
  UPDATE delivery.tariff_district SET district_id = new_loc WHERE district_id = old_loc;
  UPDATE quote.snapshot SET upazila_id = new_loc WHERE upazila_id = old_loc;

  FOREACH stmt IN ARRAY readd LOOP
    EXECUTE stmt;
  END LOOP;
END $$;

ALTER TABLE "quote"."snapshot" ENABLE TRIGGER "quote_snapshot_immutable_row";

ALTER TABLE "delivery"."tariff" ADD CONSTRAINT "tariff_version_format_check"
  CHECK ("delivery"."tariff"."version" ~ '^LKFASHIONMART_DELIVERY_[0-9]{4}_[0-9]{2}_[0-9]{2}_V[1-9][0-9]*$');
ALTER TABLE "quote"."snapshot" ADD CONSTRAINT "snapshot_quote_policy_check"
  CHECK ("quote"."snapshot"."validity_policy_version" = 'LKFASHIONMART_QUOTE_VALIDITY_2026_10_07_V1');

UPDATE geography.snapshot SET checksum_sha256 = '36224922977775618121d08d897f9b905cccc97967abda8d063901507b5ca178'
  WHERE version = 'BANGLADESH_NATIONAL_PORTAL_2026_10_07_V1' AND checksum_sha256 = '76b6718f6993aa0cc7672b1019fc69f2eda94cde0776eebf97b4409d44211af7';
UPDATE geography.snapshot SET checksum_sha256 = '82e84cd0e43365451ae48db39b6239dd42d1a170596a34106bcc23e5335d4731'
  WHERE version = 'BANGLADESH_GOVERNMENT_2026_10_08_V2' AND checksum_sha256 = 'f0d76cfba2e270e376896b9c9885b984f308b823bdaf7a5febf1127a712a6baf';

ALTER TABLE "storefront"."configuration" ALTER COLUMN "site_name" SET DEFAULT 'LK Fashion Mart';

-- Drizzle history: Aaraj hash -> LKFM hash (sha256 of each repo's .sql file).
UPDATE drizzle.__drizzle_migrations SET hash = 'dddf56bce248f5bc24a44531f2bfb6f57fce20b7ad3bee1b3e7a795160477fe2'
  WHERE created_at = 1791372920563 AND hash = 'd879b5a38485e7b824603ea3c594249d53ad422b37cce767ff051527b3b41fd1';
UPDATE drizzle.__drizzle_migrations SET hash = 'a5b7a5966abff39823a67ea8f912dbd025a25b73213f8add340714c9c8078212'
  WHERE created_at = 1791432585584 AND hash = 'f0b2351a5c36652b7e38c899b6248dd0996b60918fc90ebba5e73166aa078c25';
UPDATE drizzle.__drizzle_migrations SET hash = '7d581aebdc8a965517c9e0e15065ca46d93f03f1bd3426f567efd72bdb228ff4'
  WHERE created_at = 1792052745110 AND hash = '564f6bfb688ef8d6e6058f46c60f56f914e56b59b1a3fcd5cb9eccf8d308a7b2';

COMMIT;
