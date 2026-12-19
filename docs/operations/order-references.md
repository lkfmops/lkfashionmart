# Order references: numbering, the December 2026 gap, and safe changes

## How references are issued

An Order reference looks like `ORD-026-01314`: `ORD-`, the Asia/Dhaka year
modulo 1000 (three digits), then a five-digit number. Legacy Orders keep
`AA-` followed by 12 hex digits. Both formats are enforced by check constraints
on `orders.order_header.reference` and `delivery.pathao_booking.merchant_order_id`.

`allocateOrderReference` in `apps/api/src/orders/orders.service.ts` is the
only allocator. Inside the Order's own transaction it upserts the row for the
current Asia/Dhaka year in `orders.order_reference_counter` and takes
`last_number + 1`:

- The upsert locks the year's row until the Order commits, so concurrent
  customer and staff Orders get distinct, consecutive numbers.
- A failed or rolled-back checkout rolls back the increment too, so failures
  leave no gaps. An idempotent replay returns the existing Order and allocates
  nothing.
- On the first Order after midnight on 1 January (Asia/Dhaka), the next year's
  row is created and numbering restarts at `00001` (`ORD-027-00001`).
- At 99,999 Orders in a year, checkout answers 503
  `ORDER_REFERENCE_CAPACITY_REACHED` and reserves no stock.

A reference never changes after the Order is created (the
`protect_order_header_update` trigger). Customers see it on the confirmation
and tracking pages. Pathao holds it as `merchant_order_id`. Analytics sends it
as the purchase `transaction_id`. Staff search matches it exactly or by prefix.

## Database guard (migration 0083)

Since migration `0083_order_reference_counter_guard`, the database enforces
one invariant: **a year's counter is never below a number it has issued**.

- An Order cannot be inserted with an `ORD-` reference that its year's counter
  has not reached (`order_header_reference_allocated`). An import must raise
  the counter first.
- The counter can be raised freely, which reserves a range. It can be lowered
  only down to the highest reference already issued for that year. It cannot
  change its year, and it cannot be deleted once that year has issued a
  reference (`order_reference_counter_protect`).
- The migration refuses to apply if any issued reference is already above its
  counter.

Use the read-only audit before and after any change involving Orders:

```sh
# Local or CI
pnpm --filter @lkfashionmart/api run orders:reference-audit
# On the server, with the shortcuts from the README (`OPS`, `dc`)
dc exec api node --env-file=/run/secrets/runtime_env \
  dist/orders/order-reference-audit-cli.js
```

It runs in a `READ ONLY` transaction and prints references, counts and ranges
only, no customer details. Exit code 0 means consistent. Exit code 2 means a
duplicate, an unknown format, a Pathao merchant id that differs from its
Order, or an issued number above its counter.

## The December 2026 gap (ORD-026-00293 to ORD-026-01292)

### What customers and staff saw

`ORD-026-00292` (17 Dec 2026, 12:51 Asia/Dhaka) was followed by
`ORD-026-01293` (13:37). No Orders hold the 1,000 numbers in between.

### Cause (established from backups and the merge session record)

The store merge moved the previous store's Orders into this database in two
stages. The previous store kept taking Orders on its own counter until
cutover. To keep the two sets of numbers apart, the merge brief asked for this
database's counter to be set to *the previous store's counter + 1000*. The
merge import ran:

```sql
INSERT INTO orders.order_reference_counter (year, last_number)
  SELECT year, last_number + 1000 FROM <previous store's counter>
  ON CONFLICT (year) DO UPDATE SET last_number = GREATEST(...);
```

It committed on 17 Dec 2026 at 07:29:52 UTC with the counter at 2026:1292.

| Evidence (17 Dec, server time CET)          | This store's database    | Previous store's database |
| ------------------------------------------- | ------------------------ | ------------------------- |
| 07:21 merge backup                          | no counter row, 0 Orders | counter 291               |
| 07:51 (12:51 Dhaka)                         | —                        | `ORD-026-00292` placed    |
| 08:21 pre-orders backup                     | no counter row, 0 Orders | —                         |
| 08:29 import commits                        | counter set to 1292      | —                         |
| 08:37 (13:37 Dhaka)                         | `ORD-026-01293` placed   | —                         |
| 10:21 cutover backup                        | counter 1294             | counter 292 (final)       |

