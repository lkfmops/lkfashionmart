import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { API_V1_BASE_PATH } from "@lkfashionmart/contracts";
import { eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, vi } from "vitest";
import { checkoutDraft } from "../../src/orders/orders-schema.js";
import { resultOf, startShop, type Shop } from "./harness.js";

const DAY = 86_400;
const repository = new URL("../../../../", import.meta.url);

let shop: Shop;
beforeAll(async () => {
  shop = await startShop();
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await shop?.app.close();
});
beforeEach(async () => {
  vi.unstubAllGlobals();
  await shop.clearRateLimits();
});

/** A booked Pathao parcel that the courier has picked up. */
async function pickedUpParcel() {
  const courier = shop.simulatePathao();
  const order = await shop.simpleOrder();
  await shop.book(order.id, courier);
  await shop.syncCourier(order.id, courier, "picked");
  return { ...order, courier };
}
async function deliveredOrder() {
  const order = await shop.simpleOrder();
  await shop.handOver(order.id, "manual");
  expect(await shop.recordOutcome(order.id, "delivered")).toBe(201);
  return order;
}
async function dispatchedUnits(price: number, quantity: number, discount = 0) {
  const variantId = await shop.createVariant(5, price);
  const order = await shop.manualOrder([{ variantId, quantity }], { discount });
  await shop.handOver(order.id, "manual");
  return { ...order, variantId };
}
const netPayments = async () => {
  const { summary } = await shop.overview();
  return (
    summary.codReconciledBdt + summary.advanceReceivedBdt - summary.refundedBdt
  );
};

describe("correcting a partial delivery", () => {
  it("accepts a new count with a new reason", async () => {
    const { id, variantId } = await dispatchedUnits(500, 3);
    const accept = (quantity: number, reason: string) =>
      shop.recordOutcome(
        id,
        "partially_delivered",
        [{ variantId, quantity }],
        reason,
      );
    expect(await accept(1, "Courier receipt")).toBe(201);
    expect(await accept(2, "Corrected count")).toBe(201);
    expect((await shop.orderRow(id)).codAmountDueBdt).toBe(1080);
  });
  it("accepts a new count with the same reason", async () => {
    const { id, variantId } = await dispatchedUnits(500, 3);
    const accept = (quantity: number) =>
      shop.recordOutcome(id, "partially_delivered", [{ variantId, quantity }]);
    expect(await accept(1)).toBe(201);
    expect(await accept(2)).toEqual(201);
    expect((await shop.orderRow(id)).codAmountDueBdt).toEqual(1080);
  });
});

describe("stock after a corrected delivery", () => {
  it("allows a later full delivery when nothing was restocked", async () => {
    const { id, variantId } = await dispatchedUnits(500, 2);
    await shop.recordOutcome(id, "partially_delivered", [
      { variantId, quantity: 1 },
    ]);
    expect(await shop.recordOutcome(id, "delivered")).toBe(201);
    expect(await shop.stock(variantId)).toEqual({ onHand: 3, reserved: 0 });
  });
  it("refuses to deliver items that are already back in stock", async () => {
    const { id, variantId } = await dispatchedUnits(500, 2);
    await shop.recordOutcome(id, "partially_delivered", [
      { variantId, quantity: 1 },
    ]);
    await shop.recordInspectedReturn(id, [{ variantId, quantity: 1 }]);
    await shop.orders.restock(id, shop.staff.id, {
      items: [{ variantId, quantity: 1 }],
      expectedRestockedQuantity: 0,
    });
    expect(await shop.recordOutcome(id, "delivered")).toBe(409);
    expect(
      await shop.recordOutcome(
        id,
        "partially_delivered",
        [{ variantId, quantity: 1 }],
        "A changed note is still fine",
      ),
    ).toBe(201);
    expect(await shop.recordOutcome(id, "returned")).toBe(201);
    expect((await shop.stock(variantId)).onHand).toBe(4);
  });
});

