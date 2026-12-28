/**
 * Pure Pathao status mapping and reconciliation selection.
 *
 * Pathao spells the same shipment stage several ways across the webhook
 * event names, the Order Info `order_status_slug`, and the Merchant Panel
 * labels (for example "At the Sorting Hub", "On_the_way_to_Sorting HUB"
 * observed live on 2026-12-21, and "On the Way To Delivery Hub").
 * Normalization strips case, spaces, underscores, and punctuation before
 * lookup so spelling variants cannot freeze tracking progress.
 */

export type PathaoTrackingProgress =
  | "booked"
  | "pickup"
  | "pickup_failed"
  | "in_transit"
  | "out_for_delivery"
  | "delivered"
  | "partial_delivery"
  | "delivery_failed"
  | "returning"
  | "returned"
  | "cancelled"
  | "on_hold"
  | "reconciliation_required";

export const PATHAO_EVENT_PROGRESS: Readonly<
  Record<string, PathaoTrackingProgress | null>
> = {
  "order.created": "booked",
  "order.updated": null,
  "order.pickup-requested": "booked",
  "order.assigned-for-pickup": "booked",
  "order.picked": "pickup",
  "order.pickup-failed": "pickup_failed",
  "order.pickup-cancelled": "cancelled",
  "order.at-the-sorting-hub": "in_transit",
  "order.in-transit": "in_transit",
  "order.received-at-last-mile-hub": "in_transit",
  "order.assigned-for-delivery": "out_for_delivery",
  // Present in the Merchant Panel 24-event webhook list (verified 2026-12-21).
  "order.ready-for-delivery": "out_for_delivery",
  "order.on-hold": "on_hold",
  "order.delivered": "delivered",
  "order.partial-delivery": "partial_delivery",
  "order.delivery-failed": "delivery_failed",
  "order.returned": "returning",
  "order.return-id-created": "returning",
  "order.return-in-transit": "returning",
  "order.returned-to-merchant": "returned",
  "order.paid-return": "returned",
  "order.exchanged": null,
  "order.paid": null,
  "order.payment-invoice": null,
};

/** Keys are normalized status names: lowercase, alphanumeric only. */
export const PATHAO_STATUS_EVENTS: Readonly<Record<string, string>> = {
  pending: "order.created",
  created: "order.created",
  ordercreated: "order.created",
  updated: "order.updated",
  pickuprequested: "order.pickup-requested",
  assignedforpickup: "order.assigned-for-pickup",
  pickup: "order.picked",
  picked: "order.picked",
  pickedup: "order.picked",
  pickupfailed: "order.pickup-failed",
  pickupcancel: "order.pickup-cancelled",
  // Defensive: plain Cancelled/Order_Cancelled. Safe because cancellation
  // release is guarded by isBeforePickup; post-pickup parks for review.
  cancelled: "order.pickup-cancelled",
  canceled: "order.pickup-cancelled",
  pickupcancelled: "order.pickup-cancelled",
  pickupcanceled: "order.pickup-cancelled",
  atthesortinghub: "order.at-the-sorting-hub",
  atsortinghub: "order.at-the-sorting-hub",
  sortinghub: "order.at-the-sorting-hub",
  // Observed live in Order Info on 2026-12-21: "On_the_way_to_Sorting HUB".
  onthewaytosortinghub: "order.in-transit",
  onthewaytosorting: "order.in-transit",
  intransit: "order.in-transit",
  // Merchant Panel label observed 2026-12-21.
  onthewaytodeliveryhub: "order.in-transit",
  receivedatlastmilehub: "order.received-at-last-mile-hub",
  assignedfordelivery: "order.assigned-for-delivery",
  readyfordelivery: "order.assigned-for-delivery",
  delivered: "order.delivered",
  partialdelivery: "order.partial-delivery",
  deliveryfailed: "order.delivery-failed",
  onhold: "order.on-hold",
  pickuponhold: "order.on-hold",
  return: "order.returned",
  returned: "order.returned",
  returnidcreated: "order.return-id-created",
  returnintransit: "order.return-in-transit",
  returnedtomerchant: "order.returned-to-merchant",
  paidreturn: "order.paid-return",
  exchange: "order.exchanged",
  exchanged: "order.exchanged",
  paid: "order.paid",
  paymentinvoice: "order.paid",
};

export function normalizePathaoStatus(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function progressFromEvent(
  event: string,
): PathaoTrackingProgress | null {
  return Object.hasOwn(PATHAO_EVENT_PROGRESS, event)
    ? (PATHAO_EVENT_PROGRESS[event] ?? null)
    : null;
}

export function pathaoEventFromStatus(status: string | null): string | null {
  if (!status) return null;
  const normalizedStatus = normalizePathaoStatus(status);
  const statusName = normalizedStatus.startsWith("order")
    ? normalizedStatus.slice("order".length)
    : normalizedStatus;
  return PATHAO_STATUS_EVENTS[statusName] ?? null;
}

export function progressFromStatus(
  status: string | null,
): PathaoTrackingProgress | null {
  const event = pathaoEventFromStatus(status);
  return event ? progressFromEvent(event) : null;
}

/**
 * Provider progress proving the parcel has left the shop. Pickup-side
 * states (booked, pickup_failed, Pickup_On_Hold) and cancellation do not
 * dispatch the Order or consume its stock reservation.
 */
export function isPathaoDispatchProgress(
  progress: PathaoTrackingProgress | null,
  providerOrderStatus: string | null,
): boolean {
  if (!progress) return false;
  if (progress === "on_hold") {
    return (
      providerOrderStatus === null ||
      normalizePathaoStatus(providerOrderStatus).replace(/^order/, "") !==
        "pickuponhold"
    );
  }
  return [
    "pickup",
    "in_transit",
    "out_for_delivery",
    "partial_delivery",
    "delivered",
    "delivery_failed",
    "returning",
    "returned",
  ].includes(progress);
}

/**
 * Progress values that can still change at Pathao and therefore belong in
 * background reconciliation. Terminal values (delivered, returned,
 * cancelled) and reconciliation_required are excluded; the latter already
 * sits in the staff review queue.
 */
export const PATHAO_NON_TERMINAL_PROGRESS: readonly PathaoTrackingProgress[] = [
  "booked",
  "pickup",
  "pickup_failed",
  "in_transit",
  "out_for_delivery",
  "partial_delivery",
  "delivery_failed",
  "returning",
  "on_hold",
];

/** A booking untouched for this long is re-checked against Order Info. */
export const PATHAO_RECONCILIATION_STALE_MS = 30 * 60 * 1000;
/** Upper bound of Order Info calls per reconciliation pass. */
export const PATHAO_RECONCILIATION_BATCH_SIZE = 20;

export type PathaoReconciliationCandidate = {
  status: string;
  consignmentId: string | null;
  trackingProgress: string;
  updatedAt: Date;
};

export function isStaleNonTerminalBooking(
  booking: PathaoReconciliationCandidate,
  now: Date,
  staleMs: number = PATHAO_RECONCILIATION_STALE_MS,
): boolean {
  if (booking.status !== "booked" || !booking.consignmentId) return false;
  if (
    !PATHAO_NON_TERMINAL_PROGRESS.includes(
      booking.trackingProgress as PathaoTrackingProgress,
    )
  ) {
    return false;
  }
  return now.getTime() - booking.updatedAt.getTime() >= staleMs;
}
