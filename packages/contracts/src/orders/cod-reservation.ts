import { z } from "zod";

/**
 * COD reservation expiry policy (audit 2027-01-02 P0-7).
 *
 * Stock is reserved when an order is created. An order staff never confirm
 * must not lock that stock forever, so orders still in an unconfirmed
 * status after their threshold are auto-cancelled and the reservation is
 * released through the same path as a staff cancellation.
 *
 * Thresholds count from the order's last update (any staff action resets
 * the clock), never from creation alone. Only pending / no_answer /
 * on_hold orders that have not started fulfilment can expire; a confirmed
 * order never expires, and an on-hold order awaiting dispatch (confirmed
 * before the hold) is an exception for staff, not an auto-cancel.
 *
 * Safe defaults, chosen conservatively until the owner sets real ones in
 * admin: pending 72h, no_answer 120h (5 days of retry), on_hold 168h
 * (7 days). Expiry is enabled by default with those generous windows;
 * staff can disable it or change any threshold in admin.
 */
export const COD_RESERVATION_DEFAULTS = {
  enabled: true,
  pendingHours: 72,
  noAnswerHours: 120,
  onHoldHours: 168,
} as const;

const HoursSchema = z
  .number()
  .int()
  .min(1)
  .max(24 * 60);

export const CodReservationPolicySchema = z.strictObject({
  enabled: z.boolean(),
  pendingHours: HoursSchema,
  noAnswerHours: HoursSchema,
  onHoldHours: HoursSchema,
  version: z.number().int().min(1),
});
export type CodReservationPolicy = z.infer<typeof CodReservationPolicySchema>;

export const CodReservationPolicyInputSchema = z.strictObject({
  enabled: z.boolean(),
  pendingHours: HoursSchema,
  noAnswerHours: HoursSchema,
  onHoldHours: HoursSchema,
  expectedVersion: z.number().int().min(1),
});
export type CodReservationPolicyInput = z.infer<
  typeof CodReservationPolicyInputSchema
>;

/**
 * Staff exception list: unconfirmed orders expiring within 24 hours (or
 * already past expiry but blocked), so staff can confirm, hold or cancel
 * deliberately instead of being surprised by the worker.
 */
export const CodReservationExceptionSchema = z.strictObject({
  orderId: z.uuid(),
  reference: z.string(),
  status: z.enum(["pending", "no_answer", "on_hold"]),
  fulfillmentStatus: z.string(),
  updatedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  /** Why the worker will not auto-cancel this order; null = it will. */
  blockedReason: z
    .enum(["pathao_claim", "awaiting_dispatch", "policy_disabled"])
    .nullable(),
});
export type CodReservationException = z.infer<
  typeof CodReservationExceptionSchema
>;

export const CodReservationExceptionListSchema = z.strictObject({
  policy: CodReservationPolicySchema,
  exceptions: z.array(CodReservationExceptionSchema),
});
export type CodReservationExceptionList = z.infer<
  typeof CodReservationExceptionListSchema
>;
