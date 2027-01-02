import { describe, expect, it } from "vitest";
import {
  codStateOrderViolation,
  deriveCodExceptions,
  ledgerStage,
} from "./cod-reconciliation.js";

describe("COD ledger state order", () => {
  it("rejects skipping a stage, allows order and discrepancy", () => {
    expect(codStateOrderViolation({}, "collected")).toContain("delivered");
    expect(codStateOrderViolation({ delivered: 1090 }, "collected")).toBeNull();
    expect(
      codStateOrderViolation({ delivered: 1090 }, "bank_received"),
    ).toContain("remitted");
    expect(codStateOrderViolation({}, "discrepancy")).toBeNull();
    expect(codStateOrderViolation({}, "delivered")).toBeNull();
  });
});

describe("COD reconciliation derivation", () => {
  const base = {
    codAmountDueBdt: 1090,
    orderCollectionStatus: "collected" as const,
    orderCollectedAmountBdt: 1090,
    fulfillmentDelivered: true,
  };
  it("clean full chain has no exceptions", () => {
    expect(
      deriveCodExceptions({
        ...base,
        totals: {
          delivered: 1090,
          collected: 1090,
          remitted: 1090,
          bank_received: 1090,
        },
      }),
    ).toEqual([]);
    expect(ledgerStage({ delivered: 1, collected: 1 })).toBe("collected");
  });
  it("flags each drift type", () => {
    expect(
      deriveCodExceptions({
        ...base,
        orderCollectionStatus: "uncollected",
        orderCollectedAmountBdt: null,
        totals: {},
      }),
    ).toContain("delivered_not_collected");
    expect(
      deriveCodExceptions({
        ...base,
        totals: { delivered: 1090, collected: 1090 },
      }),
    ).toContain("collected_not_remitted");
    expect(
      deriveCodExceptions({
        ...base,
        totals: { delivered: 1090, collected: 1000, remitted: 1000 },
      }),
    ).toEqual(
      expect.arrayContaining(["amount_mismatch", "remitted_not_bank_received"]),
    );
    expect(
      deriveCodExceptions({
        ...base,
        orderCollectionStatus: "uncollected",
        orderCollectedAmountBdt: null,
        totals: {
          delivered: 1090,
          collected: 1090,
          remitted: 1090,
          bank_received: 1090,
        },
      }),
    ).toContain("ledger_collected_order_uncollected");
    expect(deriveCodExceptions({ ...base, totals: {} })).toContain(
      "order_collected_ledger_missing",
    );
    expect(
      deriveCodExceptions({ ...base, totals: { bank_received: 1090 } }),
    ).toContain("state_out_of_order");
  });
});