describe("stock after a corrected combo delivery", () => {
  it("refuses to redeliver a combo item that is already back in stock", async () => {
    const combo = await shop.createCombo(1200, 5);
    const selections = combo.choices[0]!;
    const { id } = await shop.manualOrder([], {
      combos: [
        {
          lineId: randomUUID(),
          productId: combo.productId,
          comboRevision: 1,
          quantity: 1,
          selections: selections.map(({ componentId, variantId }) => ({
            componentId,
            variantId,
          })),
        },
      ],
    });
    await shop.handOver(id, "manual");
    expect(await shop.recordOutcome(id, "partially_delivered")).toBe(201);
    const [group] = (await shop.orders.getForManagement(id)).comboGroups;
    const [missing, ...received] = group!.selections;
    const record = (outcome: "incomplete" | "redelivered_complete") =>
      resultOf(
        shop.orders.recordComboFulfillmentOutcome(id, shop.staff.id, {
          groupId: group!.id,
          outcome,
          reason: "Verified with the courier",
          ...(outcome === "incomplete"
            ? {
                acceptedComponents: received.map(
                  ({ componentId, selectionIndex }) => ({
                    componentId,
                    ...(selectionIndex === undefined ? {} : { selectionIndex }),
                    quantity: 1,
                  }),
                ),
              }
            : {}),
        }),
      );
    expect(await record("incomplete")).toBe("ok");
    await shop.recordInspectedReturn(id, [
      { variantId: missing!.variantId, quantity: 1 },
    ]);
    await shop.orders.restock(id, shop.staff.id, {
      items: [{ variantId: missing!.variantId, quantity: 1 }],
      expectedRestockedQuantity: 0,
    });
    expect(await record("redelivered_complete")).toBe(409);
    expect((await shop.stock(missing!.variantId)).onHand).toBe(5);
  });
});

describe("refund before COD is recorded", () => {
  // orders.e2e-spec.ts "refunds a delivered Order and never more than the
  // customer paid" asserts this allowance, so it is intended behaviour.
  it("never exceeds the COD due", async () => {
    const { id, totalBdt } = await deliveredOrder();
    expect(await resultOf(shop.recordPayment(id, "refund", totalBdt + 1))).toBe(
      422,
    );
  });
  it("is allowed and settles once COD is recorded", async () => {
    const { id, totalBdt } = await deliveredOrder();
    const before = await netPayments();
    expect(
      await resultOf(
        shop.recordPayment(id, "refund", totalBdt, 0, "money_correction"),
      ),
    ).toBe("ok");
    expect((await netPayments()) - before).toBe(-1080);
    await shop.recordCod(id, totalBdt);
    expect((await netPayments()) - before).toBe(0);
  });
});

describe("reporting on a day with negative value", () => {
  async function reportingStatus() {
    const { from, through } = await shop.overview();
    return resultOf(shop.reporting.getDailySummary({ from, to: through }));
  }
  it("works after a refund and fewer accepted items", async () => {
    const { id, variantId } = await dispatchedUnits(500, 3);
    const day = await shop.backdate(id, 40 * DAY);
    await shop.recordOutcome(id, "partially_delivered", [
      { variantId, quantity: 2 },
    ]);
    await shop.recordInspectedReturn(
      id,
      [{ variantId, quantity: 1 }],
      "refund_only",
    );
    await shop.recordPayment(id, "refund", 1080);
    expect(await reportingStatus()).toBe("ok");
    await shop.recordOutcome(
      id,
      "partially_delivered",
      [{ variantId, quantity: 1 }],
      "Corrected count",
    );
    const daily = (await shop.overview()).daily;
    expect(daily.find(({ date }) => date === day)?.orderValueBdt).toBe(-500);
    expect(await reportingStatus()).toEqual("ok");
  });
  it("works after an over-collection is refunded", async () => {
    const { id, totalBdt } = await deliveredOrder();
    await shop.backdate(id, 50 * DAY);
    await shop.recordCod(id, totalBdt + 200);
    expect(await reportingStatus()).toBe("ok");
    await shop.recordPayment(
      id,
      "refund",
      totalBdt + 200,
      0,
      "money_correction",
    );
    expect(await reportingStatus()).toBe("ok");
  });
});

