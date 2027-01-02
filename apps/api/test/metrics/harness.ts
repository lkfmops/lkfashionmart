import { randomUUID } from "node:crypto";
import { Test } from "@nestjs/testing";
import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  API_V1_BASE_PATH,
  type BangladeshGeography,
  type ManualOrderInput,
  type OrderCollectionInput,
  type OrderFulfillmentOutcomeInput,
  type OrderStatusUpdateInput,
} from "@lkfashionmart/contracts";
import { and, asc, eq, sql } from "drizzle-orm";
import request from "supertest";
import { vi } from "vitest";
import { AppModule } from "../../src/app.module.js";
import { auth } from "../../src/auth/auth.js";
import { deriveCartCookieSigningSecret } from "../../src/cart/cart-cookie.js";
import {
  catalogProduct,
  catalogProductMedia,
  catalogProductVariant,
} from "../../src/catalog/catalog-schema.js";
import { configureApp } from "../../src/configure-app.js";
import { DashboardService } from "../../src/dashboard/dashboard.service.js";
import { deliveryTariff } from "../../src/delivery/delivery-schema.js";
import { bangladeshBusinessDate } from "../../src/delivery/delivery.service.js";
import {
  pathaoBooking,
  pathaoWebhookInbox,
} from "../../src/delivery/pathao/pathao-schema.js";
import { PathaoService } from "../../src/delivery/pathao/pathao.service.js";
import { inventoryStockBalance } from "../../src/inventory/inventory-schema.js";
import { customerOrder } from "../../src/orders/orders-schema.js";
import { OrdersService } from "../../src/orders/orders.service.js";
import { ReturnsService } from "../../src/orders/returns.service.js";
import { AccessService } from "../../src/platform/authorization/access.service.js";
import { DatabaseService } from "../../src/platform/database/database.service.js";
import { getRedisClient } from "../../src/platform/redis/redis-client.js";
import { ReportingService } from "../../src/reporting/reporting.service.js";
import { readyCatalogImageValues } from "../catalog-test-media.js";

const ORIGIN = "http://localhost:3000";

/**
 * A real API instance on the disposable database created by setup-e2e.ts.
 * Orders go through the real services; only Pathao's HTTP API is simulated.
 */
