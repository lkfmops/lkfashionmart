# Merge Aaraj into LK Fashion Mart

LK Fashion Mart replaces Aaraj (aarajbd.com). Both stores run the same code and
the same tables (Drizzle migrations 0000-0081; migrations 0014, 0015 and 0028 seed brand-specific data, so their hashes differ), and LKFM's
production database has no catalog, inventory or order data yet. The merge
therefore moves Aaraj's whole database under LKFM and redirects aarajbd.com.

Server facts (17 Dec 2026):
- Aaraj: host pm2 (`aaraj-pm2.service`), host PostgreSQL 16, DB `aaraj_production`,
  config in `/etc/sites/aaraj`, R2 bucket `aaraj-media` (own Cloudflare account).
- LKFM: Docker Compose (`lkfashionmart-*`), Postgres 16 container, DB
  `lkfashionmart_production`, config in `/etc/sites/lkfashionmart`, R2 bucket
  `lkfashionmart-media` (different Cloudflare account).
- Both use `ORDER_PII_ENCRYPTION_KEY`, with different values.

## Differences handled here
- `fixup.sql` converts the Aaraj copy into exactly what LKFM's migrations
  produce: tariff and quote-policy names, the Matamuhuri upazila location id,
  geography snapshot checksums, the storefront default name, and the Drizzle
  hashes of 0014/0015/0028. Without it LKFM's migrate tool refuses the copy.
- Storefront branding (`storefront.*`) comes from LKFM, not Aaraj.
- LKFM's own superadmin account is carried over if its email is not already an
  Aaraj user.
- LKFM must run with Aaraj's `ORDER_PII_ENCRYPTION_KEY`, or the 291 Aaraj orders'
  encrypted fields and Pathao tokens cannot be decrypted. LKFM has no encrypted
  data of its own yet, so nothing is lost by switching.
- Product images: objects in `aaraj-media` must be copied into
  `lkfashionmart-media` with the same object keys (the DB stores keys, not bucket
  names).

## Staging (no effect on either live site)
1. Back up both DBs (`pg_dump -Fc`). Done: `/root/backups/aaraj-lkfm-merge-20261217-0721/`.
2. In the LKFM Postgres container create `lkfm_staging` owned by
   `lkfashionmart_migrator`, grant CONNECT to `lkfashionmart_runtime`.
3. `pg_restore --no-owner --no-acl --role=lkfashionmart_migrator -d lkfm_staging aaraj_production.dump`.
4. Run `fixup.sql` on `lkfm_staging`.
5. Replace `storefront.*` rows with LKFM's (data-only dump of the `storefront`
   schema from `lkfashionmart_production`).
6. Reconcile runtime grants: run the compose `migrate` tool with
   `POSTGRES_DB=lkfm_staging` (no migrations pending; it re-applies grants).
7. Run `verify.sql` against `aaraj_production` and `lkfm_staging`; counts must match.

## Cutover (only after explicit approval)
1. Put Aaraj in maintenance (stop taking orders), take a final Aaraj dump.
2. Repeat staging steps 2-7 into a fresh DB, then swap it in as
   `lkfashionmart_production` (keep the old one renamed for rollback).
3. Set LKFM's `ORDER_PII_ENCRYPTION_KEY` to Aaraj's value; reconfigure Pathao
   credentials and webhook URL for lkfashionmart.com; restart LKFM api.
4. Sync `aaraj-media` -> `lkfashionmart-media`.
5. Replace the Aaraj nginx vhost with `aarajbd.conf.template`; stop `aaraj-pm2`
   and disable the Aaraj briefing timer. Keep `aaraj_production` untouched for
   rollback.
