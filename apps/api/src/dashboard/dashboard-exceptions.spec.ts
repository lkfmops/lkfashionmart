import { describe, expect, it } from "vitest";
import { toDashboardException } from "./dashboard.service.js";

describe("dashboard exception row mapping", () => {
  it("maps a collection discrepancy with amounts and age", () => {
    expect(
      toDashboardException({
        kind: "collection_discrepancy",
        source_id: "11111111-1111-4111-8111-111111111111",
        order_id: "11111111-1111-4111-8111-111111111111",
        order_reference: "ORD-026-00001",
        consignment_id: "DA123",
        detail: "COD amount differs from due or courier report",
        since_at: "2026-12-26 06:00:00+00",
        age_hours: "49",
        cod_amount_due_bdt: "500",
        collected_amount_bdt: "450",
      }),
    ).toEqual({
      id: "collection_discrepancy:11111111-1111-4111-8111-111111111111",
      kind: "collection_discrepancy",
      orderId: "11111111-1111-4111-8111-111111111111",
      orderReference: "ORD-026-00001",
      consignmentId: "DA123",
      detail: "COD amount differs from due or courier report",
      sinceAt: "2026-12-26T06:00:00.000Z",
      ageHours: 49,
      codAmountDueBdt: 500,
      collectedAmountBdt: 450,
    });
  });

  it("keeps unmatched Pathao issues order-free with null amounts", () => {
    const row = toDashboardException({
      kind: "pathao_issue",
      source_id: "22222222-2222-4222-8222-222222222222",
      order_id: null,
      order_reference: null,
      consignment_id: null,
      detail: "order.delivered · unmatched",
      since_at: "2026-12-28 06:00:00+00",
      age_hours: "0",
      cod_amount_due_bdt: null,
      collected_amount_bdt: null,
    });
    expect(row.orderId).toBeNull();
    expect(row.codAmountDueBdt).toBeNull();
    expect(row.collectedAmountBdt).toBeNull();
  });
});
