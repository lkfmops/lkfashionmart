import type { OrderReturnOutcome } from "@lkfashionmart/contracts";

export type ReturnGateRecord = {
  status: string;
  outcome: OrderReturnOutcome | null;
  items: { variantId: string; quantity: number }[];
};

/** Quantities inspected as restockable, per variant. */
export function inspectedRestockableQuantities(
  returns: readonly ReturnGateRecord[],
): Map<string, number> {
  const quantities = new Map<string, number>();
  for (const record of returns) {
    if (record.outcome !== "restockable") continue;
    for (const item of record.items) {
      quantities.set(
        item.variantId,
        (quantities.get(item.variantId) ?? 0) + item.quantity,
      );
    }
  }
  return quantities;
}

/** Whether an inspected return allows money back (refund or exchange). */
export function hasMoneyBackReturn(
  returns: readonly ReturnGateRecord[],
): boolean {
  return returns.some(
    (record) =>
      record.outcome === "restockable" ||
      record.outcome === "refund_only" ||
      record.outcome === "exchange",
  );
}

export const RETURN_GATE_MESSAGE =
  "Record the return and its inspection outcome first: restock needs an inspected restockable return, and a return refund/exchange needs an inspected return that allows money back.";
