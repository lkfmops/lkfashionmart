import { describe, expect, it } from "vitest";
import {
  ReportingDailySummaryQuerySchema,
  ReportingOrdersQuerySchema,
} from "./index.js";
import {
  ManualOrderInputSchema,
  OrderStatusUpdateInputSchema,
} from "../orders/index.js";

describe("reporting contracts", () => {
  it("accepts a valid Dhaka date range and rejects reversed ranges", () => {
    expect(
      ReportingDailySummaryQuerySchema.parse({
        from: "2026-12-01",
        to: "2026-12-19",
      }),
    ).toEqual({ from: "2026-12-01", to: "2026-12-19" });
    expect(() =>
      ReportingDailySummaryQuerySchema.parse({
        from: "2026-12-19",
        to: "2026-12-01",
      }),
    ).toThrow();
  });

  it("defaults orders pagination and validates channel filter", () => {
    const query = ReportingOrdersQuerySchema.parse({
      from: "2026-12-01",
      to: "2026-12-19",
      channel: "whatsapp",
    });
    expect(query.limit).toBeGreaterThan(0);
    expect(query.channel).toBe("whatsapp");
    expect(() =>
      ReportingOrdersQuerySchema.parse({
        from: "2026-12-01",
        to: "2026-12-19",
        channel: "tiktok",
      }),
    ).toThrow();
  });
});

describe("capture contracts", () => {
  it("requires a reason code when cancelling or holding", () => {
    expect(() =>
      OrderStatusUpdateInputSchema.parse({
        status: "cancelled",
        reason: "Customer changed mind",
      }),
    ).toThrow();
    expect(
      OrderStatusUpdateInputSchema.parse({
        status: "cancelled",
        reasonCode: "C2",
        reason: "Customer changed mind",
      }),
    ).toMatchObject({ reasonCode: "C2" });
    expect(
      OrderStatusUpdateInputSchema.parse({
        status: "cancelled",
        reasonCode: "C2",
      }),
    ).toMatchObject({ reasonCode: "C2" });
    expect(
      OrderStatusUpdateInputSchema.parse({
        status: "on_hold",
        reasonCode: "H2",
      }),
    ).toMatchObject({ reasonCode: "H2" });
    expect(() =>
      OrderStatusUpdateInputSchema.parse({
        status: "on_hold",
        reasonCode: "C1",
      }),
    ).toThrow();
  });

  it("requires channel on manual orders", () => {
    const base = {
      customerId: null,
      address: {
        recipientName: "Test Customer",
        phone: "+8801712345678",
        geographyVersion: "2026-01",
        divisionId: "00000000-0000-4000-8000-000000000001",
        districtId: "00000000-0000-4000-8000-000000000002",
        doorstepDetails: "House 1, Road 2",
      },
      lines: [],
      combos: [],
    };
    expect(() => ManualOrderInputSchema.parse(base)).toThrow();
    expect(
      ManualOrderInputSchema.parse({ ...base, channel: "whatsapp" }),
    ).toMatchObject({ channel: "whatsapp" });
  });
});
