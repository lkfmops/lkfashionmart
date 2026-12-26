-- Regular Basic T-Shirt: every variant is out of stock in catalog data,
-- but the description claimed size L was available. Remove the stale
-- availability sentence (both plain text and the description document)
-- so copy cannot contradict live stock again; stock itself is admin
-- data and is not invented here.
UPDATE "catalog"."product"
SET "description" = replace(
      "description",
      ' Size L is available now; M, XL, and XXL are currently out of stock.',
      ''
    ),
    "description_document" = replace(
      "description_document"::text,
      ' Size L is available now; M, XL, and XXL are currently out of stock.',
      ''
    )::jsonb
WHERE "slug" = 'regular-basic-t-shirt'
  AND "description" LIKE '%Size L is available now%';--> statement-breakpoint
-- AARAJ remnants in LKFM product copy: replace brand-name mentions that
-- are not describing the physical chest emblem. Emblem sentences are
-- deliberately left untouched (the garment may really carry that
-- emblem) and flagged for owner confirmation instead of rewritten.
UPDATE "catalog"."product"
SET "description" = replace(
      replace(
        "description",
        'Signature AARAJ Branding',
        'Signature Branding'
      ),
      'AARAJ Winterwear Products',
      'Winterwear Products'
    ),
    "description_document" = replace(
      replace(
        "description_document"::text,
        'Signature AARAJ Branding',
        'Signature Branding'
      ),
      'AARAJ Winterwear Products',
      'Winterwear Products'
    )::jsonb
WHERE "description" LIKE '%Signature AARAJ Branding%'
   OR "description" LIKE '%AARAJ Winterwear Products%';
