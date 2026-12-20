import { sql, type SQL, type SQLWrapper } from "drizzle-orm";

/**
 * Where an Order's parcel really is. Staff outcomes take priority; until then
 * the active Pathao booking decides. One definition for the dashboard,
 * reporting, the Order list and customer history, so they always agree.
 */

// Stage reported by the joined booking, or NULL before pickup. Only the
// pickup-side hold (Pickup_On_Hold) means the parcel is still in the shop.
const COURIER_STAGE = sql`CASE
  WHEN booking.tracking_progress IN ('pickup','in_transit','out_for_delivery') THEN 'dispatched'
  WHEN booking.tracking_progress = 'on_hold'
    AND regexp_replace(lower(COALESCE(booking.provider_order_status, '')), '[^a-z]', '', 'g')
      NOT IN ('pickuponhold','orderpickuponhold') THEN 'dispatched'
  WHEN booking.tracking_progress = 'partial_delivery' THEN 'partially_delivered'
  WHEN booking.tracking_progress IN ('delivered','returning','returned','delivery_failed')
    THEN booking.tracking_progress
END`;

/** For queries that read `orders.order_header AS order_row`. */
export const BOOKING = sql`LEFT JOIN delivery.pathao_booking AS booking
  ON booking.order_id = order_row.id AND booking.status = 'booked'`;
export const PROGRESS = sql`CASE
  WHEN order_row.fulfillment_status IN ('awaiting_dispatch','dispatched')
    THEN COALESCE(${COURIER_STAGE}, order_row.fulfillment_status)
  ELSE order_row.fulfillment_status
END`;

// A returned Order still counts when the customer kept and paid for something.
export const INCLUDED = sql`(order_row.status <> 'cancelled'
  AND (${PROGRESS} NOT IN ('returned','returning','delivery_failed')
    OR order_row.collected_amount_bdt > 0))`;

export const ORDER_VALUE = sql`(
  order_row.cod_amount_due_bdt + order_row.advance_paid_bdt - COALESCE((
    SELECT sum(payment.amount_bdt)
    FROM orders.order_payment AS payment
    WHERE payment.order_id = order_row.id AND payment.kind = 'return_refund'
  ), 0)
)`;

/**
 * Staff recorded an amount that differs from the COD due, or from the latest
 * amount in a verified Pathao delivery update.
 */
export function hasCodDiscrepancy(order: SQLWrapper): SQL<boolean> {
  return sql<boolean>`(${order}.collection_status = 'discrepancy'
    OR ${order}.collected_amount_bdt <> (
      SELECT event.provider_collected_amount_bdt
      FROM delivery.pathao_webhook_inbox AS event
      JOIN delivery.pathao_booking AS booking ON booking.id = event.booking_id
      WHERE booking.order_id = ${order}.id
        AND booking.status = 'booked'
        AND event.processing_state = 'verified'
        AND event.event_name IN ('order.delivered', 'order.partial-delivery')
        AND event.provider_collected_amount_bdt IS NOT NULL
      ORDER BY COALESCE(event.provider_timestamp, event.received_at) DESC,
        event.received_at DESC, event.id DESC
      LIMIT 1
    ))`;
}

/** The same progress for one Order table or alias, without joining bookings. */
export function orderProgress(order: SQLWrapper): SQL<string> {
  return sql<string>`CASE
    WHEN ${order}.fulfillment_status IN ('awaiting_dispatch','dispatched')
      THEN COALESCE((
        SELECT ${COURIER_STAGE}
        FROM delivery.pathao_booking AS booking
        WHERE booking.order_id = ${order}.id AND booking.status = 'booked'
      ), ${order}.fulfillment_status)
    ELSE ${order}.fulfillment_status
  END`;
}
