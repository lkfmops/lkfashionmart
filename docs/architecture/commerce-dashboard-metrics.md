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
- For orders awaiting dispatch or dispatched, the active Pathao booking supplies pickup, transit, delivery and return progress. Staff outcomes take priority. A booking alone does not establish pickup. The stock review count includes held reservations on full and partial deliveries and returns.
- Order value uses current COD due plus advances less return refunds, dated by order creation. It excludes cancellations, failed deliveries, returns and parcels returning to the merchant. Top products use the same filter and saved line quantities. Partial deliveries use the saved order amounts until staff confirm accepted items.
- Pathao collections use the latest verified full or partial delivery amount per active booking, dated by provider time with receipt time as fallback. Deduplication precedes date filtering. Paid notifications and return fees are excluded.
- Net recorded payments use COD reconciliation changes plus advances less refunds by event date, excluding exchange credits. Corrections can make totals negative. Courier reports can overlap recorded payments. Neither proves merchant settlement.
- The overview never changes stock, fulfillment, payments or staff attribution.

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
