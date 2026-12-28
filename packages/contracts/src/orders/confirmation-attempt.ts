import { z } from "zod";

/**
 * One staff-recorded attempt to confirm a COD Order with the customer.
 *
 * The ledger is append-only evidence of who tried, through which channel,
 * and what happened. Recording an attempt never messages the customer and
 * never changes the Order status by itself; staff still use the explicit
 * status actions (confirm / hold / cancel / no-answer) for that.
 */
export const OrderConfirmationAttemptChannelSchema = z.enum([
  "call",
  "whatsapp",
  "messenger",
  "other",
]);
export type OrderConfirmationAttemptChannel = z.infer<
  typeof OrderConfirmationAttemptChannelSchema
>;

export const ORDER_CONFIRMATION_ATTEMPT_CHANNEL_LABELS: Record<
  OrderConfirmationAttemptChannel,
  string
> = {
  call: "Call",
  whatsapp: "WhatsApp",
  messenger: "Messenger",
  other: "Other",
};

export const OrderConfirmationAttemptOutcomeSchema = z.enum([
  "no_answer",
  "confirmed",
  "hold",
  "cancelled",
  "callback",
]);
export type OrderConfirmationAttemptOutcome = z.infer<
  typeof OrderConfirmationAttemptOutcomeSchema
>;

export const ORDER_CONFIRMATION_ATTEMPT_OUTCOME_LABELS: Record<
  OrderConfirmationAttemptOutcome,
  string
> = {
  no_answer: "No answer",
  confirmed: "Confirmed",
  hold: "Hold",
  cancelled: "Cancelled",
  callback: "Callback requested",
};

/** Outcomes that are meaningless without staff recording why. */
export const ORDER_CONFIRMATION_ATTEMPT_REASON_REQUIRED_OUTCOMES = [
  "no_answer",
  "hold",
  "cancelled",
] as const satisfies readonly OrderConfirmationAttemptOutcome[];

/** Outcomes after which there is no next confirmation attempt to plan. */
export const ORDER_CONFIRMATION_ATTEMPT_TERMINAL_OUTCOMES = [
  "confirmed",
  "cancelled",
] as const satisfies readonly OrderConfirmationAttemptOutcome[];

export function orderConfirmationAttemptReasonRequired(
  outcome: OrderConfirmationAttemptOutcome,
): boolean {
  return (
    ORDER_CONFIRMATION_ATTEMPT_REASON_REQUIRED_OUTCOMES as readonly string[]
  ).includes(outcome);
}

const AttemptReasonSchema = z.string().trim().min(3).max(500);

export const OrderConfirmationAttemptInputSchema = z
  .strictObject({
    channel: OrderConfirmationAttemptChannelSchema,
    outcome: OrderConfirmationAttemptOutcomeSchema,
    reason: AttemptReasonSchema.nullable().default(null),
    nextAttemptAt: z.iso.datetime({ offset: true }).nullable().default(null),
  })
  .superRefine((input, context) => {
    if (
      orderConfirmationAttemptReasonRequired(input.outcome) &&
      input.reason === null
    ) {
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message:
          "A reason is required when the outcome is no answer, hold, or cancelled.",
      });
    }
    if (input.outcome === "callback" && input.nextAttemptAt === null) {
      context.addIssue({
        code: "custom",
        path: ["nextAttemptAt"],
        message: "A callback attempt needs the agreed next attempt time.",
      });
    }
    if (
      (
        ORDER_CONFIRMATION_ATTEMPT_TERMINAL_OUTCOMES as readonly string[]
      ).includes(input.outcome) &&
      input.nextAttemptAt !== null
    ) {
      context.addIssue({
        code: "custom",
        path: ["nextAttemptAt"],
        message:
          "A confirmed or cancelled outcome has no next confirmation attempt.",
      });
    }
  });
export type OrderConfirmationAttemptInput = z.infer<
  typeof OrderConfirmationAttemptInputSchema
>;

export const OrderConfirmationAttemptSchema = z.strictObject({
  id: z.uuid(),
  orderId: z.uuid(),
  attemptedAt: z.iso.datetime(),
  actorId: z.string().min(1).max(200),
  actorName: z.string().min(1).max(200),
  channel: OrderConfirmationAttemptChannelSchema,
  outcome: OrderConfirmationAttemptOutcomeSchema,
  reason: AttemptReasonSchema.nullable(),
  nextAttemptAt: z.iso.datetime().nullable(),
});
export type OrderConfirmationAttempt = z.infer<
  typeof OrderConfirmationAttemptSchema
>;

export const OrderConfirmationAttemptListSchema = z.strictObject({
  attempts: z.array(OrderConfirmationAttemptSchema),
  nextAttemptAt: z.iso.datetime().nullable(),
});
export type OrderConfirmationAttemptList = z.infer<
  typeof OrderConfirmationAttemptListSchema
>;

/**
 * The currently planned next attempt: the one recorded on the most recent
 * attempt. A newer attempt supersedes any earlier plan, so a latest attempt
 * without a next time (for example confirmed) clears the plan.
 */
export function nextOrderConfirmationAttemptAt(
  attempts: readonly Pick<
    OrderConfirmationAttempt,
    "attemptedAt" | "id" | "nextAttemptAt"
  >[],
): string | null {
  let latest: (typeof attempts)[number] | undefined;
  for (const attempt of attempts) {
    if (
      latest === undefined ||
      attempt.attemptedAt > latest.attemptedAt ||
      (attempt.attemptedAt === latest.attemptedAt && attempt.id > latest.id)
    ) {
      latest = attempt;
    }
  }
  return latest?.nextAttemptAt ?? null;
}
