import { randomUUID } from "node:crypto";
import { API_V1_BASE_PATH } from "@lkfashionmart/contracts";
import { and, eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, vi } from "vitest";
import {
  pathaoBooking,
  pathaoWebhookInbox,
} from "../../src/delivery/pathao/pathao-schema.js";
import { startShop, type Shop } from "./harness.js";

/**
 * Replays the sample payloads from Pathao's Merchant Panel webhook page
 * (docs/integrations/pathao-merchant-api.md) against the real endpoint.
 */
const REASON = { reason: "This field might not be present in some cases." };
const RETURN = {
  return_consignment_id: "RL121224VS8TTJ",
  collected_amount: 60,
  ...REASON,
};
// [event, fields besides the common ones, Order Info status, resulting stage]
const ORDER_EVENTS: [string, object, string, string][] = [
  ["order.created", { delivery_fee: 83.46 }, "Pending", "booked"],
  ["order.updated", { delivery_fee: 83.46 }, "Pending", "booked"],
  [
    "order.pickup-requested",
    { delivery_fee: 83.46 },
    "Pickup_Requested",
    "booked",
  ],
  ["order.assigned-for-pickup", {}, "Assigned_for_Pickup", "booked"],
  ["order.picked", {}, "Picked", "pickup"],
  ["order.pickup-failed", {}, "Pickup_Failed", "pickup_failed"],
  ["order.pickup-cancelled", {}, "Pickup_Cancelled", "cancelled"],
  ["order.at-the-sorting-hub", {}, "At_the_Sorting_HUB", "in_transit"],
  ["order.in-transit", {}, "In_Transit", "in_transit"],
  [
    "order.received-at-last-mile-hub",
    {},
    "Received_at_Last_Mile_HUB",
    "in_transit",
  ],
  [
    "order.assigned-for-delivery",
    {},
    "Assigned_for_Delivery",
    "out_for_delivery",
  ],
  ["order.delivered", { collected_amount: 60 }, "Delivered", "delivered"],
  [
    "order.partial-delivery",
    { collected_amount: 60, ...REASON },
    "Partial_Delivery",
    "partial_delivery",
  ],
  ["order.returned", REASON, "Return", "returning"],
  ["order.delivery-failed", REASON, "Delivery_Failed", "delivery_failed"],
  ["order.on-hold", REASON, "On_Hold", "on_hold"],
  ["order.paid", { invoice_id: "121224IBW19790" }, "Payment_Invoice", "booked"],
  [
    "order.paid-return",
    { collected_amount: 60, ...REASON },
    "Paid_Return",
    "returned",
  ],
  [
    "order.exchanged",
    { collected_amount: 60, ...REASON },
    "Exchange",
    "booked",
  ],
  [
    "order.return-id-created",
    { ...RETURN, return_type: "return" },
    "Return_Id_Created",
    "returning",
  ],
  [
    "order.return-in-transit",
    { ...RETURN, return_type: "return" },
    "Return_In_Transit",
    "returning",
  ],
  [
    "order.returned-to-merchant",
    { ...RETURN, return_type: "return" },
    "Returned_To_Merchant",
    "returned",
  ],
];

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

const post = (body: object) =>
  request(shop.app.getHttpServer())
    .post(`${API_V1_BASE_PATH}/delivery/pathao/webhook`)
    .set("X-PATHAO-Signature", "pathao-test-webhook-secret")
    .send(body);

async function bookedParcel() {
  const courier = shop.simulatePathao();
  const { id } = await shop.simpleOrder();
  const consignmentId = await shop.book(id, courier);
  /** Pathao sends `event` while its Order Info says `status`. */
  async function receive(event: string, status: string, fields: object = {}) {
    courier.status = status;
    const response = await post({
      consignment_id: consignmentId,
      merchant_order_id: courier.reference,
      updated_at: "2024-12-27 23:49:43",
      timestamp: "2024-12-27T17:49:43+00:00",
      store_id: 101,
      event,
      ...fields,
    });
    await shop.pathao.processPendingWebhooks();
    const [saved] = await shop.database.db
      .select({
        state: pathaoWebhookInbox.processingState,
        error: pathaoWebhookInbox.lastErrorCode,
        stage: pathaoBooking.trackingProgress,
      })
      .from(pathaoWebhookInbox)
      .innerJoin(
        pathaoBooking,
        eq(pathaoBooking.id, pathaoWebhookInbox.bookingId),
      )
      .where(
        and(
          eq(pathaoWebhookInbox.consignmentId, consignmentId),
          eq(pathaoWebhookInbox.eventName, event),
        ),
      );
    return { response, saved };
  }
  return { id, courier, receive };
}

describe("every documented Pathao event", () => {
  it.each(ORDER_EVENTS)("%s", async (event, fields, status, stage) => {
    const { receive } = await bookedParcel();
    const { response, saved } = await receive(event, status, fields);
    expect(response.status).toBe(202);
    expect(
      response.headers["x-pathao-merchant-webhook-integration-secret"],
    ).toBe("f3992ecc-59da-4cbe-a049-a13da2018d51");
    expect(saved).toEqual({ state: "verified", error: null, stage });
  });

  it.each(["store.created", "store.updated", "webhook_integration"])(
    "%s",
    async (event) => {
      const response = await post({
        store_id: 1,
        store_name: "Test Store",
        store_address: "Test store address",
        is_active: 1,
        event,
        updated_at: "2024-12-27 23:55:34",
        timestamp: "2024-12-27T17:55:34+00:00",
      });
      expect(response.status).toBe(202);
    },
  );
});

