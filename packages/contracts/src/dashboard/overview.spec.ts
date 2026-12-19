import { describe, expect, it } from "vitest";
import {
  dashboardNetRecordedPaymentsBdt,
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