describe("Pathao delivery amounts", () => {
  it("count while Pathao still says delivered", async () => {
    const { id, totalBdt, courier } = await pickedUpParcel();
    const before = await shop.overview();
    const state = await shop.deliverWebhook(
      id,
      courier,
      "order.delivered",
      "delivered",
      totalBdt,
    );
    const after = await shop.overview();
    expect(state).toEqual(["verified", null]);
    expect(
      after.summary.pathaoCollectedBdt - before.summary.pathaoCollectedBdt,
    ).toBe(1080);
  });
  it("count after Pathao has moved on to paid", async () => {
    const { id, totalBdt, courier } = await pickedUpParcel();
    const before = await shop.overview();
    const state = await shop.deliverWebhook(
      id,
      courier,
      "order.delivered",
      "paid",
      totalBdt,
    );
    expect(state).toEqual(["verified", null]);
    await shop.syncCourier(id, courier, "paid");
    const after = await shop.overview();
    expect({
      collected:
        after.summary.pathaoCollectedBdt - before.summary.pathaoCollectedBdt,
      delivered: after.operations.delivered - before.operations.delivered,
    }).toEqual({ collected: 1080, delivered: 1 });
  });
});

describe("Pathao Sync when the delivery update never arrived", () => {
  it("asks staff to check, and leaves recorded outcomes alone", async () => {
    const { id, courier } = await pickedUpParcel();
    expect(await resultOf(shop.syncCourier(id, courier, "paid"))).toBe(409);
    expect(await resultOf(shop.syncCourier(id, courier, "paid"))).toBe(409);
    await shop.recordOutcome(id, "delivered");
    expect(await resultOf(shop.syncCourier(id, courier, "paid"))).toBe("ok");
  });
});

describe("COD discrepancies", () => {
  it("include a courier amount that differs from the staff amount", async () => {
    const { id, totalBdt, courier } = await pickedUpParcel();
    const before = await shop.overview();
    await shop.deliverWebhook(
      id,
      courier,
      "order.delivered",
      "delivered",
      totalBdt - 200,
    );
    await shop.recordOutcome(id, "delivered");
    await shop.recordCod(id, totalBdt);
    const after = await shop.overview();
    expect(
      after.summary.pathaoCollectedBdt - before.summary.pathaoCollectedBdt,
    ).toBe(880);
    expect(
      after.summary.codReconciledBdt - before.summary.codReconciledBdt,
    ).toBe(1080);
    expect(
      after.operations.collectionDiscrepancies -
        before.operations.collectionDiscrepancies,
    ).toBe(1);
    const flagged = await shop.orders.listForManagement({
      limit: 50,
      offset: 0,
      collectionStatus: "discrepancy",
    });
    expect(flagged.rows.map((row) => row.id)).toContain(id);
    expect(flagged.rows).toHaveLength(after.operations.collectionDiscrepancies);
  });
  it("include a staff amount that differs from the amount due", async () => {
    const { id, totalBdt } = await deliveredOrder();
    const before = await shop.overview();
    await shop.recordCod(id, totalBdt - 200);
    expect(
      (await shop.overview()).operations.collectionDiscrepancies -
        before.operations.collectionDiscrepancies,
    ).toBe(1);
  });
});

describe("returned Orders", () => {
  it("owe nothing when nothing was kept", async () => {
    const { id } = await dispatchedUnits(1000, 1);
    await shop.recordOutcome(id, "returned");
    expect(await resultOf(shop.recordCod(id, 1080))).toBe(409);
  });
  it("count as a sale when the customer kept and paid for an item", async () => {
    const { id, variantId, totalBdt } = await dispatchedUnits(1000, 1);
    const before = await shop.overview();
    expect(
      await shop.recordOutcome(id, "returned", [{ variantId, quantity: 1 }]),
    ).toBe(201);
    await shop.recordCod(id, totalBdt);
    const after = await shop.overview();
    expect(
      after.summary.codReconciledBdt - before.summary.codReconciledBdt,
    ).toBe(1080);
    expect(after.summary.orderValueBdt - before.summary.orderValueBdt).toEqual(
      0,
    );
  });
});

