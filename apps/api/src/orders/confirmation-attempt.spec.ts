import { describe, expect, it } from "vitest";
import {
  assertConfirmationAttemptNextAttemptAt,
  toOrderConfirmationAttempt,
} from "./confirmation-attempt.js";

const now = new Date("2026-12-28T06:00:00.000Z");

describe("assertConfirmationAttemptNextAttemptAt", () => {
  it("allows no next attempt and a future next attempt", () => {
    expect(() =>
      assertConfirmationAttemptNextAttemptAt({ nextAttemptAt: null }, now),
    ).not.toThrow();
    expect(() =>
      assertConfirmationAttemptNextAttemptAt(
        { nextAttemptAt: "2026-12-28T06:00:01.000Z" },
        now,
      ),
    ).not.toThrow();
  });

  it("rejects a next attempt that is not in the future", () => {
    for (const nextAttemptAt of [
      "2026-12-28T06:00:00.000Z",
      "2026-12-28T05:59:59.000Z",
    ]) {
      expect(() =>
        assertConfirmationAttemptNextAttemptAt({ nextAttemptAt }, now),
      ).toThrow("The next confirmation attempt must be in the future.");
    }
  });
});

describe("toOrderConfirmationAttempt", () => {
  it("maps a ledger row with the actor name to the contract shape", () => {
    expect(
      toOrderConfirmationAttempt(
        {
          id: "00000000-0000-4000-8000-000000000001",
          orderId: "00000000-0000-4000-8000-000000000002",
          attemptedAt: new Date("2026-12-28T04:00:00.000Z"),
          actorId: "staff-1",
          channel: "whatsapp",
          outcome: "callback",
          reason: null,
          nextAttemptAt: new Date("2026-12-29T04:00:00.000Z"),
        },
        "Staff One",
      ),
    ).toEqual({
      id: "00000000-0000-4000-8000-000000000001",
      orderId: "00000000-0000-4000-8000-000000000002",
      attemptedAt: "2026-12-28T04:00:00.000Z",
      actorId: "staff-1",
      actorName: "Staff One",
      channel: "whatsapp",
      outcome: "callback",
      reason: null,
      nextAttemptAt: "2026-12-29T04:00:00.000Z",
    });
  });
});
