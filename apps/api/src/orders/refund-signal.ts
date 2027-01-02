import {
  CURRENCY,
  OrderRefundSignalSchema,
  type OrderRefundSignal,
} from "@lkfashionmart/contracts";

/**
 * Build the refund signal for one order from its recorded payments and
 * lines. Pure and PII-free by construction: the only identifiers are the
 * order reference (the GA4 transaction_id) and item SKUs/ids.
 */
export function buildRefundSignal(input: {
  reference: string;
  isTest: boolean;
  payments: readonly { kind: string; amountBdt: number }[];
  lines: readonly { itemId: string; quantity: number }[];
}): OrderRefundSignal {
  const valueBdt = input.payments
    .filter(
      (payment) =>
        payment.kind === "refund" || payment.kind === "return_refund",
    )
    .reduce((total, payment) => total + payment.amountBdt, 0);
  return OrderRefundSignalSchema.parse({
    event: "refund",
    transactionId: input.reference,
    currency: CURRENCY,
    valueBdt,
    items: input.lines.map((line) => ({
      itemId: line.itemId,
      quantity: line.quantity,
    })),
    suppressedReason: input.isTest
      ? "test_order"
      : valueBdt === 0
        ? "no_refund_recorded"
        : null,
  });
}

/** The signal endpoint stays dark until the owner enables it. */
export function refundSignalEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env.ANALYTICS_REFUND_SIGNAL_ENABLED === "true";
}
