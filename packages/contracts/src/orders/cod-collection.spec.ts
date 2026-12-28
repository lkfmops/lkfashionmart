import { describe, expect, it } from "vitest";
import {
  CodCollectionEventInputSchema,
  CodCollectionEventListQuerySchema,
  CodCollectionEventListSchema,
} from "./cod-collection.js";

const baseInput = {
  state: "collected",
  amountBdt: 250,
  orderId: "11111111-1111-4111-8111-111111111111",
  consignmentRef: "CN-12345",
  idempotencyKey: "22222222-2222-4222-8222-222222222222",
  occurredAt: "2026-12-28T10:00:00+06:00",
  note: null,
} as const;

describe("CodCollectionEventInputSchema", () => {
  it("accepts every ledger state", () => {
    for (const state of [
      "delivered",
      "collected",
      "remitted",
      "bank_received",
      "discrepancy",
    ] as const) {
      const parsed = CodCollectionEventInputSchema.parse({
        ...baseInput,
        state,
        note: state === "discrepancy" ? "Courier collected ৳20 less." : null,
      });
      expect(parsed.state).toBe(state);
    }
  });

  it("allows a batch remittance anchored only by consignment reference", () => {
    const parsed = CodCollectionEventInputSchema.parse({
      ...baseInput,
      state: "remitted",
      orderId: null,
    });
    expect(parsed.orderId).toBeNull();
    expect(parsed.consignmentRef).toBe("CN-12345");
  });

  it("defaults order, consignment reference and note to null", () => {
    const parsed = CodCollectionEventInputSchema.parse({
      state: "delivered",
      amountBdt: 0,
      orderId: baseInput.orderId,
      idempotencyKey: baseInput.idempotencyKey,
      occurredAt: baseInput.occurredAt,
    });
    expect(parsed.consignmentRef).toBeNull();
    expect(parsed.note).toBeNull();
  });

  it("rejects an event anchored to neither an order nor a consignment", () => {
    const result = CodCollectionEventInputSchema.safeParse({
      ...baseInput,
      orderId: null,
      consignmentRef: null,
    });
    expect(result.success).toBe(false);
  });

  it("requires a note for a discrepancy", () => {
    expect(
      CodCollectionEventInputSchema.safeParse({
        ...baseInput,
        state: "discrepancy",
        note: null,
      }).success,
    ).toBe(false);
    expect(
      CodCollectionEventInputSchema.safeParse({
        ...baseInput,
        state: "discrepancy",
        note: "Bank credit was ৳120 short of the remittance.",
      }).success,
    ).toBe(true);
  });

  it("rejects negative, fractional and unknown-state amounts", () => {
    for (const patch of [
      { amountBdt: -1 },
      { amountBdt: 10.5 },
      { state: "paid" },
      { idempotencyKey: "not-a-uuid" },
      { occurredAt: "28 Dec 2026" },
    ]) {
      expect(
        CodCollectionEventInputSchema.safeParse({ ...baseInput, ...patch })
          .success,
      ).toBe(false);
    }
  });
});

describe("CodCollectionEventListQuerySchema", () => {
  it("coerces pagination and keeps filters optional", () => {
    expect(CodCollectionEventListQuerySchema.parse({})).toEqual({
      limit: 20,
      offset: 0,
    });
    expect(
      CodCollectionEventListQuerySchema.parse({
        limit: "5",
        offset: "10",
        state: "bank_received",
      }),
    ).toEqual({ limit: 5, offset: 10, state: "bank_received" });
  });
});

describe("CodCollectionEventListSchema", () => {
  it("accepts events with per-state recorded totals", () => {
    const parsed = CodCollectionEventListSchema.parse({
      events: [
        {
          id: "33333333-3333-4333-8333-333333333333",
          state: "bank_received",
          amountBdt: 250,
          orderId: null,
          orderReference: null,
          consignmentRef: "CN-12345",
          idempotencyKey: baseInput.idempotencyKey,
          actorId: "staff-1",
          actorName: "Staff One",
          occurredAt: "2026-12-28T04:00:00.000Z",
          note: null,
          createdAt: "2026-12-28T04:05:00.000Z",
        },
      ],
      totals: [{ state: "bank_received", eventCount: 1, totalAmountBdt: 250 }],
      limit: 20,
      offset: 0,
      hasMore: false,
      nextOffset: null,
    });
    expect(parsed.totals[0]?.totalAmountBdt).toBe(250);
  });
});
