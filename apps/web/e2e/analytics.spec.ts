import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Order } from "@lkfashionmart/contracts";

test("product views push ecommerce data and an event ID to GTM", async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as Window & { dataLayer?: unknown[] }).dataLayer = [];
  });

  await page.goto("/shop/products/media-e2e-fixture");
  await expect(
    page.getByRole("heading", { name: "Media E2E fixture", level: 1 }),
  ).toBeVisible();

  await expect
    .poll(() =>
      page.evaluate(() => {
        const dataLayer = (window as Window & { dataLayer?: unknown[] })
          .dataLayer;
        return Array.isArray(dataLayer)
          ? dataLayer.filter(
              (entry) =>
                typeof entry === "object" &&
                entry !== null &&
                "event" in entry &&
                entry.event === "view_item",
            ).length
          : 0;
      }),
    )
    .toBe(1);

  const viewItemEvent = await page.evaluate(() => {
    const dataLayer = (window as Window & { dataLayer?: unknown[] }).dataLayer;
    return Array.isArray(dataLayer)
      ? dataLayer.find(
          (entry) =>
            typeof entry === "object" &&
            entry !== null &&
            "event" in entry &&
            entry.event === "view_item",
        )
      : null;
  });

  // This fixture has no variant, so it has no SKU and no feed row: the
  // event must omit item_id rather than send the unmatched product id.
  expect(viewItemEvent).toMatchObject({
    event: "view_item",
    content_ids: [],
    contents: [],
    content_type: "product",
    num_items: 1,
    currency: "BDT",
    ecommerce: {
      currency: "BDT",
      items: [
        {
          item_name: "Media E2E fixture",
          quantity: 1,
        },
      ],
    },
  });
  expect(
    (viewItemEvent as { ecommerce: { items: object[] } }).ecommerce.items[0],
  ).not.toHaveProperty("item_id");
  expect(viewItemEvent).toMatchObject({
    event_id: expect.stringMatching(/^[0-9a-f-]{36}$/i),
  });
});

test("customer order details do not emit Purchase", async ({ page }) => {
  const orderId = "b7e38a23-2ef7-49f0-a30f-8c25877e631e";
  let order: Order = {
    id: orderId,
    reference: "ORD-026-00001",
    currency: "BDT",
    status: "pending",
    paymentMethod: "cod",
    collectionStatus: "uncollected",
    collectedAmountBdt: null,
    fulfillmentStatus: "not_started",
    courierHandoff: null,
    comboGroups: [],
    lines: [
      {
        variantId: "0d8c92cf-d31c-4ca7-9c99-4aad8e103565",
        comboGroupId: null,
        productName: "Test shirt",
        color: "Blue",
        sizeLabel: "M",
        quantity: 1,
        unitPriceBdt: 250,
        compareAtPriceBdt: null,
        grossAmountBdt: 250,
      },
    ],
    merchandiseGrossBdt: 250,
    manualDiscountBdt: 0,
    delivery: {
      tariffVersion: "TEST_DELIVERY_V1",
      effectiveFrom: "2026-10-08",
      zone: null,
      grossAmountBdt: 80,
      waivedAmountBdt: null,
    },
    totalBdt: 330,
    advancePaidBdt: 0,
    amountPayableBdt: 330,
    codAmountDueBdt: 330,
    channel: "website",
    isTest: false,
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    cancellationReason: null,
    holdReasonCode: null,
    confirmedAt: null,
    cancelledAt: null,
    address: {
      recipientName: "Test Recipient",
      phone: "+8801712345678",
      geographyVersion: "TEST_BD_V1",
      divisionId: "5a4cf93c-c6ed-4bcb-8f4a-73db80e4896d",
      divisionName: "Dhaka",
      districtId: "2a1dc97b-b8b4-47e3-a1db-1a5d2c7bcffc",
      districtName: "Dhaka",
      upazilaId: null,
      upazilaName: null,
      doorstepDetails: "House 12, Road 5",
      street: null,
      house: null,
      postalCode: null,
      instructions: null,
    },
    createdAt: "2026-10-01T12:00:00.000Z",
    guestAccessExpiresAt: "2026-10-31T12:00:00.000Z",
  };

  await page.addInitScript(() => {
    (window as Window & { dataLayer?: unknown[] }).dataLayer = [];
  });
  await page.route(`**/api/v1/orders/${orderId}`, (route) =>
    route.fulfill({ status: 200, json: order }),
  );

  await page.goto(`/orders/${orderId}`);
  await expect(page.getByTestId("order-reference")).toHaveText("ORD-026-00001");

  const purchaseEventCount = () =>
    page.evaluate(() => {
      const dataLayer = (window as Window & { dataLayer?: unknown[] })
        .dataLayer;
      return Array.isArray(dataLayer)
        ? dataLayer.filter(
            (entry) =>
              typeof entry === "object" &&
              entry !== null &&
              "event" in entry &&
              entry.event === "purchase",
          ).length
        : 0;
    });

  expect(await purchaseEventCount()).toBe(0);

  order = { ...order, status: "no_answer" };
  await page.reload();
  await expect(page.getByTestId("order-reference")).toHaveText("ORD-026-00001");
  expect(await purchaseEventCount()).toBe(0);

  order = { ...order, status: "on_hold" };
  await page.reload();
  await expect(page.getByTestId("order-reference")).toHaveText("ORD-026-00001");
  expect(await purchaseEventCount()).toBe(0);

  order = {
    ...order,
    status: "confirmed",
    fulfillmentStatus: "awaiting_dispatch",
  };
  await page.reload();
  await expect(page.getByTestId("order-reference")).toHaveText("ORD-026-00001");
  expect(await purchaseEventCount()).toBe(0);
});

