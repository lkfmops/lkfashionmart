# COD reservation expiry

Stock is reserved when an order is created. Before this, an order nobody
confirmed locked that stock forever (audit 2027-01-02 P0-7).

## Policy (admin-configurable)

`GET/PUT /api/v1/orders/manage/cod-reservation/policy` (orders.manage),
stored in `orders.cod_reservation_policy`. Until staff save a policy the
defaults apply:

| Setting       | Default | Meaning                                            |
| ------------- | ------- | -------------------------------------------------- |
| enabled       | true    | Worker auto-cancels expired reservations           |
| pendingHours  | 72      | Hours in `pending` since last update before expiry |
| noAnswerHours | 120     | Hours in `no_answer` since last update (5 days)    |
| onHoldHours   | 168     | Hours in `on_hold` since last update (7 days)      |

These are deliberately generous safe defaults, not owner-confirmed
business rules. The owner should set real thresholds in admin; any staff
action on an order resets its clock because thresholds count from
`updated_at`.

## What expires, what never does

- Only `pending`, `no_answer` and `on_hold` orders whose fulfilment has
  not started.
- A `confirmed` order never expires. An `on_hold` order awaiting
  dispatch (confirmed before the hold) never auto-cancels.
- An order with a Pathao booking claim never auto-cancels; resolve the
  consignment first, exactly like staff cancellation.
- Expiry reuses the staff cancellation path: reservation released,
  status `cancelled`, reason `C6 — Reservation expired — never
confirmed`, audit event `commerce.cod_reservation_expired` with a
  service actor. Cancelled orders can be reopened by staff as before
  (stock is re-reserved then, if still available).

## Staff exception list

`GET /api/v1/orders/manage/cod-reservation/exceptions` lists unconfirmed
orders expiring within 24 hours and already-expired orders blocked from
expiring, with `blockedReason` (`pathao_claim`, `awaiting_dispatch`,
`policy_disabled`, or null when the worker will cancel it). Check it
before the thresholds bite; confirming or touching an order resets or
removes its expiry.

The worker runs every 15 minutes in bounded batches of 50, oldest first.
