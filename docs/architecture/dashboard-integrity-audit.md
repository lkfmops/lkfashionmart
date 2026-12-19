# Dashboard integrity audit

This review covers the admin overview, its PostgreSQL queries, payment and COD
records, Pathao observations, reporting periods, and the Aaraj-to-LKFM migration
documentation. The tests use disposable local databases; production data and
Pathao settlement records were not inspected. A passing test does not establish
that the live business totals are correct.

## Confirmed defects addressed in this branch

1. Pathao accepts decimal `collected_amount` values, but the overview previously
   required an integer and returned HTTP 503 for a valid fractional delivery.
   The API now preserves decimals that can be represented and displayed without
   rounding. Unrepresentable amounts fail closed rather than being rounded.
2. A COD reconciliation with malformed amount metadata was silently included as
   a zero change. An invalid amount or missing previous-amount field in the
   selected period now makes the overview unavailable and logs the number of
   affected events. An explicit `null` previous amount remains valid for a
   first reconciliation. This protects against false totals but can make the
   dashboard unavailable if historical data is malformed: run the preflight
   below before rollout and investigate any affected records.
3. Top products were grouped by display name, color and size. A rename could
   split one variant, while two different variants with matching labels could
   be merged. Ranking now groups by variant ID and uses the latest eligible
   snapshot in the reporting period. Different variants may still look alike;
   the current table does not display a SKU or a unique variant identifier.
4. The payment card added individually safe integers with JavaScript number
   arithmetic, which could round an intermediate sum or an out-of-range result.
   The calculation now uses integer arithmetic, and an unrepresentable final
   amount is rejected instead of displayed.
5. The page did not clearly distinguish the selected reporting period from
   all-time live queues, and called ordered quantities simply “Units.” The
   labels now disclose these scopes, current-state order value, partial delivery
   limitations, and incomplete courier reporting.
6. The orders and action counts initially displayed zero and relied on an
   animation to reach their actual values. Both are now rendered as their actual
   values, without count-up animation. With JavaScript disabled, Next's streamed
   dashboard remains on its loading state; a functional no-JavaScript dashboard
   is not currently supported.
7. The existing payment-record correction button immediately removed a record,
   without asking for a reason. The interface now explains the effect, requires
   confirmation and a reason, and the API validates the reason and saves it in
   the append-only audit event. Removing a mistaken record does not move money
   or issue a refund. Earlier removals may not have a recorded reason.

## Financial interpretation and outstanding decisions

- **Orders placed** counts orders created within the Bangladesh calendar period,
  including cancelled and staff-created orders. **Needs action** is a current,
  all-time count of `pending`, `no_answer`, and `on_hold` orders. It is not a
  subset of the selected period. The live queues are current, all-time views.
  The dashboard counts order rows; the largest order reference is not an order
  count and gaps in reference numbers alone do not prove missing orders.
- **Order value** is based on orders created in the period and their _current_
  order amounts and fulfillment state. Later cancellations, returns, order
  edits, and refund corrections can change earlier reporting periods. It is not
  cash received, settled revenue, or a frozen accounting ledger.
- **Net recorded payments** uses COD reconciliation changes by audit-event date,
  plus advance payment records that still exist, less refund records that still
  exist, by each record's creation date. Removing a payment record changes its
  original period and does not create an adjustment on the deletion date. This
  behavior was confirmed with a database-backed test. The business should decide
  whether it wants this corrected-history view or an immutable cash-flow and
  adjustment ledger before any accounting redesign; those are different measures.
- Authorized `orders.manage` users can still correct eligible payment records.
  A correction physically removes the current payment row and appends an audit
  event; the new reason requirement applies only to future corrections. Decide
  whether corrections should require a narrower role or an approval process,
  and whether an immutable payment ledger is needed. Do not infer actual money
  movement from the deletion or audit event alone.
- **Pathao's figure** sums the latest available amounts in verified delivery or
  partial-delivery updates for active bookings. The booking and status are
  verified, but the amount is not independently reconciled to settlement.
  Missing amounts and unverified updates are excluded; zero can mean no usable
  amount was reported. Paid events and later settlement information are not
  counted. Provider reports and staff-reconciled COD can overlap and must not be
  added together as separate cash receipts.
- **Top products** uses saved ordered quantities, not units actually delivered.
  A partial delivery can therefore show more ordered units than accepted units.
  A separate accepted-unit metric needs explicit treatment of regular items,
  combos, returns, replacement orders, and inventory corrections.
- Current Pathao reporting takes the latest available amount before applying the
  reporting window and trusts a parseable, timezone-qualified provider timestamp
  (otherwise receipt time). Late, missing, future-dated, or corrected provider
  updates can change which period receives the amount. Reconcile with provider
  statements before using the figure as a financial control.
- The daily briefing counts today's orders only up to its run time; the overview
  includes the entire current Bangladesh calendar day. Future-dated imported
  orders could cause a difference. Check for such records after migration.
- The dashboard uses multiple queries within one repeatable-read snapshot and
  requires `orders.manage`; the endpoint is marked `no-store`. This review did
  not independently verify every live deployment configuration or integration.

## Read-only production preflight

Run these aggregate queries through an authorized, read-only PostgreSQL session
against the intended LKFM database. They return counts, not customer details.
Do not modify append-only audit history or payment/order records to make a
dashboard number agree with a statement. Investigate differences against source
records and provider statements first.