/** Records every dataLayer push, across page loads, in the test process. */
async function recordDataLayer(page: Page) {
  const events: Array<Record<string, unknown>> = [];
  await page.exposeBinding("__recordDataLayer", (_source, entry: unknown) => {
    if (entry && typeof entry === "object") {
      events.push(entry as Record<string, unknown>);
    }
  });
  await page.addInitScript(() => {
    const record = (
      window as unknown as { __recordDataLayer: (entry: unknown) => void }
    ).__recordDataLayer;
    const dataLayer: unknown[] = [];
    dataLayer.push = (...entries: unknown[]) => {
      for (const entry of entries) record(JSON.parse(JSON.stringify(entry)));
      return Array.prototype.push.apply(dataLayer, entries);
    };
    (window as unknown as { dataLayer: unknown[] }).dataLayer = dataLayer;
  });
  return (name: string) => events.filter(({ event }) => event === name);
}

test("combo product views push one view_item matching the catalog feed", async ({
  page,
}) => {
  const eventsNamed = await recordDataLayer(page);
  await page.goto("/shop/products/e2e-combo");
  await expect(
    page.getByRole("heading", { name: "E2E Color and Size Combo", level: 1 }),
  ).toBeVisible();
  await expect.poll(() => eventsNamed("view_item").length).toBe(1);
  expect(eventsNamed("view_item")[0]).toMatchObject({
    event: "view_item",
    event_id: expect.stringMatching(/^[0-9a-f-]{36}$/i),
    // content_id is the feed id: a combo's product id, not a component SKU.
    content_ids: ["00000000-0000-4000-8000-000000000303"],
    contents: [
      {
        id: "00000000-0000-4000-8000-000000000303",
        quantity: 1,
        item_price: 2000,
      },
    ],
    content_type: "product",
    ecommerce: {
      currency: "BDT",
      value: 2000,
      // The feed lists a combo under its product id at the combo price.
      items: [
        {
          item_id: "00000000-0000-4000-8000-000000000303",
          item_name: "E2E Color and Size Combo",
          price: 2000,
          quantity: 1,
        },
      ],
    },
  });

  // Choosing options re-renders the page but is not a new view.
  await page.getByRole("button", { name: /Navy/ }).first().click();
  await page.waitForTimeout(500);
  expect(eventsNamed("view_item")).toHaveLength(1);

  // A new visit is a new view.
  await page.reload();
  await expect.poll(() => eventsNamed("view_item").length).toBe(2);
});