describe("reporting averages", () => {
  it("leaves cancelled and returned Orders out of the average value", async () => {
    let day = "";
    for (let index = 0; index < 10; index += 1) {
      const order = await shop.simpleOrder();
      if (index < 3) await shop.cancel(order.id);
      else await shop.handOver(order.id, "manual");
      if (index >= 3)
        await shop.recordOutcome(
          order.id,
          index < 5 ? "returned" : "delivered",
        );
      day = await shop.backdate(order.id, 20 * DAY);
    }
    const report = await shop.reportDay(day);
    expect(report).toMatchObject({ totalOrders: 10, grossValueBdt: 5 * 1080 });
    expect(report.averageOrderValueBdt).toEqual(1080);
  });
  it("leaves staff Orders out of the confirmation rate", async () => {
    let day = "";
    for (let index = 0; index < 10; index += 1) {
      const variantId = await shop.createVariant(5, 1000);
      const { id } = await shop.websiteOrder([{ variantId, quantity: 1 }]);
      if (index < 6) await shop.setStatus(id, { status: "confirmed" });
      day = await shop.backdate(id, 25 * DAY);
    }
    expect((await shop.reportDay(day)).confirmationRate).toBeCloseTo(0.6);
    for (let index = 0; index < 5; index += 1) {
      await shop.backdate((await shop.simpleOrder()).id, 25 * DAY);
    }
    expect((await shop.reportDay(day)).confirmationRate).toBeCloseTo(0.6);
  });
});

describe("customer history", () => {
  it("includes Pathao results before staff record them", async () => {
    const phone = "01899999999";
    const courier = shop.simulatePathao();
    const ids: string[] = [];
    for (const end of ["returned-to-merchant", "delivered"]) {
      const { id } = await shop.simpleOrder(1000, { phone });
      await shop.book(id, courier);
      await shop.syncCourier(id, courier, "picked");
      await shop.syncCourier(id, courier, end);
      ids.push(id);
    }
    const next = await shop.simpleOrder(1000, { phone });
    const history = async () => {
      const { customerHistory } = await shop.orders.getManagementDetail(
        next.id,
      );
      return [customerHistory!.returnedCount, customerHistory!.deliveredCount];
    };
    expect(await history()).toEqual([1, 1]);
    // Not counted twice once staff record the same outcomes.
    await shop.recordOutcome(ids[0]!, "returned");
    await shop.recordOutcome(ids[1]!, "delivered");
    expect(await history()).toEqual([1, 1]);
  });
  it("counts every delivered Order as completed", async () => {
    const phone = "01755555555";
    const deliver = async (collectedShort: number | null) => {
      const { id, totalBdt } = await shop.simpleOrder(1000, { phone });
      await shop.handOver(id, "manual");
      await shop.recordOutcome(id, "delivered");
      if (collectedShort !== null)
        await shop.recordCod(id, totalBdt - collectedShort);
    };
    const completed = async () => {
      const { id } = await shop.simpleOrder(1000, { phone });
      const list = await shop.orders.listForManagement({
        limit: 50,
        offset: 0,
        search: phone,
      });
      return list.rows.find((row) => row.id === id)!
        .customerCompletedOrderCount;
    };
    await deliver(10);
    await deliver(null);
    expect(await completed()).toEqual(2);
    await deliver(0);
    expect(await completed()).toBe(3);
  });
});

