import { describe, expect, it } from "vitest";
import {
  isStaleNonTerminalBooking,
  pathaoEventFromStatus,
  progressFromStatus,
  PATHAO_RECONCILIATION_STALE_MS,
} from "./pathao-status.js";

describe("Pathao status mapping variants", () => {
  it("maps the live sorting-hub spelling that froze ORD-026-00321", () => {
    expect(pathaoEventFromStatus("On_the_way_to_Sorting HUB")).toBe(
      "order.in-transit",
    );
    expect(progressFromStatus("On_the_way_to_Sorting HUB")).toBe("in_transit");
    expect(progressFromStatus("on the way to sorting hub")).toBe("in_transit");
    expect(progressFromStatus("At the Sorting Hub")).toBe("in_transit");
  });

  it("maps documented labels and Merchant Panel spellings", () => {
    const cases: ReadonlyArray<readonly [string, string]> = [
      ["Pending", "booked"],
      ["Order Created", "booked"],
      ["Pickup Requested", "booked"],
      ["Assigned For Pickup", "booked"],
      ["Pickup", "pickup"],
      ["Picked up", "pickup"],
      ["Pickup Failed", "pickup_failed"],
      ["Pickup Cancel", "cancelled"],
      ["Pickup Cancelled", "cancelled"],
      ["In Transit", "in_transit"],
      ["On the Way To Delivery Hub", "in_transit"],
      ["Received at Last Mile Hub", "in_transit"],
      ["Ready for delivery", "out_for_delivery"],
      ["Assigned for Delivery", "out_for_delivery"],
      ["Delivered", "delivered"],
      ["Partial Delivery", "partial_delivery"],
      ["Delivery Failed", "delivery_failed"],
      ["On Hold", "on_hold"],
      ["Pickup_On_Hold", "on_hold"],
      ["Return", "returning"],
      ["Return Id Created", "returning"],
      ["Return In Transit", "returning"],
      ["Returned To Merchant", "returned"],
      ["Paid Return", "returned"],
      ["Cancelled", "cancelled"],
      ["Order_Cancelled", "cancelled"],
    ];
    for (const [status, progress] of cases) {
      expect(progressFromStatus(status), status).toBe(progress);
    }
  });

  it("returns null for unknown statuses so callers open a review issue", () => {
    expect(pathaoEventFromStatus("Teleporting")).toBeNull();
    expect(progressFromStatus("Teleporting")).toBeNull();
    expect(progressFromStatus(null)).toBeNull();
    expect(progressFromStatus("")).toBeNull();
  });
});

describe("Pathao reconciliation selection", () => {
  const now = new Date("2026-12-21T12:00:00Z");
  const stale = new Date(now.getTime() - PATHAO_RECONCILIATION_STALE_MS);
  const fresh = new Date(now.getTime() - 60_000);
  const base = {
    status: "booked",
    consignmentId: "DA211226XXXXXX",
    trackingProgress: "booked",
    updatedAt: stale,
  };

  it("selects stale non-terminal bookings only", () => {
    expect(isStaleNonTerminalBooking(base, now)).toBe(true);
    expect(
      isStaleNonTerminalBooking(
        { ...base, trackingProgress: "in_transit" },
        now,
      ),
    ).toBe(true);
    expect(
      isStaleNonTerminalBooking(
        { ...base, trackingProgress: "out_for_delivery" },
        now,
      ),
    ).toBe(true);
    expect(isStaleNonTerminalBooking({ ...base, updatedAt: fresh }, now)).toBe(
      false,
    );
  });

  it("excludes terminal, unbooked, and already-queued bookings", () => {
    for (const trackingProgress of [
      "delivered",
      "returned",
      "cancelled",
      "reconciliation_required",
    ]) {
      expect(
        isStaleNonTerminalBooking({ ...base, trackingProgress }, now),
        trackingProgress,
      ).toBe(false);
    }
    expect(
      isStaleNonTerminalBooking({ ...base, consignmentId: null }, now),
    ).toBe(false);
    expect(
      isStaleNonTerminalBooking({ ...base, status: "cancelled" }, now),
    ).toBe(false);
  });
});