test("single product views send the variant SKU as content_id", async ({
  page,
}) => {
  const eventsNamed = await recordDataLayer(page);
  await page.goto("/shop/products/e2e-single-tee");
  await expect(
    page.getByRole("heading", { name: "E2E Single Tee", level: 1 }),
  ).toBeVisible();
  await expect.poll(() => eventsNamed("view_item").length).toBe(1);
  // content_id is the feed id: the variant SKU, never the product id.
  expect(eventsNamed("view_item")[0]).toMatchObject({
    event: "view_item",
    content_ids: ["E2E-TEE-BLK-M"],
    contents: [{ id: "E2E-TEE-BLK-M", quantity: 1, item_price: 500 }],
    content_type: "product",
    ecommerce: {
      currency: "BDT",
      value: 500,
      items: [
        {
          item_id: "E2E-TEE-BLK-M",
          item_name: "E2E Single Tee",
          price: 500,
          quantity: 1,
        },
      ],
    },
  });
  // A measured GSM shows in Fabric & care; unmeasured products omit it.
  await page.locator("summary", { hasText: "Fabric & care" }).click();
  await expect(page.getByText("180 GSM", { exact: true })).toBeVisible();
});

test("single product views push one view_item per visit", async ({ page }) => {
  const eventsNamed = await recordDataLayer(page);
  await page.goto("/shop/products/media-e2e-fixture");
  await expect(
    page.getByRole("heading", { name: "Media E2E fixture", level: 1 }),
  ).toBeVisible();
  await expect.poll(() => eventsNamed("view_item").length).toBe(1);
  await page.waitForTimeout(500);
  expect(eventsNamed("view_item")).toHaveLength(1);
  expect(eventsNamed("view_item")[0]).toMatchObject({
    ecommerce: {
      items: [{ item_name: "Media E2E fixture" }],
    },
  });
  // Exactly one manual page_view for the initial load, carrying an
  // event_id for Pixel/CAPI deduplication, the actual document title,
  // and a referrer field (empty on a direct entry).
  await page.waitForTimeout(500);
  expect(eventsNamed("page_view")).toHaveLength(1);
  expect(eventsNamed("page_view")[0]).toMatchObject({
    event_id: expect.stringMatching(/^[0-9a-f-]{36}$/i),
    page_title: await page.title(),
    page_referrer: expect.any(String),
  });
  expect(eventsNamed("page_view")[0]?.page_title).not.toBe("");
});