An empty counter would have issued `00001`. The 1,000-number buffer was
deliberate. It was never closed after cutover because the previous store
stopped at 00292 and its domain now redirects here. The allocator, the
schema migrations and the merge's `fixup.sql` played no part.

### State on 19 Dec 2026 (read-only check)

- 313 Orders, all `ORD-026`; no `AA-` references; no duplicates.
- Issued: 00001–00292 (previous store) and 01293–01313 (this store); the
  only gap is 00293–01292.
- Counter 2026:1313 equals the highest issued number; next is
  `ORD-026-01314`.
- 165 Pathao bookings, every `merchant_order_id` equal to its Order's
  reference; 7 of them use post-gap references.

### Decision: close the gap and keep the earlier references working

The owner chose to renumber the post-gap Orders (`01293` onwards become
`00293` onwards). Migration 0084 makes that safe:

- `orders.order_reference_alias` keeps every earlier reference with its
  Order, permanently. Customer tracking and staff search resolve it, and
  Pathao manual reconciliation accepts it as the parcel's merchant id.
- The counter steps over kept references, and the database refuses to give a
  kept reference to any other Order (new or renumbered).
- The Order update guard allows one extra change: the reference alone, and
  only after the current reference is kept as an alias of the same Order.
- `orders.close_order_reference_gap(year, from, to, reason)` locks the year's
  counter, checks the range is unused, moves every later Order down by the
  range's length in order, keeps each old reference as an alias, and sets the
  counter to the highest reference now issued. It refuses an Order with an
  unresolved Pathao booking (`submitting` or `outcome_unknown`).
- `orders.restore_order_references(reason, rollback_reason)` undoes it:
  each Order takes its earlier reference back, Orders placed since keep
  theirs, and the counter is raised to cover all of them.

Nothing else changes: Order ids, customers, payments, stock, Pathao bookings
(which keep the merchant id they were booked with), invoices regenerated from
the Order, and audit history. Analytics already received the earlier
references as `transaction_id`; those historical events are not rewritten.

The functions are not executable by the API's runtime role. They run as the
database owner, from the server.

### Production procedure (run once, after approval)

```sh
# 1. Back up and check the backup
dir=/root/backups/order-renumber-$(date -u +%Y%m%d-%H%M); mkdir -p "$dir"
docker exec lkfashionmart-postgres-1 pg_dump -U lkfashionmart_admin -Fc \
  lkfashionmart_production > "$dir/lkfashionmart_production.dump"
docker exec -i lkfashionmart-postgres-1 pg_restore -l \
  < "$dir/lkfashionmart_production.dump" | grep -c "TABLE DATA"
sha256sum "$dir/lkfashionmart_production.dump" > "$dir/SHA256SUMS"

# 2. Audit before (expect: consistent, unused range 293-1292)
dc exec api node --env-file=/run/secrets/runtime_env \
  dist/orders/order-reference-audit-cli.js

# 3. Renumber in one transaction
docker exec -i lkfashionmart-postgres-1 psql -U lkfashionmart_admin \
  -d lkfashionmart_production -v ON_ERROR_STOP=1 <<'SQL'
begin;
select * from orders.close_order_reference_gap(
  2026, 293, 1292, 'Close the 2026 store-merge reference gap');
select year, last_number from orders.order_reference_counter;
commit;
SQL

# 4. Audit after (expect: consistent, kept 21+, no unused range,
#    next ORD-026-00<highest+1>)
dc exec api node --env-file=/run/secrets/runtime_env \
  dist/orders/order-reference-audit-cli.js
```

Rollback, keeping every Order placed since:

```sql
begin;
select * from orders.restore_order_references(
  'Close the 2026 store-merge reference gap',
  'Undo the 2026 reference gap closure');
commit;
```

## Reserving numbers safely in a future merge or import

1. Run the audit on both databases and record the result.
2. In the same transaction that imports Orders, raise the target counter to
   cover every imported number (or more, to reserve a range). Never lower it.
3. Insert the Orders with their original references. The guard rejects any
   reference the counter has not reached.
4. Run the audit again. Expect exit code 0 and the expected next reference.
