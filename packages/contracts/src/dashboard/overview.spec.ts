import { describe, expect, it } from "vitest";
import {
  dashboardAgeBucketForHours,
  dashboardAgeBucketTotal,
  dashboardNetRecordedPaymentsBdt,
  DashboardExceptionsSchema,
  DashboardOverviewSchema,
} from "./overview.js";

const overview = {
  range: "7d",
  timezone: "Asia/Dhaka",
  from: "2026-12-13",
  through: "2026-12-19",
  summary: {
    pathaoCollectedBdt: 100.75,
    staffOrders: 0,
    ordersPlaced: 0,
    cancelledOrders: 0,
    orderValueBdt: 0,
    codReconciledBdt: 0,
    advanceReceivedBdt: 0,
    refundedBdt: 0,
    reconciliationChanges: 0,
  },
  operations: {
    delivered: 0,
    returned: 0,
    heldAfterOutcome: 0,
    awaitingStaffAction: 0,
    awaitingDispatch: 0,
    inDelivery: 0,
    deliveryOutcomeOrders: 0,
    collectionDiscrepancies: 0,
    heldStockAge: { under24h: 2, from24To48h: 1, over48h: 3 },
    collectionAgeing: {
      discrepancy: { under24h: 0, from24To48h: 0, over48h: 1 },
      uncollectedDelivered: { under24h: 4, from24To48h: 0, over48h: 0 },
    },
  },
  daily: Array.from({ length: 7 }, (_, index) => ({
    date: `2026-12-${13 + index}`,
    ordersPlaced: 0,
    orderValueBdt: 0,
    codReconciledBdt: 0,
  })),
  topProducts: [],
};

describe("dashboard financial amounts", () => {
  it("calculates a safe final net without rounding an unsafe intermediate sum", () => {
    const summary = {
      ...overview.summary,
      codReconciledBdt: Number.MAX_SAFE_INTEGER - 1,
      advanceReceivedBdt: 3,
      refundedBdt: 2,
    };
    expect(dashboardNetRecordedPaymentsBdt(summary)).toBe(
      Number.MAX_SAFE_INTEGER,
    );
    expect(
      DashboardOverviewSchema.safeParse({ ...overview, summary }).success,
    ).toBe(true);
  });

  it("allows negative net corrections and decimal courier reports", () => {
    expect(
      dashboardNetRecordedPaymentsBdt({
        codReconciledBdt: 7,
        advanceReceivedBdt: 5,
        refundedBdt: 20,
      }),
    ).toBe(-8);
    expect(DashboardOverviewSchema.safeParse(overview).success).toBe(true);
  });

  it("rejects net amounts outside the safe range instead of rounding them", () => {
    const summary = {
      ...overview.summary,
      codReconciledBdt: Number.MAX_SAFE_INTEGER,
      advanceReceivedBdt: 1,
    };
    expect(dashboardNetRecordedPaymentsBdt(summary)).toBeNull();
    expect(
      DashboardOverviewSchema.safeParse({ ...overview, summary }).success,
    ).toBe(false);
  });
});

describe("dashboard ageing and exception queue", () => {
  it("buckets ages at the 24h and 48h boundaries", () => {
    expect(dashboardAgeBucketForHours(0)).toBe("under24h");
    expect(dashboardAgeBucketForHours(23)).toBe("under24h");
    expect(dashboardAgeBucketForHours(24)).toBe("from24To48h");
    expect(dashboardAgeBucketForHours(47)).toBe("from24To48h");
    expect(dashboardAgeBucketForHours(48)).toBe("over48h");
    expect(
      dashboardAgeBucketTotal({ under24h: 2, from24To48h: 1, over48h: 3 }),
    ).toBe(6);
  });

  it("accepts a unified exception row and rejects unknown kinds", () => {
    const queue = {
      generatedAt: "2026-12-28T06:00:00.000Z",
      counts: {
        pathao_issue: 1,
        order_hold: 0,
        courier_hold: 0,
        returning: 0,
        stuck_dispatch: 0,
        held_after_outcome: 0,
        collection_discrepancy: 0,
        uncollected_delivered: 0,
      },
      items: [
        {
          id: "pathao_issue:11111111-1111-4111-8111-111111111111",
          kind: "pathao_issue",
          orderId: null,
          orderReference: null,
          consignmentId: "DA123",
          detail: "order.delivered · reconciliation_required",
          sinceAt: "2026-12-26T06:00:00.000Z",
          ageHours: 48,
          codAmountDueBdt: null,
          collectedAmountBdt: null,
        },
      ],
      truncated: false,
    };
    expect(DashboardExceptionsSchema.safeParse(queue).success).toBe(true);
    expect(
      DashboardExceptionsSchema.safeParse({
        ...queue,
        items: [{ ...queue.items[0], kind: "invented" }],
      }).success,
    ).toBe(false);
  });
});