describe("courier progress", () => {
  it("puts a courier delivery in the Delivered list", async () => {
    const before = (await shop.overview()).operations.delivered;
    const { id, courier } = await pickedUpParcel();
    await shop.syncCourier(id, courier, "delivered");
    expect((await shop.overview()).operations.delivered - before).toBe(1);
    const listed = async () =>
      (
        await shop.orders.listForManagement({
          limit: 50,
          offset: 0,
          fulfillmentStatus: "delivered",
        })
      ).rows.some((row) => row.id === id);
    expect(await listed()).toEqual(true);
    await shop.recordOutcome(id, "delivered");
    expect(await listed()).toBe(true);
  });
  it("leaves a hold before pickup awaiting dispatch", async () => {
    const before = (await shop.overview()).operations.awaitingDispatch;
    const courier = shop.simulatePathao();
    const { id } = await shop.simpleOrder();
    await shop.book(id, courier);
    await shop.syncCourier(id, courier, "Pickup_On_Hold");
    const after = (await shop.overview()).operations.awaitingDispatch;
    expect(after - before).toBe(1);
  });
  it("keeps a mid-route hold in delivery", async () => {
    const start = (await shop.overview()).operations;
    const { id, courier } = await pickedUpParcel();
    const change = async () => {
      const now = (await shop.overview()).operations;
      return {
        awaiting: now.awaitingDispatch - start.awaitingDispatch,
        moving: now.inDelivery - start.inDelivery,
      };
    };
    await shop.syncCourier(id, courier, "in-transit");
    expect(await change()).toEqual({ awaiting: 0, moving: 1 });
    await shop.syncCourier(id, courier, "on-hold");
    expect(await change()).toEqual({ awaiting: 0, moving: 1 });
    expect(await change()).toEqual({ awaiting: 0, moving: 1 });
  });
});

describe("campaign attribution", () => {
  async function capture(campaign: string) {
    vi.resetModules();
    const storage = new Map<string, string>();
    vi.stubGlobal("window", {
      location: {
        search: `?${new URLSearchParams({ utm_source: "facebook", utm_campaign: campaign })}`,
      },
      sessionStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
      },
    });
    const path = new URL("apps/web/src/features/analytics/utm.ts", repository)
      .href;
    const web = (await import(/* @vite-ignore */ path)) as {
      captureUtmAttribution: () => { utmCampaign: string | null };
    };
    return web.captureUtmAttribution().utmCampaign;
  }
  it("keeps common campaign names", async () => {
    expect(await capture("eid_sale 2026")).toBe("eid_sale 2026");
    for (const name of [
      "Eid Sale | Retarget",
      "New Campaign (Dec)",
      "Sales/Conversion",
      "A&B test",
      "ঈদ অফার",
    ]) {
      expect(await capture(name)).toEqual(name);
    }
  });
  it("never mixes two visits in one checkout", async () => {
    const variantId = await shop.createVariant(5, 1000);
    const { cookie } = await shop.guestCart([{ variantId, quantity: 1 }]);
    const first = await shop.saveDraft(cookie, {
      utm: { utmSource: "facebook", utmMedium: null, utmCampaign: null },
    });
    await shop.saveDraft(cookie, {
      recipientName: "Changed Name",
      expectedVersion: first.body.version,
      utm: { utmSource: "google", utmMedium: "cpc", utmCampaign: "winter" },
    });
    const [draft] = await shop.database.db
      .select()
      .from(checkoutDraft)
      .where(eq(checkoutDraft.id, first.body.id));
    expect([draft!.utmSource, draft!.utmMedium, draft!.utmCampaign]).toEqual([
      "facebook",
      null,
      null,
    ]);
  });
});

