# Commerce dashboard metrics

The admin overview uses LK Fashion Mart's order database and audit log. The selected
period is a Bangladesh calendar period (Asia/Dhaka), including today and the
previous 6, 29, or 89 calendar days. Current operations counts are live and do
not use the selected period.

The web overview reads `GET /api/v1/dashboard/overview?range=30d`. The endpoint
is owned by a standalone API dashboard module; it is read-only and checks the
`orders.manage` permission. Range is optional and defaults to `30d`; supported
values are `7d`, `30d`, and `90d`. Responses are not cached.

## Counting rules

- Orders placed include cancellations and staff entries. The staff count can overlap cancellations. Storefront purchase events use merchandise value, with shipping separate, and omit staff orders.
- For orders awaiting dispatch or dispatched, the active Pathao booking supplies pickup, transit, delivery and return progress. Staff outcomes take priority. A booking alone does not establish pickup. A courier hold after pickup stays in delivery; a pickup hold stays awaiting dispatch. The stock review count includes held reservations on full and partial deliveries and returns.
- Order value uses current COD due plus advances less return refunds, dated by order creation. It excludes cancellations, failed deliveries, returns and parcels returning to the merchant. A returned order counts once COD is recorded, because the customer kept and paid for something. Top products use the same filter and saved line quantities, grouped by variant ID and labeled using the latest eligible order snapshot in the period. Two different variants can have the same displayed name and options. Partial deliveries use the saved order amounts until staff confirm accepted items; their ordered quantities do not necessarily equal delivered quantities.
- Pathao collections sum the latest available amount from verified full or partial delivery updates per active booking, dated by provider time with receipt time as fallback. Deduplication precedes date filtering. A verified update's booking and status are checked; its amount is not independently reconciled against settlement. A delivery update still counts when Pathao has already moved the parcel on to paid. COD discrepancies include orders whose verified courier amount differs from the amount staff recorded. Missing amounts, pending/unverified updates, paid notifications and return fees are excluded. A zero total can therefore mean that no usable amounts were reported, not that Pathao collected nothing. Courier totals can be incomplete.
- Net recorded payments use COD reconciliation changes dated by audit event plus currently retained advance records less currently retained refund records, dated by payment creation, excluding exchange credits. Removing an advance or refund record changes its original reporting period; it is not counted as a payment or refund on the removal date. Corrections can make totals negative. Courier reports can overlap recorded payments. Neither proves merchant settlement or independently establishes when money moved.
- If a COD reconciliation record in the selected period has an invalid current or previous amount, the overview is unavailable and the API logs an aggregate integrity error rather than silently treating the record as zero. Investigate the source record; do not edit append-only audit events to make the dashboard load.
- Decimal Pathao totals are returned only when the exact PostgreSQL decimal survives conversion to the API's JSON number and can be displayed without rounding. Otherwise the overview is unavailable. Whole-taka order and payment amounts remain unchanged.
- The overview never changes stock, fulfillment, payments or staff attribution.

## Reporting API

`/api/v1/reporting/*` is read-only and needs no login. Clients send
`Authorization: Bearer <token>`, where the token has at least 32 characters.
Save only its lowercase SHA-256 hash, as the GitHub Environment secret
`REPORTING_SERVICE_TOKEN_SHA256`; leave it unset to keep the API closed.

- Average order value divides order value by the orders counted in it, so
  cancelled and returned orders are in neither.
- Confirmation rate covers customer orders only. Staff orders start confirmed.
- The discount total for partly accepted orders is the discount on the items the
  customer kept.
- Orders are listed oldest first. `updatedAt` includes courier updates.

## Daily briefing

The [daily Telegram briefing](lkfashionmart-production-hosting.md#daily-telegram-briefing)
reports two counts from one read-only snapshot:

- **Orders placed today:** orders created from Dhaka midnight to the report
  time, including later cancellations.
- **Today’s orders still awaiting Pathao booking:** orders from that same window
  that are `confirmed` and `awaiting_dispatch`, with no Pathao booking claim and
  no booking other than a `cancelled` one. Uncertain booking attempts are
  excluded. Unbooked orders from earlier days are not counted.

The second count does not mean a parcel is ready or safe to book. Resetting a
booking changes only LK Fashion Mart's record, so the order is counted again even if the
old parcel still exists at Pathao. Check Pathao before booking it again. Orders
planned for another courier are also counted until they are dispatched, and
Pathao can still reject invalid recipient details.

## Metric dictionary (locked definitions)

| Term                    | Definition                                                                  | Source                        |
| ----------------------- | --------------------------------------------------------------------------- | ----------------------------- |
| Placed                  | Order created, including later cancellations and staff entries              | `order_header.created_at`     |
| Confirmed               | Customer/staff confirmation recorded; staff orders start confirmed          | `confirmed_at`, status        |
| Booked                  | Courier booking claim exists; a booking alone does not prove pickup         | Pathao booking                |
| Dispatched              | Parcel left the shop, staff-recorded or verified provider pickup-or-later   | `dispatched_at`               |
| Delivered accepted      | Full delivery, or partial delivery with staff-confirmed accepted items      | fulfillment outcome           |
| Collected               | COD amount recorded by staff reconciliation                                 | `collection_status=collected` |
| Remitted                | Courier settlement received for a consignment; not yet modelled as a ledger | settlement record (gap)       |
| Bank received           | Settlement matched to a bank credit; not yet modelled                       | bank record (gap)             |
| Confirmation rate       | Confirmed customer orders / placed customer orders in cohort                | reporting API                 |
| Delivery rate           | Delivered accepted / dispatched in cohort; partial counted separately       | dashboard operations          |
| Collection completeness | Orders with a resolved collection outcome / delivered accepted              | collection status             |

Cohort periods date orders by creation (Asia/Dhaka). Cash periods date money by
the audit/payment event. Never mix the two in one rate, and never report a
Meta/GA4 purchase (COD order created) as collected revenue.

## Held-stock age, exception queue and COD collection ageing

Live operations also show three ageing rows in 0–24h, 24–48h and over-48h
buckets. Held stock counts reservations still in `held` state, aged from
reservation creation. COD discrepancy ageing starts at the latest staff COD
reconciliation audit event, or the order's last update when only the courier
amount disagrees. Delivered-but-uncollected ageing starts at the verified
Pathao delivery update, else dispatch, else order creation. Buckets describe
age only; they are not a promised service level.

`GET /api/v1/dashboard/exceptions?limit=50` (same `orders.manage` permission,
read-only, no-store) returns one oldest-first queue derived from existing
records, with full per-kind counts even when the item list is truncated:
Pathao webhook issues needing review or unmatched, order holds, courier
holds, parcels returning, confirmed orders still awaiting dispatch over 48
hours after confirmation, stock still held after a delivery/return outcome,
COD discrepancies, and delivered orders whose COD is not yet recorded as
collected. The admin Delivery issues page renders this queue above the
existing webhook review; each row links to the order (or the webhook review)
where staff already resolve that state. The queue itself edits nothing.

This is deliberately not a COD settlement ledger. Delivered, collected,
remitted and bank-received are separate money states, and only the first two
exist today (fulfilment outcome and staff collection reconciliation). The
next PR should add an append-only `collection_events` table and manual admin
entry with event type (`delivered`, `collected`, `remitted`,
`bank_received`), amount, order/consignment reference, idempotency key,
actor and audit trail, then age unremitted and unbanked balances from it. No
remitted or bank-received figure should be shown until that record exists.
