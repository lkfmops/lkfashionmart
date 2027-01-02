import { describe, expect, it } from "vitest";
import { buildRefundSignal, refundSignalEnabled } from "./refund-signal.js";

const base = {
  reference: "ORD-026-00371",
  isTest: false,
  payments: [
    { kind: "advance", amountBdt: 500 },
    { kind: "refund", amountBdt: 200 },
    { kind: "return_refund", amountBdt: 340 },
  ],
  lines: [{ itemId: "KID-PB-45", quantity: 1 }],
};

describe("refund signal", () => {
  it("sums refund payments only, keyed by transaction_id, with no PII", () => {
    const signal = buildRefundSignal(base);
    expect(signal).toEqual({
      event: "refund",
      transactionId: "ORD-026-00371",
      currency: "BDT",
      valueBdt: 540,
      items: [{ itemId: "KID-PB-45", quantity: 1 }],
      suppressedReason: null,
    });
    expect(JSON.stringify(signal)).not.toMatch(/phone|email|address|name/i);
  });

  it("suppresses test orders and orders with no refund recorded", () => {
    expect(buildRefundSignal({ ...base, isTest: true }).suppressedReason).toBe(
      "test_order",
    );
    expect(buildRefundSignal({ ...base, payments: [] }).suppressedReason).toBe(
      "no_refund_recorded",
    );
  });

  it("is disabled unless explicitly enabled in the environment", () => {
    expect(refundSignalEnabled({})).toBe(false);
    expect(
      refundSignalEnabled({ ANALYTICS_REFUND_SIGNAL_ENABLED: "true" }),
    ).toBe(true);
    expect(refundSignalEnabled({ ANALYTICS_REFUND_SIGNAL_ENABLED: "1" })).toBe(
      false,
    );
  });
});
