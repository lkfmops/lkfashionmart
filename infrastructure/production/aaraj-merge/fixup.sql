-- Run ONLY on the staging copy of Aaraj's database (never on Aaraj production).
-- Aaraj and LK Fashion Mart share the same schema (migrations 0000-0081, same
-- journal), except for two brand-specific CHECK constraints from 0014 and the
-- storefront defaults from 0028. Widen the constraints so that LKFM code can
-- write its own values while existing Aaraj history stays valid.
BEGIN;

ALTER TABLE "delivery"."tariff" DROP CONSTRAINT "tariff_version_format_check";
ALTER TABLE "delivery"."tariff" ADD CONSTRAINT "tariff_version_format_check"
  CHECK ("version" ~ '^(AARAJ|LKFASHIONMART)_DELIVERY_[0-9]{4}_[0-9]{2}_[0-9]{2}_V[1-9][0-9]*$');

ALTER TABLE "quote"."snapshot" DROP CONSTRAINT "snapshot_quote_policy_check";
ALTER TABLE "quote"."snapshot" ADD CONSTRAINT "snapshot_quote_policy_check"
  CHECK ("validity_policy_version" IN (
    'AARAJ_QUOTE_VALIDITY_2026_10_07_V1',
    'LKFASHIONMART_QUOTE_VALIDITY_2026_10_07_V1'));

ALTER TABLE "storefront"."configuration" ALTER COLUMN "site_name" SET DEFAULT 'LK Fashion Mart';

COMMIT;