describe("reporting API access", () => {
  const token = "audit-token-".repeat(4);
  const tokenHash = createHash("sha256").update(token).digest("hex");
  async function call(hash: string | null, cookie = "", bearer = token) {
    const previous = process.env.REPORTING_SERVICE_TOKEN_SHA256;
    if (hash === null) delete process.env.REPORTING_SERVICE_TOKEN_SHA256;
    else process.env.REPORTING_SERVICE_TOKEN_SHA256 = hash;
    try {
      const response = await request(shop.app.getHttpServer())
        .get(`${API_V1_BASE_PATH}/reporting/products`)
        .set("Cookie", cookie)
        .set("Authorization", `Bearer ${bearer}`);
      return {
        status: response.status,
        // True only when the reporting token guard itself refused.
        refusedByTokenGuard: response.text.includes("REPORTING_UNAUTHORIZED"),
      };
    } finally {
      if (previous === undefined)
        delete process.env.REPORTING_SERVICE_TOKEN_SHA256;
      else process.env.REPORTING_SERVICE_TOKEN_SHA256 = previous;
    }
  }
  it("accepts a correct token without a login", async () => {
    expect(await call(tokenHash)).toEqual({
      status: 200,
      refusedByTokenGuard: false,
    });
  });
  it("needs the token even with a login", async () => {
    expect((await call(tokenHash, shop.staff.cookie)).status).toBe(200);
    expect(await call(null, shop.staff.cookie)).toEqual({
      status: 401,
      refusedByTokenGuard: true,
    });
  });
  it("refuses a wrong token and an unconfigured server", async () => {
    const refused = { status: 401, refusedByTokenGuard: true };
    expect(await call(tokenHash, "", `${token}x`)).toEqual(refused);
    expect(await call(null)).toEqual(refused);
  });
  it("deploys the token hash setting", async () => {
    for (const file of [
      ".github/workflows/release.yml",
      "infrastructure/docker/render-config.sh",
    ]) {
      expect(await readFile(new URL(file, repository), "utf8")).toContain(
        "REPORTING_SERVICE_TOKEN_SHA256",
      );
    }
  });
});

describe("reporting order export", () => {
  const list = async (limit: number, offset: number) => {
    const { from, through } = await shop.overview();
    return (
      await shop.reporting.listOrders({ from, to: through, limit, offset })
    ).rows;
  };
  it("updates updatedAt when the courier delivers", async () => {
    const { id, courier } = await pickedUpParcel();
    const { reference } = await shop.orderRow(id);
    const exported = async () =>
      (await list(100, 0)).find((row) => row.reference === reference)!;
    const before = await exported();
    await shop.syncCourier(id, courier, "delivered");
    const after = await exported();
    expect([before.fulfillmentStatus, after.fulfillmentStatus]).toEqual([
      "dispatched",
      "delivered",
    ]);
    expect(after.updatedAt !== before.updatedAt).toEqual(true);
  });
  it("does not repeat a row when an Order arrives between pages", async () => {
    await shop.simpleOrder();
    const [first] = await list(1, 0);
    await shop.simpleOrder();
    const [second] = await list(1, 1);
    expect(second!.reference === first!.reference).toEqual(false);
  });
});

describe("abandoned checkout timer", () => {
  // abandoned-checkout-capture.md: "Only a real form/cart change advances
  // last_customer_activity_at".
  async function saveTwice(withQuote: boolean) {
    const variantId = await shop.createVariant(5, 1000);
    const cart = await shop.guestCart([{ variantId, quantity: 1 }]);
    const body = withQuote ? { quoteId: cart.quoteId } : {};
    const { id, version } = (await shop.saveDraft(cart.cookie, body)).body;
    const activity = async () => {
      const [draft] = await shop.database.db
        .select()
        .from(checkoutDraft)
        .where(eq(checkoutDraft.id, id));
      return draft!.lastCustomerActivityAt.getTime();
    };
    const before = await activity();
    await shop.saveDraft(cart.cookie, { ...body, expectedVersion: version });
    return (await activity()) !== before;
  }
  it("ignores an unchanged draft without a delivery quote", async () => {
    expect(await saveTwice(false)).toBe(false);
  });
  it("ignores an unchanged draft with a delivery quote", async () => {
    expect(await saveTwice(true)).toEqual(false);
  });
});

describe("reporting totals for partial deliveries", () => {
  it("count only the discount the customer received", async () => {
    // 3 x 500 with 300 off; customer keeps 1, so 100 of the discount applies.
    const { id, variantId } = await dispatchedUnits(500, 3, 300);
    await shop.recordOutcome(id, "partially_delivered", [
      { variantId, quantity: 1 },
    ]);
    const report = await shop.reportDay(await shop.backdate(id, 60 * DAY));
    expect(report.grossValueBdt).toBe(500 + 80 - 100);
    expect(report.deliveryChargeTotalBdt).toBe(80);
    expect(report.discountTotalBdt).toEqual(100);
  });
});
