import type {
  CodCollectionState,
  CodReconciliationException,
} from "@lkfashionmart/contracts";

/** Money order through the ledger; discrepancy is not a stage. */
export const COD_LEDGER_STAGE_ORDER: CodCollectionState[] = [
  "delivered",
  "collected",
  "remitted",
  "bank_received",
];

export type LedgerTotals = Partial<Record<CodCollectionState, number>>;

export function ledgerStage(totals: LedgerTotals): CodCollectionState | null {
  let stage: CodCollectionState | null = null;
  for (const state of COD_LEDGER_STAGE_ORDER) {
    if ((totals[state] ?? 0) > 0) stage = state;
  }
  return stage;
}

/**
 * Next state staff may record for an order-anchored event. Recording a
 * later stage before its predecessor exists is how ledger and order
 * drift apart (P1-14), so it is rejected; discrepancy may be recorded
 * at any time, and repeating the current stage (partial amounts) is
 * allowed.
 */
export function codStateOrderViolation(
  totals: LedgerTotals,
  next: CodCollectionState,
): string | null {
  if (next === "discrepancy") return null;
  const index = COD_LEDGER_STAGE_ORDER.indexOf(next);
  if (index <= 0) return null;
  const predecessor = COD_LEDGER_STAGE_ORDER[index - 1]!;
  if ((totals[predecessor] ?? 0) > 0) return null;
  return `Record "${predecessor}" for this order before "${next}": money cannot reach ${next} without ${predecessor} being recorded first. If the earlier step happened, record it from the courier/bank record; if amounts differ, record a discrepancy with a note.`;
}

export function deriveCodExceptions(input: {
  codAmountDueBdt: number;
  orderCollectionStatus: "uncollected" | "collected" | "discrepancy";
  orderCollectedAmountBdt: number | null;
  fulfillmentDelivered: boolean;
  totals: LedgerTotals;
}): CodReconciliationException[] {
  const exceptions: CodReconciliationException[] = [];
  const delivered = input.totals.delivered ?? 0;
  const collected = input.totals.collected ?? 0;
  const remitted = input.totals.remitted ?? 0;
  const bank = input.totals.bank_received ?? 0;
  const discrepancy = input.totals.discrepancy ?? 0;

  if (input.fulfillmentDelivered && delivered === 0 && collected === 0) {
    exceptions.push("delivered_not_collected");
  }
  if (collected > 0 && remitted === 0) {
    exceptions.push("collected_not_remitted");
  }
  if (remitted > 0 && bank === 0) {
    exceptions.push("remitted_not_bank_received");
  }
  const stageAmounts = [delivered, collected, remitted, bank].filter(
    (amount) => amount > 0,
  );
  if (
    stageAmounts.some((amount) => amount !== input.codAmountDueBdt) ||
    (input.orderCollectedAmountBdt !== null &&
      collected > 0 &&
      input.orderCollectedAmountBdt !== collected)
  ) {
    exceptions.push("amount_mismatch");
  }
  if (collected > 0 && input.orderCollectionStatus === "uncollected") {
    exceptions.push("ledger_collected_order_uncollected");
  }
  if (input.orderCollectionStatus !== "uncollected" && collected === 0) {
    exceptions.push("order_collected_ledger_missing");
  }
  // Historical rows recorded before state-order enforcement.
  if (
    (collected > 0 && delivered === 0) ||
    (remitted > 0 && collected === 0) ||
    (bank > 0 && remitted === 0)
  ) {
    exceptions.push("state_out_of_order");
  }
  if (discrepancy > 0 || input.orderCollectionStatus === "discrepancy") {
    exceptions.push("discrepancy_recorded");
  }
  return exceptions;
}