describe("the return leg of a partial delivery", () => {
  const leg = { ...RETURN, return_type: "partial-delivery" };
  // Pathao does not document what Order Info says while the leftovers travel
  // back, so each plausible answer must leave the delivery in place.
  it.each(["Partial_Delivery", "Paid", "Returned_To_Merchant"])(
    "keeps the parcel partly delivered when Order Info says %s",
    async (status) => {
      const { id, courier, receive } = await bookedParcel();
      await receive("order.partial-delivery", "Partial_Delivery", {
        collected_amount: 60,
      });
      for (const event of [
        "order.return-id-created",
        "order.return-in-transit",
        "order.returned-to-merchant",
      ]) {
        expect((await receive(event, status, leg)).saved).toEqual({
          state: "verified",
          error: null,
          stage: "partial_delivery",
        });
      }
      const tracking = await shop.pathao.lookupCustomerTracking(
        courier.reference,
        "01712345678",
      );
      expect(tracking.timeline.map((step) => step.trackingProgress)).toEqual([
        "booked",
        "partial_delivery",
      ]);
      const synced = await shop.syncCourier(id, courier, status);
      expect(synced.trackingProgress).toBe("partial_delivery");
    },
  );
});

it("the return leg of an exchange is not a return", async () => {
  for (const status of ["Exchange", "Paid", "Returned_To_Merchant"]) {
    const { receive } = await bookedParcel();
    await receive("order.assigned-for-delivery", "Assigned_for_Delivery");
    await receive("order.exchanged", "Exchange", { collected_amount: 60 });
    const { saved } = await receive("order.returned-to-merchant", status, {
      ...RETURN,
      return_type: "exchange",
    });
    expect([status, saved]).toEqual([
      status,
      { state: "verified", error: null, stage: "out_for_delivery" },
    ]);
  }
});

it("a return that Pathao has already settled is still a return", async () => {
  for (const type of ["return", "paid-return"]) {
    const { receive } = await bookedParcel();
    await receive("order.assigned-for-delivery", "Assigned_for_Delivery");
    const { saved } = await receive("order.returned-to-merchant", "Paid", {
      ...RETURN,
      return_type: type,
    });
    expect([type, saved]).toEqual([
      type,
      { state: "verified", error: null, stage: "returned" },
    ]);
  }
});

it("the return leg of a paid return does not need staff review", async () => {
  const { receive } = await bookedParcel();
  await receive("order.paid-return", "Paid_Return", { collected_amount: 60 });
  const { saved } = await receive(
    "order.return-in-transit",
    "Return_In_Transit",
    { ...RETURN, return_type: "paid-return" },
  );
  expect(saved).toEqual({ state: "verified", error: null, stage: "returned" });
});

describe("Sync while goods travel back", () => {
  it.each(["Return_In_Transit", "Returned_To_Merchant"])(
    "does not turn an exchange into a return when Order Info says %s",
    async (status) => {
      const { id, courier, receive } = await bookedParcel();
      await receive("order.assigned-for-delivery", "Assigned_for_Delivery");
      await receive("order.exchanged", "Exchange", { collected_amount: 60 });
      const synced = await shop.syncCourier(id, courier, status);
      expect(synced.trackingProgress).toBe("out_for_delivery");
    },
  );

  it.each(["Return_In_Transit", "Returned_To_Merchant"])(
    "keeps a paid return returned when Order Info says %s",
    async (status) => {
      const { id, courier, receive } = await bookedParcel();
      await receive("order.paid-return", "Paid_Return", {
        collected_amount: 60,
      });
      const synced = await shop.syncCourier(id, courier, status);
      expect(synced.trackingProgress).toBe("returned");
    },
  );

  it("still follows an ordinary return", async () => {
    const { id, courier, receive } = await bookedParcel();
    await receive("order.assigned-for-delivery", "Assigned_for_Delivery");
    for (const [status, stage] of [
      ["Return_In_Transit", "returning"],
      ["Returned_To_Merchant", "returned"],
    ] as const) {
      const synced = await shop.syncCourier(id, courier, status);
      expect(synced.trackingProgress).toBe(stage);
    }
    await expect(
      shop.syncCourier(id, courier, "Return_In_Transit"),
    ).rejects.toThrow("conflicts with the saved terminal");
  });

  it("follows a return after a paid-return update that arrived early", async () => {
    const { id, courier, receive } = await bookedParcel();
    await receive("order.paid-return", "In_Transit", { collected_amount: 60 });
    const synced = await shop.syncCourier(id, courier, "Returned_To_Merchant");
    expect(synced.trackingProgress).toBe("returned");
  });
});

it("accepts an optional field sent as null", async () => {
  const { receive } = await bookedParcel();
  const { response, saved } = await receive("order.delivered", "Delivered", {
    collected_amount: 60,
    reason: null,
  });
  expect(response.status).toBe(202);
  expect(saved?.stage).toBe("delivered");
});

it("accepts a burst of updates for many parcels", async () => {
  const statuses: number[] = [];
  for (let sent = 0; sent < 150; sent += 1) {
    const response = await post({
      event: "order.in-transit",
      consignment_id: `BURST-${randomUUID()}`,
    });
    statuses.push(response.status);
  }
  expect(statuses.filter((status) => status !== 202)).toEqual([]);
});