test("recovering the same completed checkout reports Purchase once", async ({
  page,
}) => {
  const quoteId = "00000000-0000-4000-8000-000000000b01";
  const orderId = "00000000-0000-4000-8000-000000000b02";
  const idempotencyKey = "00000000-0000-4000-8000-000000000b03";
  const eventsNamed = await recordDataLayer(page);
  let replays = 0;
  await page.route("**/api/v1/orders/checkout/replay", async (route) => {
    replays += 1;
    expect(route.request().headers()["idempotency-key"]).toBe(idempotencyKey);
    await route.fulfill({
      json: {
        id: orderId,
        reference: "ORD-026-00777",
        totalBdt: 1580,
        codAmountDueBdt: 1580,
        status: "pending",
        paymentMethod: "cod",
        collectionStatus: "uncollected",
        fulfillmentStatus: "not_started",
        createdAt: "2026-12-19T06:00:00.000Z",
        guestAccessExpiresAt: "2027-01-18T06:00:00.000Z",
        replayed: true,
      },
    });
  });
  // The order page itself is not under test.
  await page.route(`**/api/v1/orders/${orderId}`, (route) =>
    route.fulfill({ status: 404, json: { statusCode: 404 } }),
  );
  // An earlier attempt in this tab whose response was lost: the checkout
  // saved its idempotency key and purchase details before sending.
  await page.addInitScript(
    ({ quoteId, idempotencyKey }) => {
      if (sessionStorage.getItem("e2e-seeded")) return;
      sessionStorage.setItem("e2e-seeded", "1");
      sessionStorage.setItem(
        `lkfashionmart.checkout.idempotency:${quoteId}`,
        idempotencyKey,
      );
      sessionStorage.setItem(
        `lkfashionmart.checkout.purchase:${quoteId}`,
        JSON.stringify({
          currency: "BDT",
          value: 1500,
          shipping: 80,
          items: [
            {
              item_id: "00000000-0000-4000-8000-000000000b04",
              item_name: "Replay Tee",
              item_variant: "Black / M",
              price: 1500,
              quantity: 1,
            },
          ],
        }),
      );
    },
    { quoteId, idempotencyKey },
  );

  // The tester landed with a Meta Test Events code. The confirmation
  // redirect must preserve it (query + session), or the browser Purchase
  // is missing from Test Events while the server copy shows.
  const checkoutUrl = `/checkout?quote=${quoteId}&test_event_code=TEST12345`;
  const confirmationUrl = new RegExp(
    `/orders/${orderId}\\?test_event_code=TEST12345$`,
  );
  await page.goto(checkoutUrl);
  await expect(page).toHaveURL(confirmationUrl);
  await expect.poll(() => eventsNamed("purchase").length).toBe(1);
  expect(eventsNamed("purchase")[0]).toMatchObject({
    event: "purchase",
    // Stable ids let Meta and GA4 deduplicate across browser and server.
    event_id: orderId,
    test_event_code: "TEST12345",
    content_ids: ["00000000-0000-4000-8000-000000000b04"],
    contents: [
      {
        id: "00000000-0000-4000-8000-000000000b04",
        quantity: 1,
        item_price: 1500,
      },
    ],
    content_type: "product",
    num_items: 1,
    // Merchandise value only; delivery stays in ecommerce.shipping.
    value: 1500,
    currency: "BDT",
    transaction_id: "ORD-026-00777",
    order_id: "ORD-026-00777",
    shipping: 80,
    tax: 0,
    ecommerce: {
      transaction_id: "ORD-026-00777",
      currency: "BDT",
      value: 1500,
      shipping: 80,
      tax: 0,
      items: [
        {
          item_id: "00000000-0000-4000-8000-000000000b04",
          price: 1500,
          quantity: 1,
        },
      ],
    },
  });

  // Opening checkout again (as Back does after a successful submit, which
  // pushes the order page) and reloading recover the order each time but do
  // not report it again.
  await page.goto(checkoutUrl);
  await expect(page).toHaveURL(confirmationUrl);
  // Session storage alone (query dropped by an SPA link) still preserves it.
  await page.goto(`/checkout?quote=${quoteId}`);
  await expect(page).toHaveURL(confirmationUrl);
  await page.reload();
  await expect(page).toHaveURL(confirmationUrl);
  expect(replays).toBeGreaterThanOrEqual(3);
  expect(eventsNamed("purchase")).toHaveLength(1);

  // Even with the purchase details restored (as in a duplicated tab), the
  // ledger keeps the order from being reported twice.
  await page.evaluate(
    ({ quoteId }) =>
      sessionStorage.setItem(
        `lkfashionmart.checkout.purchase:${quoteId}`,
        JSON.stringify({
          currency: "BDT",
          value: 1500,
          shipping: 80,
          items: [
            { item_id: "x", item_name: "Replay Tee", price: 1500, quantity: 1 },
          ],
        }),
      ),
    { quoteId },
  );
  await page.goto(checkoutUrl);
  await expect(page).toHaveURL(confirmationUrl);
  await page.waitForTimeout(500);
  expect(eventsNamed("purchase")).toHaveLength(1);
});

test("shop grid pushes view_item_list, select_item and search", async ({
  page,
  request,
  baseURL,
}) => {
  // Seed a published grid; the mock catalog starts empty and earlier specs
  // must not be this test's fixture.
  const mockUrl = new URL(baseURL!);
  mockUrl.port = String(Number(mockUrl.port) + 1);
  mockUrl.pathname = "/__e2e/product-grid";
  mockUrl.search = "?images=1";
  expect((await request.put(mockUrl.toString())).ok()).toBe(true);
  try {
    const eventsNamed = await recordDataLayer(page);
    await page.goto("/shop");
    await expect
      .poll(() => eventsNamed("view_item_list").length)
      .toBeGreaterThan(0);
    const listEvent = eventsNamed("view_item_list")[0] as {
      item_list_id?: string;
      ecommerce?: { currency?: string; items?: unknown[] };
    };
    expect(listEvent.item_list_id).toBe("/shop");
    expect(listEvent.ecommerce?.currency).toBe("BDT");
    expect(listEvent.ecommerce?.items?.length).toBeGreaterThan(0);
    const listItems = listEvent.ecommerce?.items as Array<{
      item_id?: string;
    }>;
    expect(listItems.some(({ item_id }) => Boolean(item_id))).toBe(true);

    await page.locator("main a[href^='/shop/products/']").first().click();
    await expect.poll(() => eventsNamed("select_item").length).toBe(1);
    expect(eventsNamed("select_item")[0]).toMatchObject({
      event: "select_item",
      item_list_id: "/shop",
    });

    await page.goto("/shop");
    await page.getByRole("button", { name: "Open search" }).click();
    await page.getByLabel("Search products").fill("shirt");
    await page.getByLabel("Search products").press("Enter");
    await expect.poll(() => eventsNamed("search").length).toBe(1);
    expect(eventsNamed("search")[0]).toMatchObject({
      event: "search",
      search_term: "shirt",
    });
  } finally {
    mockUrl.search = "";
    await request.delete(mockUrl.toString()).catch(() => undefined);
  }
});

