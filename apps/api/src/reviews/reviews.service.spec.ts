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

import { reviewRequestState } from "./reviews.service.js";

describe("review request queue state", () => {
  const now = new Date("2026-12-28T12:00:00Z");
  const base = {
    dueAt: new Date("2026-12-28T00:00:00Z"),
    firstSentAt: null,
    reminderSentAt: null,
    optedOutAt: null,
    completedAt: null,
  };
  const settings = { enabled: true, reminderDays: 7 };

  it("is due only after the due date", () => {
    expect(reviewRequestState(base, settings, false, now)).toBe("due");
    expect(
      reviewRequestState(
        { ...base, dueAt: new Date("2026-12-29T00:00:00Z") },
        settings,
        false,
        now,
      ),
    ).toBeNull();
  });

  it("reminds once after the reminder delay", () => {
    const sent = {
      ...base,
      firstSentAt: new Date("2026-12-20T00:00:00Z"),
    };
    expect(reviewRequestState(sent, settings, false, now)).toBe("reminder_due");
    expect(
      reviewRequestState(
        { ...sent, reminderSentAt: now },
        settings,
        false,
        now,
      ),
    ).toBe("sent");
  });

  it("suppresses opt-outs and completes reviewed orders", () => {
    expect(
      reviewRequestState({ ...base, optedOutAt: now }, settings, false, now),
    ).toBe("suppressed");
    expect(reviewRequestState(base, settings, true, now)).toBe("completed");
  });
});
