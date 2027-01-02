import { describe, expect, it } from "vitest";
import {
  hasMoneyBackReturn,
  inspectedRestockableQuantities,
} from "./returns-gate.js";

const v = "00000000-0000-4000-8000-000000000001";
describe("returns inspection gate", () => {
  it("only inspected restockable quantities can restock", () => {
    const quantities = inspectedRestockableQuantities([
      {
        status: "received",
        outcome: null,
        items: [{ variantId: v, quantity: 5 }],
      },
      {
        status: "inspected",
        outcome: "restockable",
        items: [{ variantId: v, quantity: 2 }],
      },
      {
        status: "inspected",
        outcome: "refund_only",
        items: [{ variantId: v, quantity: 3 }],
      },
    ]);
    expect(quantities.get(v)).toBe(2);
  });
  it("money back needs an allowing outcome", () => {
    expect(hasMoneyBackReturn([])).toBe(false);
    expect(
      hasMoneyBackReturn([
        { status: "inspected", outcome: "rejected", items: [] },
      ]),
    ).toBe(false);
    expect(
      hasMoneyBackReturn([
        { status: "inspected", outcome: "refund_only", items: [] },
      ]),
    ).toBe(true);
  });
});