export async function startShop() {
  Object.assign(process.env, {
    PATHAO_CLIENT_ID: "pathao-test-client",
    PATHAO_CLIENT_SECRET: "pathao-test-secret",
    PATHAO_USERNAME: "pathao-test@example.invalid",
    PATHAO_PASSWORD: "test-only-password",
    PATHAO_WEBHOOK_SECRET: "pathao-test-webhook-secret",
  });
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = module.createNestApplication<NestExpressApplication>({
    bodyParser: false,
    logger: false,
    cookies: { secret: deriveCartCookieSigningSecret() },
  });
  configureApp(app);
  await app.init();
  const database = app.get(DatabaseService);
  const orders = app.get(OrdersService);
  const returns = app.get(ReturnsService);
  const pathao = app.get(PathaoService);
  const dashboard = app.get(DashboardService);
  const reporting = new ReportingService(database);

  async function account(name: string) {
    const response = await auth.api.signUpEmail({
      body: {
        name,
        email: `${name}-${randomUUID()}@metrics-audit.example`,
        password: "metrics-audit-password-123",
      },
      headers: new Headers({ Origin: ORIGIN }),
      asResponse: true,
    });
    const body = (await response.json()) as { user: { id: string } };
    const cookie = response.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    return { id: body.user.id, cookie };
  }
  const admin = await account("audit-superadmin");
  const staff = await account("audit-staff");
  const access = app.get(AccessService);
  await access.bootstrapSuperadmin(admin.id, { reason: "Metrics audit" });
  await access.changeRole(admin, staff.id, "staff", "grant", {
    reason: "Metrics audit operator",
  });

  const today = bangladeshBusinessDate();
  await database.db
    .update(deliveryTariff)
    .set({ effectiveFrom: today, effectiveTo: null })
    .where(eq(deliveryTariff.version, "LKFASHIONMART_DELIVERY_2026_10_07_V1"));
  const geography = (
    await request(app.getHttpServer()).get(`${API_V1_BASE_PATH}/geography`)
  ).body as BangladeshGeography;
  const dhaka = geography.locations.find(
    ({ level, name }) => level === "district" && name === "ঢাকা জেলা",
  )!;
  const destination = {
    geographyVersion: geography.datasetVersion,
    divisionId: dhaka.parentId!,
    districtId: dhaka.id,
  };
  const address = (phone = "01712345678") => ({
    recipientName: "Audit Recipient",
    phone,
    ...destination,
    doorstepDetails: "House 12, Road 5, near the park",
  });

  async function clearRateLimits() {
    const redis = getRedisClient();
    const keys = await redis.keys(
      `{${process.env.THROTTLER_REDIS_KEY_PREFIX}*`,
    );
    if (keys.length > 0) await redis.del(...keys);
  }

  async function createProduct(prices: readonly number[], stock: number) {
    const [product] = await database.db
      .insert(catalogProduct)
      .values({
        slug: `audit-${randomUUID()}`,
        name: `Audit product ${randomUUID().slice(0, 8)}`,
        description: "Metrics audit product.",
        audience: "unisex",
        isPublished: true,
      })
      .returning();
    await database.db
      .insert(catalogProductMedia)
      .values(readyCatalogImageValues(product!.id, "metrics-audit"));
    const variants = await database.db
      .insert(catalogProductVariant)
      .values(
        prices.map((priceBdt, index) => ({
          productId: product!.id,
          sku: `AUDIT-${randomUUID()}`,
          color: ["Blue", "Red", "Black"][index]!,
          sizeLabel: "M",
          priceBdt,
          compareAtPriceBdt: priceBdt + 1000,
        })),
      )
      .returning({ id: catalogProductVariant.id });
    await database.db.insert(inventoryStockBalance).values(
      variants.map(({ id }) => ({
        variantId: id,
        quantityOnHand: stock,
        quantityReserved: 0,
      })),
    );
    return { productId: product!.id, variantIds: variants.map(({ id }) => id) };
  }
  const createVariant = async (stock: number, price: number) =>
    (await createProduct([price], stock)).variantIds[0]!;

  /** A published combo: one Blue or Red item from each of three products. */
  async function createCombo(priceBdt: number, stock: number) {
    const itemPrices = [500, 600, 700];
    const parts = await Promise.all(
      itemPrices.map((price) => createProduct([price, 550], stock)),
    );
    const [combo] = await database.db
      .insert(catalogProduct)
      .values({
        productType: "combo",
        slug: `audit-combo-${randomUUID()}`,
        name: "Audit combo",
        description: "Metrics audit combo.",
        isPublished: true,
      })
      .returning();
    await database.db
      .insert(catalogProductMedia)
      .values(readyCatalogImageValues(combo!.id, "metrics-audit-combo"));
    const detail = await request(app.getHttpServer())
      .get(`${API_V1_BASE_PATH}/catalog/products/manage/${combo!.id}`)
      .set("Cookie", staff.cookie)
      .expect(200);
    const configured = await request(app.getHttpServer())
      .put(`${API_V1_BASE_PATH}/catalog/combos/manage/${combo!.id}`)
      .set("Origin", ORIGIN)
      .set("Cookie", staff.cookie)
      .set("If-Match", detail.headers.etag!)
      .send({
        selectionMode: "mix_colors_one_size",
        itemCount: 3,
        price: { amountBdt: priceBdt },
        components: parts.map(({ productId }) => ({
          productId,
          fixedColor: null,
        })),
      })
      .expect(200);
    const components = configured.body.components as {
      id: string;
      productId: string;
    }[];
    const choose = (color: 0 | 1) =>
      components.map((component) => {
        const index = parts.findIndex(
          ({ productId }) => productId === component.productId,
        );
        return {
          componentId: component.id,
          variantId: parts[index]!.variantIds[color]!,
          priceBdt: color === 0 ? itemPrices[index]! : 550,
        };
      });
    return { productId: combo!.id, priceBdt, choices: [choose(0), choose(1)] };
  }

  type ManualExtras = {
    phone?: string;
    channel?: ManualOrderInput["channel"];
    combos?: ManualOrderInput["combos"];
    discount?: number;
    freeDelivery?: boolean;
    /** Amount, or a function of the previewed total. */
    advance?: (totalBdt: number) => number;
    exchange?: { orderId: string; creditBdt: number };
  };
  async function manualOrder(
    lines: ManualOrderInput["lines"],
    extras: ManualExtras = {},
  ) {
    const input: ManualOrderInput = {
      customerId: null,
      channel: extras.channel ?? "phone",
      address: address(extras.phone),
      lines,
      combos: extras.combos ?? [],
      manualDiscountBdt: extras.discount ?? 0,
      isTest: false,
      freeDelivery: extras.freeDelivery ?? false,
    };
    const preview = await orders.previewManualOrder(input);
    const advanceBdt = extras.advance?.(preview.totalBdt) ?? 0;
    const created = await orders.createManualOrder(
      staff.id,
      {
        ...input,
        acceptedTotalBdt: preview.totalBdt,
        previewFingerprint: preview.fingerprint,
        customerAgreed: true,
        advance:
          advanceBdt > 0
            ? { amountBdt: advanceBdt, method: "cash", reference: null }
            : null,
        exchange: extras.exchange ?? null,
      },
      randomUUID(),
    );
    return { id: created.id, totalBdt: created.totalBdt, advanceBdt };
  }
  /** One item at `price`, ordered by phone. Delivery inside Dhaka adds ৳80. */
  async function simpleOrder(price = 1000, extras: ManualExtras = {}) {
    const variantId = await createVariant(5, price);
    const order = await manualOrder([{ variantId, quantity: 1 }], extras);
    return { ...order, variantId };
  }

  async function guestCart(lines: ManualOrderInput["lines"]) {
    await clearRateLimits();
    let cookie = "";
    let revision = 0;
    for (const { variantId, quantity } of lines) {
      const response = await request(app.getHttpServer())
        .put(`${API_V1_BASE_PATH}/cart/lines/${variantId}`)
        .set("Origin", ORIGIN)
        .set("Cookie", cookie)
        .send({ revision, quantity })
        .expect(200);
      cookie =
        findCookie(response.headers, "lkfashionmart_guest_cart=") ?? cookie;
      revision = response.body.revision as number;
    }
    const quote = await request(app.getHttpServer())
      .post(`${API_V1_BASE_PATH}/quotes`)
      .set("Origin", ORIGIN)
      .set("Cookie", cookie)
      .send(destination)
      .expect(201);
    return { cookie, quoteId: quote.body.id as string };
  }
  async function websiteOrder(lines: ManualOrderInput["lines"]) {
    const { cookie, quoteId } = await guestCart(lines);
    const key = randomUUID();
    const prepared = await request(app.getHttpServer())
      .post(`${API_V1_BASE_PATH}/orders/checkout-access`)
      .set("Origin", ORIGIN)
      .set("Cookie", cookie)
      .set("Idempotency-Key", key)
      .expect(204);
    const attempt = findCookie(
      prepared.headers,
      `lkfashionmart_order_attempt_${key}=`,
    );
    const response = await request(app.getHttpServer())
      .post(`${API_V1_BASE_PATH}/orders`)
      .set("Origin", ORIGIN)
      .set("Cookie", `${cookie}; ${attempt}`)
      .set("Idempotency-Key", key)
      .send({ quoteId, address: address() })
      .expect(201);
    return {
      id: response.body.id as string,
      totalBdt: response.body.totalBdt as number,
    };
  }
  const saveDraft = (cookie: string, body: object) =>
    request(app.getHttpServer())
      .post(`${API_V1_BASE_PATH}/checkout-drafts`)
      .set("Origin", ORIGIN)
      .set("Cookie", cookie)
      .send({
        recipientName: "Draft Recipient",
        phone: "01712345678",
        doorstepDetails: "House 12",
        ...body,
      })
      .expect(201);

  async function orderRow(id: string) {
    const [row] = await database.db
      .select()
      .from(customerOrder)
      .where(eq(customerOrder.id, id));
    return row!;
  }
  async function stock(variantId: string) {
    const [row] = await database.db
      .select()
      .from(inventoryStockBalance)
      .where(eq(inventoryStockBalance.variantId, variantId));
    return { onHand: row!.quantityOnHand, reserved: row!.quantityReserved };
  }
  const setStatus = (id: string, input: OrderStatusUpdateInput) =>
    orders.updateManualStatus(id, staff.id, input);
  const cancel = (id: string) =>
    setStatus(id, {
      status: "cancelled",
      reasonCode: "C2",
      reason: "Changed mind",
    });
  const handOver = (id: string, deliveryProvider: "manual" | "pathao") =>
    orders.dispatch(id, staff.id, randomUUID(), {
      deliveryProvider,
      deliveryOperator: "Dispatch desk",
      ...(deliveryProvider === "manual" ? { handoffReference: "AUDIT-1" } : {}),
    });
  /** Sent over HTTP, exactly like the staff screen, so the status code is real. */
  async function recordOutcome(
    id: string,
    outcome: OrderFulfillmentOutcomeInput["outcome"],
    acceptedItems?: OrderFulfillmentOutcomeInput["acceptedItems"],
    reason = "Verified with the courier",
  ): Promise<number> {
    await clearRateLimits();
    const response = await request(app.getHttpServer())
      .post(`${API_V1_BASE_PATH}/orders/manage/${id}/fulfillment-outcome`)
      .set("Origin", ORIGIN)
      .set("Cookie", staff.cookie)
      .send({ outcome, reason, acceptedItems });
    return response.status;
  }
  /** Every combo in the Order was accepted in full. */
  async function acceptCombos(id: string) {
    const { comboGroups } = await orders.getForManagement(id);
    for (const { id: groupId } of comboGroups)
      await orders.recordComboFulfillmentOutcome(id, staff.id, {
        groupId,
        outcome: "complete",
        reason: "Verified with the courier",
      });
  }
  const recordCod = (
    id: string,
    collectedAmountBdt: OrderCollectionInput["collectedAmountBdt"],
  ) =>
    orders.recordCodCollection(id, staff.id, {
      collectedAmountBdt,
      reason: "Courier receipt",
    });
  async function recordPayment(
    id: string,
    kind: "advance" | "refund",
    amountBdt: number,
    expectedPaymentCount = 0,
    refundKind: "returned_goods" | "money_correction" = "returned_goods",
  ) {
    return orders.recordPayment(id, staff.id, {
      kind,
      amountBdt,
      method: "cash",
      reference: null,
      refundKind,
      correctionReason:
        refundKind === "money_correction"
          ? "Money correction recorded in metrics scenario"
          : null,
      expectedPaymentCount,
    });
  }

  /** Record a returned parcel and inspect it (P2-9 gate). */
  async function recordInspectedReturn(
    id: string,
    items: { variantId: string; quantity: number }[],
    outcome:
      "restockable" | "refund_only" | "exchange" | "rejected" = "restockable",
  ) {
    const created = await returns.recordReturn(id, staff.id, {
      items,
      consignmentRef: null,
      reason: "Customer returned the parcel",
    });
    return returns.inspectReturn(id, created.id, staff.id, {
      outcome,
      conditionNote: "Unused with tags",
    });
  }

  /** Moves an Order's creation time into the past; returns its Dhaka date. */
  async function backdate(id: string, seconds: number): Promise<string> {
    await database.db.transaction(async (transaction) => {
      await transaction.execute(
        sql`ALTER TABLE orders.order_header DISABLE TRIGGER order_header_protect_update`,
      );
      await transaction.execute(sql`
        UPDATE orders.order_header
        SET created_at = created_at - ${seconds} * interval '1 second',
            guest_access_expires_at = guest_access_expires_at - ${seconds} * interval '1 second'
        WHERE id = ${id}::uuid`);
      await transaction.execute(
        sql`ALTER TABLE orders.order_header ENABLE TRIGGER order_header_protect_update`,
      );
    });
    return dhakaDate((await orderRow(id)).createdAt);
  }

  /** Replaces Pathao's HTTP API. `status` is what Order Info returns. */
  function simulatePathao() {
    const state = {
      status: "pending",
      reference: "",
      amountToCollect: null as number | null,
    };
    let sequence = 0;
    const prefix = `AUDIT-${randomUUID().slice(0, 8).toUpperCase()}`;
    const json = (body: object) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const { pathname } = new URL(
          input instanceof Request ? input.url : input.toString(),
        );
        if (pathname.endsWith("/issue-token")) {
          return Promise.resolve(
            json({
              token_type: "Bearer",
              expires_in: 432000,
              access_token: "audit-access",
              refresh_token: "audit-refresh",
            }),
          );
        }
        if (pathname.endsWith("/stores")) {
          const store = {
            store_id: 101,
            store_name: "Audit store",
            is_active: 1,
            is_default_store: 1,
          };
          return Promise.resolve(
            json({ data: { data: [store], last_page: 1 } }),
          );
        }
        if (pathname.endsWith("/orders") && init?.method === "POST") {
          const body = JSON.parse(init.body as string) as {
            merchant_order_id: string;
            amount_to_collect: number;
          };
          state.amountToCollect = body.amount_to_collect;
          sequence += 1;
          return Promise.resolve(
            json({
              data: {
                consignment_id: `${prefix}-${sequence}`,
                merchant_order_id: body.merchant_order_id,
                order_status: "Pending",
                delivery_fee: 83.46,
              },
            }),
          );
        }
        if (pathname.endsWith("/info")) {
          return Promise.resolve(
            json({
              data: {
                consignment_id: decodeURIComponent(pathname.split("/").at(-2)!),
                merchant_order_id: state.reference,
                order_status_slug: state.status,
                updated_at: "2026-10-10T00:00:00Z",
                invoice_id: null,
              },
            }),
          );
        }
        return Promise.reject(new Error(`Unexpected request: ${pathname}`));
      }),
    );
    return state;
  }
  type Courier = ReturnType<typeof simulatePathao>;

  async function book(id: string, courier: Courier) {
    courier.reference = (await orderRow(id)).reference;
    const booking = await pathao.createBooking(id, staff.id, randomUUID());
    return booking.consignmentId!;
  }
  /** The staff "Sync status" button. */
  async function syncCourier(id: string, courier: Courier, status: string) {
    courier.status = status;
    courier.reference = (await orderRow(id)).reference;
    return pathao.syncManagementBookingStatus(id);
  }
  async function receiveWebhook(
    id: string,
    event: string,
    collectedAmount?: number,
  ) {
    const [booking] = await database.db
      .select()
      .from(pathaoBooking)
      .where(
        and(eq(pathaoBooking.orderId, id), eq(pathaoBooking.status, "booked")),
      );
    await pathao.acceptWebhook({
      event,
      consignment_id: booking!.consignmentId,
      merchant_order_id: booking!.merchantOrderId,
      timestamp: new Date().toISOString(),
      store_id: 101,
      delivery_fee: 83.46,
      ...(collectedAmount === undefined
        ? {}
        : { collected_amount: collectedAmount }),
    });
    return booking!.consignmentId!;
  }
  async function webhookStates(consignmentId: string) {
    const rows = await database.db
      .select()
      .from(pathaoWebhookInbox)
      .where(eq(pathaoWebhookInbox.consignmentId, consignmentId))
      .orderBy(asc(pathaoWebhookInbox.receivedAt));
    return rows.map((row) => [row.processingState, row.lastErrorCode]);
  }
  /** Webhook arrives and Pathao's own status already agrees with `status`. */
  async function deliverWebhook(
    id: string,
    courier: Courier,
    event: string,
    status: string,
    collectedAmount?: number,
  ) {
    const consignmentId = await receiveWebhook(id, event, collectedAmount);
    courier.status = status;
    courier.reference = (await orderRow(id)).reference;
    await pathao.processPendingWebhooks();
    return (await webhookStates(consignmentId)).at(-1)!;
  }

  return {
    app,
    database,
    orders,
    pathao,
    dashboard,
    reporting,
    staff,
    clearRateLimits,
    createVariant,
    createCombo,
    manualOrder,
    simpleOrder,
    guestCart,
    websiteOrder,
    saveDraft,
    orderRow,
    stock,
    setStatus,
    cancel,
    handOver,
    recordOutcome,
    acceptCombos,
    recordCod,
    recordPayment,
    recordInspectedReturn,
    backdate,
    simulatePathao,
    book,
    syncCourier,
    receiveWebhook,
    webhookStates,
    deliverWebhook,
    overview: () => dashboard.getOverview("90d"),
    reportDay: async (date: string) =>
      (await reporting.getDailySummary({ from: date, to: date })).days[0]!,
  };
}
export type Shop = Awaited<ReturnType<typeof startShop>>;

export const dhakaDate = (value: Date): string =>
  new Date(value.getTime() + 6 * 3_600_000).toISOString().slice(0, 10);

/** Resolves to "ok", or to the HTTP status the API would have returned. */
export async function resultOf(action: Promise<unknown>) {
  try {
    await action;
    return "ok" as const;
  } catch (error) {
    return (error as { status?: number }).status ?? 500;
  }
}

function findCookie(
  headers: Record<string, unknown>,
  prefix: string,
): string | undefined {
  const values = ([] as string[]).concat(
    (headers["set-cookie"] as string[] | string | undefined) ?? [],
  );
  return values.find((value) => value.startsWith(prefix))?.split(";")[0];
}
