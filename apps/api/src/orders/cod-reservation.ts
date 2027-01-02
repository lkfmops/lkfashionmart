import type { CodReservationPolicy } from "@lkfashionmart/contracts";

export type ExpirableOrderStatus = "pending" | "no_answer" | "on_hold";

export function isExpirableStatus(
  status: string,
): status is ExpirableOrderStatus {
  return status === "pending" || status === "no_answer" || status === "on_hold";
}

export function thresholdHours(
  policy: CodReservationPolicy,
  status: ExpirableOrderStatus,
): number {
  switch (status) {
    case "pending":
      return policy.pendingHours;
    case "no_answer":
      return policy.noAnswerHours;
    case "on_hold":
      return policy.onHoldHours;
  }
}

/** When this order's reservation expires, counting from its last update. */
export function reservationExpiresAt(
  policy: CodReservationPolicy,
  status: ExpirableOrderStatus,
  updatedAt: Date,
): Date {
  return new Date(
    updatedAt.getTime() + thresholdHours(policy, status) * 3_600_000,
  );
}

export type ReservationBlock =
  "pathao_claim" | "awaiting_dispatch" | "policy_disabled" | null;

/**
 * Whether the worker may auto-cancel this order now. Confirmed (and every
 * other non-unconfirmed) status never expires. An on-hold order awaiting
 * dispatch was confirmed before the hold, so it is a staff exception, and
 * a Pathao claim must be resolved in the provider system first — the same
 * guard staff cancellation applies.
 */
export function reservationBlock(input: {
  policy: CodReservationPolicy;
  status: string;
  fulfillmentStatus: string;
  hasPathaoClaim: boolean;
}): ReservationBlock {
  if (!input.policy.enabled) return "policy_disabled";
  if (input.hasPathaoClaim) return "pathao_claim";
  if (input.fulfillmentStatus !== "not_started") return "awaiting_dispatch";
  return null;
}

export function isReservationExpired(input: {
  policy: CodReservationPolicy;
  status: string;
  fulfillmentStatus: string;
  hasPathaoClaim: boolean;
  updatedAt: Date;
  now: Date;
}): boolean {
  if (!isExpirableStatus(input.status)) return false;
  if (reservationBlock(input) !== null) return false;
  return (
    reservationExpiresAt(input.policy, input.status, input.updatedAt) <=
    input.now
  );
}
