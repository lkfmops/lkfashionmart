import { describe, expect, it } from "vitest";
import { COD_RESERVATION_DEFAULTS } from "@lkfashionmart/contracts";
import {
  isReservationExpired,
  reservationBlock,
  reservationExpiresAt,
} from "./cod-reservation.js";

const policy = { ...COD_RESERVATION_DEFAULTS, version: 1 };
const now = new Date("2027-01-10T00:00:00.000Z");
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000);

function expired(
  overrides: Partial<Parameters<typeof isReservationExpired>[0]>,
) {
  return isReservationExpired({
    policy,
    status: "pending",
    fulfillmentStatus: "not_started",
    hasPathaoClaim: false,
    updatedAt: hoursAgo(100),
    now,
    ...overrides,
  });
}

describe("COD reservation expiry", () => {
  it("uses the documented safe defaults", () => {
    expect(COD_RESERVATION_DEFAULTS).toEqual({
      enabled: true,
      pendingHours: 72,
      noAnswerHours: 120,
      onHoldHours: 168,
    });
  });

  it("expires each unconfirmed status only after its own threshold", () => {
    expect(expired({ updatedAt: hoursAgo(71) })).toBe(false);
    expect(expired({ updatedAt: hoursAgo(72) })).toBe(true);
    expect(expired({ status: "no_answer", updatedAt: hoursAgo(119) })).toBe(
      false,
    );
    expect(expired({ status: "no_answer", updatedAt: hoursAgo(120) })).toBe(
      true,
    );
    expect(expired({ status: "on_hold", updatedAt: hoursAgo(167) })).toBe(
      false,
    );
    expect(expired({ status: "on_hold", updatedAt: hoursAgo(168) })).toBe(true);
  });

  it("never expires a confirmed or cancelled order, however old", () => {
    for (const status of ["confirmed", "cancelled"]) {
      expect(
        expired({
          status,
          fulfillmentStatus: "awaiting_dispatch",
          updatedAt: hoursAgo(24 * 365),
        }),
      ).toBe(false);
    }
  });

  it("blocks expiry for Pathao claims and awaiting-dispatch holds", () => {
    expect(expired({ hasPathaoClaim: true })).toBe(false);
    expect(
      expired({ status: "on_hold", fulfillmentStatus: "awaiting_dispatch" }),
    ).toBe(false);
    expect(
      reservationBlock({
        policy,
        status: "on_hold",
        fulfillmentStatus: "awaiting_dispatch",
        hasPathaoClaim: false,
      }),
    ).toBe("awaiting_dispatch");
  });

  it("does nothing while the policy is disabled in admin", () => {
    expect(expired({ policy: { ...policy, enabled: false } })).toBe(false);
  });

  it("counts from last update, so staff activity resets the clock", () => {
    expect(reservationExpiresAt(policy, "pending", hoursAgo(1)).getTime()).toBe(
      now.getTime() + 71 * 3_600_000,
    );
  });
});
