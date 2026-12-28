import { describe, expect, it } from "vitest";
import type { CodCollectionEventInput } from "@lkfashionmart/contracts";
import {
  assertCodCollectionOccurredAtNotFuture,
  codCollectionPayloadMatches,
  completeCodCollectionTotals,
  toCodCollectionEvent,
} from "./cod-collection.js";
import type { codCollectionEvent } from "./orders-schema.js";

type CodCollectionEventRow = typeof codCollectionEvent.$inferSelect;

const input: CodCollectionEventInput = {
  state: "remitted",
  amountBdt: 1250,
  orderId: null,
  consignmentRef: "CN-12345",
  idempotencyKey: "22222222-2222-4222-8222-222222222222",
  occurredAt: "2026-12-28T10:00:00+06:00",
  note: null,
};

const row: CodCollectionEventRow = {
  id: "33333333-3333-4333-8333-333333333333",
  state: "remitted",
  amountBdt: 1250,
  orderId: null,
  consignmentRef: "CN-12345",
  idempotencyKey: input.idempotencyKey,
  actorId: "staff-1",
  occurredAt: new Date("2026-12-28T04:00:00.000Z"),
  note: null,
  createdAt: new Date("2026-12-28T04:05:00.000Z"),
};

describe("assertCodCollectionOccurredAtNotFuture", () => {
  const now = new Date("2026-12-28T12:00:00+06:00");

  it("accepts past and current times", () => {
    expect(() =>
      assertCodCollectionOccurredAtNotFuture(input, now),
    ).not.toThrow();
    expect(() =>
      assertCodCollectionOccurredAtNotFuture(
        { occurredAt: now.toISOString() },
        now,
      ),
    ).not.toThrow();
  });

  it("rejects a future time", () => {
    expect(() =>
      assertCodCollectionOccurredAtNotFuture(
        { occurredAt: "2026-12-29T10:00:00+06:00" },
        now,
      ),
    ).toThrow("cannot be in the future");
  });
});

describe("codCollectionPayloadMatches", () => {
  it("matches the same money facts regardless of actor or timezone spelling", () => {
    expect(codCollectionPayloadMatches(row, input)).toBe(true);
    expect(
      codCollectionPayloadMatches(
        { ...row, actorId: "staff-2" },
        { ...input, occurredAt: "2026-12-28T04:00:00.000Z" },
      ),
    ).toBe(true);
  });

  it("rejects any difference in the money facts", () => {
    for (const patch of [
      { state: "bank_received" as const },
      { amountBdt: 1251 },
      { orderId: "11111111-1111-4111-8111-111111111111" },
      { consignmentRef: "CN-99999" },
      { consignmentRef: null },
      { occurredAt: "2026-12-28T11:00:00+06:00" },
      { note: "Recorded from the courier statement." },
    ]) {
      expect(codCollectionPayloadMatches(row, { ...input, ...patch })).toBe(
        false,
      );
    }
  });
});

describe("toCodCollectionEvent", () => {
  it("maps the row with actor name and order reference", () => {
    expect(toCodCollectionEvent(row, "Staff One", null)).toEqual({
      id: row.id,
      state: "remitted",
      amountBdt: 1250,
      orderId: null,
      orderReference: null,
      consignmentRef: "CN-12345",
      idempotencyKey: input.idempotencyKey,
      actorId: "staff-1",
      actorName: "Staff One",
      occurredAt: "2026-12-28T04:00:00.000Z",
      note: null,
      createdAt: "2026-12-28T04:05:00.000Z",
    });
  });
});

describe("completeCodCollectionTotals", () => {
  it("returns every state in ledger order, zero-filled", () => {
    expect(
      completeCodCollectionTotals([
        { state: "collected", eventCount: 2, totalAmountBdt: 500 },
        { state: "delivered", eventCount: 2, totalAmountBdt: 500 },
      ]),
    ).toEqual([
      { state: "delivered", eventCount: 2, totalAmountBdt: 500 },
      { state: "collected", eventCount: 2, totalAmountBdt: 500 },
      { state: "remitted", eventCount: 0, totalAmountBdt: 0 },
      { state: "bank_received", eventCount: 0, totalAmountBdt: 0 },
      { state: "discrepancy", eventCount: 0, totalAmountBdt: 0 },
    ]);
  });
});
