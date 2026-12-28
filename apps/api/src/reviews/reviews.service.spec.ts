import { describe, expect, it } from "vitest";
import { selectEligibleSubjects } from "./reviews.service.js";

function row(overrides: Record<string, unknown> = {}) {
  return {
    orderLineId: "line-1",
    comboGroupId: null,
    orderId: "order-1",
    productId: "product-1",
    productName: "Live name",
    productSlug: "product-1",
    variantId: "variant-1",
    color: "Live colour",
    sizeLabel: "Live size",
    audience: "kids" as const,
    fulfillmentStatus: "delivered",
    acceptedQuantity: 1,
    comboDeliveryOutcome: null,
    productSnapshot: {
      productName: "Snapshot name",
      color: "Snapshot colour",
      sizeLabel: "5-6 Years",
    },
    liveColor: "Live colour",
    liveSizeLabel: "Live size",
    liveProductName: "Live name",
    ...overrides,
  };
}

describe("review eligibility subjects", () => {
  it("uses purchase snapshot colour, size and name", () => {
    const [subject] = selectEligibleSubjects([row()]);
    expect(subject).toMatchObject({
      productName: "Snapshot name",
      color: "Snapshot colour",
      sizeLabel: "5-6 Years",
    });
  });

  it("rejects standalone lines accepted as zero", () => {
    expect(selectEligibleSubjects([row({ acceptedQuantity: 0 })])).toHaveLength(
      0,
    );
  });

  it("creates one subject for a complete combo group", () => {
    const subjects = selectEligibleSubjects([
      row({
        orderLineId: "line-1",
        comboGroupId: "group-1",
        acceptedQuantity: null,
        comboDeliveryOutcome: "complete",
      }),
      row({
        orderLineId: "line-2",
        comboGroupId: "group-1",
        acceptedQuantity: null,
        comboDeliveryOutcome: "complete",
      }),
      row({
        orderLineId: "line-3",
        comboGroupId: "group-1",
        acceptedQuantity: null,
        comboDeliveryOutcome: "complete",
      }),
    ]);
    expect(subjects).toHaveLength(1);
    expect(subjects[0]?.comboGroupId).toBe("group-1");
  });

  it("rejects declined and incomplete combo groups", () => {
    for (const comboDeliveryOutcome of ["declined", "incomplete", "pending"]) {
      expect(
        selectEligibleSubjects([
          row({
            comboGroupId: "group-1",
            acceptedQuantity: null,
            comboDeliveryOutcome,
          }),
        ]),
      ).toHaveLength(0);
    }
  });

  it("accepts redelivered complete combos on partial orders", () => {
    expect(
      selectEligibleSubjects([
        row({
          fulfillmentStatus: "partially_delivered",
          comboGroupId: "group-1",
          acceptedQuantity: null,
          comboDeliveryOutcome: "redelivered_complete",
        }),
      ]),
    ).toHaveLength(1);
  });
});
