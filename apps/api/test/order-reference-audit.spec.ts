import { describe, expect, it } from "vitest";
import {
  auditOrderReferences,
  formatOrderReference,
} from "../src/orders/order-reference-audit.js";

const references = (from: number, to: number, year = 2026) =>
  Array.from({ length: to - from + 1 }, (_, index) =>
    formatOrderReference(year, from + index),
  );

describe("Order reference audit", () => {
  it("accepts the merged store's reserved gap and names the next reference", () => {
    // Old store issued 1-292; the merge reserved 293-1292 for it by raising
    // the counter to 1292; the merged store then issued 1293-1313.
    const report = auditOrderReferences({
      counters: [{ year: 2026, lastNumber: 1313 }],
      references: [...references(1, 292), ...references(1293, 1313)],
      pathaoBookings: [
        { merchantOrderId: "ORD-026-00020", reference: "ORD-026-00020" },
        { merchantOrderId: "ORD-026-01313", reference: "ORD-026-01313" },
      ],
    });

    expect(report.ok).toBe(true);
    expect(report.years).toEqual([
      {
        prefix: "026",
        counterYear: 2026,
        counter: 1313,
        issued: 313,
        kept: 0,
        highestIssued: 1313,
        nextReference: "ORD-026-01314",
        unusedRanges: [{ from: 293, to: 1292 }],
        aboveCounter: [],
      },
    ]);
  });

  it("accepts renumbered Orders whose earlier references stay with them and with Pathao", () => {
    // After closing the gap: 1-313 issued, 1293-1313 kept as earlier references.
    const report = auditOrderReferences({
      counters: [{ year: 2026, lastNumber: 313 }],
      references: references(1, 313),
      keptReferences: references(1293, 1313),
      pathaoBookings: [
        {
          merchantOrderId: "ORD-026-01300",
          reference: "ORD-026-00300",
          previousReferences: ["ORD-026-01300"],
        },
        { merchantOrderId: "ORD-026-01301", reference: "ORD-026-00302" },
      ],
    });

    expect(report.ok).toBe(false);
    expect(report.pathaoMismatches).toEqual([
      { merchantOrderId: "ORD-026-01301", reference: "ORD-026-00302" },
    ]);
    expect(report.years[0]).toMatchObject({
      issued: 313,
      kept: 21,
      nextReference: "ORD-026-00314",
      unusedRanges: [],
      aboveCounter: [],
    });

    const reissued = auditOrderReferences({
      counters: [{ year: 2026, lastNumber: 1293 }],
      references: references(1, 1293),
      keptReferences: ["ORD-026-01293"],
      pathaoBookings: [],
    });
    expect(reissued.ok).toBe(false);
    expect(reissued.keptCollisions).toEqual(["ORD-026-01293"]);
  });

  it("flags issued numbers above the counter, which the next Orders would reuse", () => {
    // A counter lowered to 292 would hand out 293-1292 and then collide at 1293.
    const report = auditOrderReferences({
      counters: [{ year: 2026, lastNumber: 292 }],
      references: [...references(1, 292), ...references(1293, 1295)],
      pathaoBookings: [],
    });

    expect(report.ok).toBe(false);
    expect(report.years[0]).toMatchObject({
      nextReference: "ORD-026-00293",
      aboveCounter: [1293, 1294, 1295],
      unusedRanges: [],
    });
  });

  it("reports duplicates, unknown formats, legacy references and Pathao mismatches", () => {
    const report = auditOrderReferences({
      counters: [{ year: 2026, lastNumber: 3 }],
      references: [
        "ORD-026-00001",
        "ORD-026-00001",
        "ORD-026-00003",
        "AA-0123456789AB",
        "ORD-26-1",
      ],
      pathaoBookings: [
        { merchantOrderId: "ORD-026-00002", reference: "ORD-026-00003" },
      ],
    });

    expect(report.ok).toBe(false);
    expect(report.duplicateReferences).toEqual(["ORD-026-00001"]);
    expect(report.invalidReferences).toEqual(["ORD-26-1"]);
    expect(report.legacyReferences).toBe(1);
    expect(report.pathaoMismatches).toEqual([
      { merchantOrderId: "ORD-026-00002", reference: "ORD-026-00003" },
    ]);
    expect(report.years[0]?.unusedRanges).toEqual([{ from: 2, to: 2 }]);
  });

  it("keeps each Asia/Dhaka year's sequence separate across the rollover", () => {
    const report = auditOrderReferences({
      counters: [
        { year: 2026, lastNumber: 1313 },
        { year: 2027, lastNumber: 2 },
      ],
      references: [...references(1293, 1313), ...references(1, 2, 2027)],
      pathaoBookings: [],
    });

    expect(report.ok).toBe(true);
    expect(
      report.years.map(({ prefix, nextReference, issued }) => ({
        prefix,
        nextReference,
        issued,
      })),
    ).toEqual([
      { prefix: "026", nextReference: "ORD-026-01314", issued: 21 },
      { prefix: "027", nextReference: "ORD-027-00003", issued: 2 },
    ]);
  });

  it("reports a year with no counter as a collision risk and a full year as having no next reference", () => {
    const missing = auditOrderReferences({
      counters: [],
      references: ["ORD-026-00001"],
      pathaoBookings: [],
    });
    expect(missing.ok).toBe(false);
    expect(missing.years[0]).toMatchObject({
      counter: null,
      nextReference: null,
      aboveCounter: [1],
    });

    const full = auditOrderReferences({
      counters: [{ year: 2026, lastNumber: 99_999 }],
      references: ["ORD-026-99999"],
      pathaoBookings: [],
    });
    expect(full.years[0]?.nextReference).toBeNull();
  });
});