### Invalid COD reconciliation metadata in the last 90 calendar days

```sql
WITH bounds AS (
  SELECT ((now() AT TIME ZONE 'Asia/Dhaka')::date - 89)::timestamp
           AT TIME ZONE 'Asia/Dhaka' AS start_at,
         ((now() AT TIME ZONE 'Asia/Dhaka')::date + 1)::timestamp
           AT TIME ZONE 'Asia/Dhaka' AS end_at
)
SELECT count(*) AS invalid_reconciliations
FROM audit.event e CROSS JOIN bounds b
WHERE e.event_type = 'commerce.cod_collection_reconciled'
  AND e.subject_type = 'order'
  AND e.occurred_at >= b.start_at AND e.occurred_at < b.end_at
  AND (
    e.metadata->>'collectedAmountBdt' ~ '^[0-9]+$'
    AND e.metadata ? 'previousCollectedAmountBdt'
    AND (e.metadata->>'previousCollectedAmountBdt' IS NULL
         OR e.metadata->>'previousCollectedAmountBdt' ~ '^[0-9]+$')
  ) IS NOT TRUE;
```

A nonzero result means at least one reporting range may become unavailable after
the safeguard is deployed. The count alone does not establish the correct amount.

### Orders with a recorded COD amount but no corresponding audit event

```sql
SELECT count(*) AS orders_without_cod_reconciliation_audit
FROM orders.order_header o
WHERE o.collected_amount_bdt IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM audit.event e
    WHERE e.event_type = 'commerce.cod_collection_reconciled'
      AND e.subject_type = 'order'
      AND e.subject_id = o.id::text
  );
```

Investigate any result against Aaraj migration records and payment evidence.
The dashboard derives COD from audit events, not directly from the current order
field. Absence of an event does not establish when or whether cash moved.

### Latest verified delivery updates without an amount

```sql
WITH latest AS (
  SELECT DISTINCT ON (e.booking_id)
    e.provider_collected_amount_bdt AS amount,
    COALESCE(e.provider_timestamp, e.received_at) AS observed_at
  FROM delivery.pathao_webhook_inbox e
  JOIN delivery.pathao_booking b ON b.id = e.booking_id
  WHERE e.processing_state = 'verified' AND b.status = 'booked'
    AND e.event_name IN ('order.delivered', 'order.partial-delivery')
  ORDER BY e.booking_id, observed_at DESC, e.received_at DESC, e.id DESC
), bounds AS (
  SELECT ((now() AT TIME ZONE 'Asia/Dhaka')::date - 29)::timestamp
           AT TIME ZONE 'Asia/Dhaka' AS start_at,
         ((now() AT TIME ZONE 'Asia/Dhaka')::date + 1)::timestamp
           AT TIME ZONE 'Asia/Dhaka' AS end_at
)
SELECT count(*) AS latest_delivery_updates,
       count(*) FILTER (WHERE amount IS NULL) AS latest_updates_without_amount
FROM latest CROSS JOIN bounds
WHERE observed_at >= start_at AND observed_at < end_at;
```

This counts the latest update, including one with no amount. An earlier update
for the same booking may contain the amount used by the dashboard, so this count
is an investigation signal, not the amount of missing money.

### Future-dated orders

```sql
SELECT count(*) AS future_dated_orders
FROM orders.order_header
WHERE created_at > now() + interval '5 minutes';
```

Clock skew and expected scheduled imports should be reviewed before treating a
nonzero result as an error.

### Current-year order reference counter after migration

```sql
WITH settings AS (
  SELECT extract(year FROM now() AT TIME ZONE 'Asia/Dhaka')::integer AS year
)
SELECT s.year, c.last_number AS counter_value,
       numbers.highest_reference, numbers.orders_with_year_prefix
FROM settings s
LEFT JOIN orders.order_reference_counter c ON c.year = s.year
CROSS JOIN LATERAL (
  SELECT max(substring(o.reference FROM 9 FOR 5)::integer) AS highest_reference,
         count(*) AS orders_with_year_prefix
  FROM orders.order_header o
  WHERE o.reference ~ '^ORD-[0-9]{3}-[0-9]{5}$'
    AND substring(o.reference FROM 5 FOR 3) = lpad((s.year % 1000)::text, 3, '0')
) numbers;
```

If the counter is missing or below the highest existing reference, investigate
before creating further orders. A counter above the highest reference or a gap
does not by itself mean orders are missing. Do not reset it from these counts;
any repair must account for concurrent order creation and existing references.

## Release and validation

The dashboard API response retains the existing field names but now permits a
decimal in `pathaoCollectedBdt`; an old web client rejects decimals. Payment
record correction now requires a JSON reason: an old client cannot correct
records against the new API, while an old API will not save a reason supplied by
a new client. Coordinate the web and API release, suspend payment corrections
during any mixed-version window, and check other API consumers. Preflight the
audit records before rollout, verify the 7/30/90-day dashboard against
independent aggregates and actual order and payment samples, then reconcile
courier amounts with Pathao statements. Keep backup and rollback procedures
available. No production data was changed by this work.

The repository's standard real-API Playwright configuration uses the Unix
`exec` command and fails under the Windows command shell. The browser journey in
this audit used a temporary Windows-compatible configuration, separate ports,
and an isolated database; its temporary database, roles, and Redis keys were
explicitly cleaned up. Make the normal integration runner portable, including
cleanup after interruption, before treating that command as a reliable Windows
CI check.
