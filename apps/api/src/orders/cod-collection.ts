import { UnprocessableEntityException } from "@nestjs/common";
import {
  CodCollectionStateSchema,
  type CodCollectionEvent,
  type CodCollectionEventInput,
  type CodCollectionStateTotal,
} from "@lkfashionmart/contracts";
import type { codCollectionEvent } from "./orders-schema.js";

type CodCollectionEventRow = typeof codCollectionEvent.$inferSelect;

/**
 * A money event cannot have happened in the future. Staff copy the time
 * from the courier or bank record, so a future time is a typing error and
 * needs a clear message instead of a silently wrong ledger entry.
 */
export function assertCodCollectionOccurredAtNotFuture(
  input: Pick<CodCollectionEventInput, "occurredAt">,
  now: Date,
): void {
  if (Date.parse(input.occurredAt) > now.getTime()) {
    throw new UnprocessableEntityException(
      "The time this money event happened cannot be in the future.",
      { errorCode: "COD_COLLECTION_OCCURRED_AT_IN_FUTURE" },
    );
  }
}

/**
 * Whether a stored event is exactly the event an idempotency-key retry is
 * trying to record. The actor is deliberately not compared: the same
 * intended event re-submitted by another staff member is still a replay,
 * while any difference in the money facts is a key collision.
 */
export function codCollectionPayloadMatches(
  row: CodCollectionEventRow,
  input: CodCollectionEventInput,
): boolean {
  return (
    row.state === input.state &&
    row.amountBdt === input.amountBdt &&
    row.orderId === input.orderId &&
    row.consignmentRef === input.consignmentRef &&
    row.occurredAt.getTime() === Date.parse(input.occurredAt) &&
    row.note === input.note
  );
}

export function toCodCollectionEvent(
  row: CodCollectionEventRow,
  actorName: string,
  orderReference: string | null,
): CodCollectionEvent {
  return {
    id: row.id,
    state: row.state,
    amountBdt: row.amountBdt,
    orderId: row.orderId,
    orderReference,
    consignmentRef: row.consignmentRef,
    idempotencyKey: row.idempotencyKey,
    actorId: row.actorId,
    actorName,
    occurredAt: row.occurredAt.toISOString(),
    note: row.note,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Totals for every state, in ledger order, with zero for states that have
 * no recorded events yet so a missing step is visible instead of absent.
 */
export function completeCodCollectionTotals(
  rows: readonly CodCollectionStateTotal[],
): CodCollectionStateTotal[] {
  const byState = new Map(rows.map((row) => [row.state, row]));
  return CodCollectionStateSchema.options.map(
    (state) =>
      byState.get(state) ?? { state, eventCount: 0, totalAmountBdt: 0 },
  );
}
