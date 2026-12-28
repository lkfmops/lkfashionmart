import { UnprocessableEntityException } from "@nestjs/common";
import type {
  OrderConfirmationAttempt,
  OrderConfirmationAttemptInput,
} from "@lkfashionmart/contracts";
import type { orderConfirmationAttempt } from "./orders-schema.js";

type ConfirmationAttemptRow = typeof orderConfirmationAttempt.$inferSelect;

/**
 * The database also enforces next_attempt_at > attempted_at, but staff need
 * a clear error instead of a constraint failure when they pick a past time.
 */
export function assertConfirmationAttemptNextAttemptAt(
  input: Pick<OrderConfirmationAttemptInput, "nextAttemptAt">,
  now: Date,
): void {
  if (
    input.nextAttemptAt !== null &&
    Date.parse(input.nextAttemptAt) <= now.getTime()
  ) {
    throw new UnprocessableEntityException(
      "The next confirmation attempt must be in the future.",
      { errorCode: "ORDER_CONFIRMATION_ATTEMPT_NEXT_IN_PAST" },
    );
  }
}

export function toOrderConfirmationAttempt(
  row: ConfirmationAttemptRow,
  actorName: string,
): OrderConfirmationAttempt {
  return {
    id: row.id,
    orderId: row.orderId,
    attemptedAt: row.attemptedAt.toISOString(),
    actorId: row.actorId,
    actorName,
    channel: row.channel,
    outcome: row.outcome,
    reason: row.reason,
    nextAttemptAt: row.nextAttemptAt?.toISOString() ?? null,
  };
}
