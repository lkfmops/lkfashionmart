import { describe, expect, it } from "vitest";
import {
  nextOrderConfirmationAttemptAt,
  OrderConfirmationAttemptInputSchema,
  OrderConfirmationAttemptListSchema,
} from "./confirmation-attempt.js";

const nextAttemptAt = "2026-12-29T04:00:00.000Z";

describe("order confirmation attempt input", () => {
  it.each(["no_answer", "hold", "cancelled"] as const)(
    "requires a reason for %s",
    (outcome) => {
      expect(
        OrderConfirmationAttemptInputSchema.safeParse({
          channel: "call",
          outcome,
        }).success,
      ).toBe(false);
      expect(
        OrderConfirmationAttemptInputSchema.safeParse({
          channel: "call",
          outcome,
          reason: "  Customer did not pick up  ",
        }).success,
      ).toBe(true);
    },
  );

  it("allows confirmed without a reason or next attempt", () => {
    const parsed = OrderConfirmationAttemptInputSchema.parse({
      channel: "whatsapp",
      outcome: "confirmed",
    });
    expect(parsed).toEqual({
      channel: "whatsapp",
      outcome: "confirmed",
      reason: null,
      nextAttemptAt: null,
    });
  });

  it("requires the agreed time for a callback", () => {
    expect(
      OrderConfirmationAttemptInputSchema.safeParse({
        channel: "call",
        outcome: "callback",
      }).success,
    ).toBe(false);
    expect(
      OrderConfirmationAttemptInputSchema.safeParse({
        channel: "call",
        outcome: "callback",
        nextAttemptAt,
      }).success,
    ).toBe(true);
  });

  it.each(["confirmed", "cancelled"] as const)(
    "rejects a next attempt after %s",
    (outcome) => {
      expect(
        OrderConfirmationAttemptInputSchema.safeParse({
          channel: "messenger",
          outcome,
          reason: "Customer answered",
          nextAttemptAt,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects unknown channels and outcomes", () => {
    expect(
      OrderConfirmationAttemptInputSchema.safeParse({
        channel: "sms",
        outcome: "confirmed",
      }).success,
    ).toBe(false);
    expect(
      OrderConfirmationAttemptInputSchema.safeParse({
        channel: "call",
        outcome: "on_hold",
        reason: "Waiting",
      }).success,
    ).toBe(false);
  });
});

describe("nextOrderConfirmationAttemptAt", () => {
  const attempt = (id: string, attemptedAt: string, next: string | null) => ({
    id,
    attemptedAt,
    nextAttemptAt: next,
  });

  it("returns null when there are no attempts", () => {
    expect(nextOrderConfirmationAttemptAt([])).toBeNull();
  });

  it("uses the most recent attempt, not the earliest planned time", () => {
    expect(
      nextOrderConfirmationAttemptAt([
        attempt(
          "00000000-0000-4000-8000-000000000001",
          "2026-12-28T04:00:00.000Z",
          "2026-12-28T10:00:00.000Z",
        ),
        attempt(
          "00000000-0000-4000-8000-000000000002",
          "2026-12-28T06:00:00.000Z",
          nextAttemptAt,
        ),
      ]),
    ).toBe(nextAttemptAt);
  });

  it("clears the plan when the latest attempt has no next attempt", () => {
    expect(
      nextOrderConfirmationAttemptAt([
        attempt(
          "00000000-0000-4000-8000-000000000001",
          "2026-12-28T04:00:00.000Z",
          nextAttemptAt,
        ),
        attempt(
          "00000000-0000-4000-8000-000000000002",
          "2026-12-28T06:00:00.000Z",
          null,
        ),
      ]),
    ).toBeNull();
  });
});

describe("order confirmation attempt list", () => {
  it("parses a recorded attempt with its actor", () => {
    const parsed = OrderConfirmationAttemptListSchema.parse({
      attempts: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          orderId: "00000000-0000-4000-8000-000000000002",
          attemptedAt: "2026-12-28T04:00:00.000Z",
          actorId: "staff-1",
          actorName: "Staff One",
          channel: "call",
          outcome: "no_answer",
          reason: "Phone switched off",
          nextAttemptAt,
        },
      ],
      nextAttemptAt,
    });
    expect(parsed.attempts[0]?.actorName).toBe("Staff One");
    expect(parsed.nextAttemptAt).toBe(nextAttemptAt);
  });
});