test("review token never reaches page_view location or referrer", async ({
  page,
}) => {
  const eventsNamed = await recordDataLayer(page);
  await page.goto("/reviews/secret-review-token-value");
  await expect.poll(() => eventsNamed("page_view").length).toBeGreaterThan(0);
  const first = eventsNamed("page_view")[0]!;
  expect(String(first.page_location)).toContain("/reviews/[token]");
  expect(JSON.stringify(first)).not.toContain("secret-review-token-value");

  await page.goto("/about");
  await expect.poll(() => eventsNamed("page_view").length).toBeGreaterThan(1);
  const second = eventsNamed("page_view").at(-1)!;
  expect(JSON.stringify(second)).not.toContain("secret-review-token-value");
});

test("footer phone click pushes contact_click without stale ecommerce", async ({
  page,
}) => {
  const eventsNamed = await recordDataLayer(page);
  await page.goto("/");
  const phone = page.locator("footer a[href^='tel:']").first();
  await expect(phone).toBeVisible();
  await phone.evaluate((element) => {
    element.addEventListener("click", (event) => event.preventDefault(), {
      once: true,
    });
    (element as HTMLElement).click();
  });
  await expect.poll(() => eventsNamed("contact_click").length).toBe(1);
  expect(eventsNamed("contact_click")[0]).toMatchObject({
    event: "contact_click",
    contact_channel: "phone",
    contact_location: "footer",
    method: "phone",
  });
  expect(eventsNamed("contact_click")[0]).not.toHaveProperty("ecommerce");
});

test("consent defaults denied and rejection is stored", async ({ page }) => {
  const eventsNamed = await recordDataLayer(page);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Your privacy choices" }),
  ).toBeVisible();
  await expect.poll(() => eventsNamed("consent_default").length).toBe(1);
  expect(eventsNamed("consent_default")[0]).toMatchObject({
    consent_analytics: false,
    consent_ads: false,
  });
  await page.getByRole("button", { name: "Reject non-essential" }).click();
  await expect(
    page.getByRole("heading", { name: "Your privacy choices" }),
  ).toBeHidden();
  await expect.poll(() => eventsNamed("consent_update").length).toBe(1);
  expect(eventsNamed("consent_update")[0]).toMatchObject({
    consent_analytics: false,
    consent_ads: false,
  });
  const stored = await page.evaluate(() =>
    window.localStorage.getItem("lkfashionmart.consent.v1"),
  );
  expect(JSON.parse(stored ?? "null")).toEqual({
    analytics: false,
    ads: false,
  });
});

test("ads consent carries fbc from fbclid and no identity fields", async ({
  page,
}) => {
  const eventsNamed = await recordDataLayer(page);
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "lkfashionmart.consent.v1",
      JSON.stringify({ analytics: true, ads: true }),
    );
  });
  await page.goto("/shop/products/e2e-single-tee?fbclid=E2ECLICK123");
  await expect(
    page.getByRole("heading", { name: "E2E Single Tee", level: 1 }),
  ).toBeVisible();
  await expect.poll(() => eventsNamed("view_item").length).toBe(1);
  const viewItem = eventsNamed("view_item")[0]!;
  expect(String(viewItem.fbc)).toMatch(/^fb\.1\.\d+\.E2ECLICK123$/);
  for (const field of [
    "user_data",
    "email",
    "phone",
    "first_name",
    "last_name",
    "external_id",
    "address",
  ]) {
    expect(viewItem).not.toHaveProperty(field);
  }
});
