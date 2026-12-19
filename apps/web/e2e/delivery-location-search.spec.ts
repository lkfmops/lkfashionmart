import { expect, test, type Page } from "@playwright/test";
import {
  BANGLADESH_GEOGRAPHY_SCHEMA_VERSION,
  BANGLADESH_GEOGRAPHY_VERSION,
  QUOTE_SCHEMA_VERSION,
  QUOTE_VALIDITY_POLICY_VERSION,
} from "@lkfashionmart/contracts";

// Real ids and Bangla names from the government dataset, so the official
// English search names apply exactly as they do on the live site.
const dhakaDivision = {
  id: "d50e66a5-138e-56ac-ac95-e63852680e3a",
  level: "division",
  parentId: null,
  name: "ঢাকা বিভাগ",
} as const;
const chattogramDivision = {
  id: "0c3cbdc6-2670-5d5f-b761-f606773c02a9",
  level: "division",
  parentId: null,
  name: "চট্টগ্রাম বিভাগ",
} as const;
const dhakaDistrict = {
  id: "4a30748f-9bd4-5c95-88fc-ba36f93d1567",
  level: "district",
  parentId: dhakaDivision.id,
  name: "ঢাকা জেলা",
} as const;
const savarUpazila = {
  id: "7dd96379-68b0-5fb0-93a9-82b48cd2c815",
  level: "upazila",
  parentId: dhakaDistrict.id,
  name: "সাভার উপজেলা",
} as const;
const locations = [
  dhakaDivision,
  chattogramDivision,
  dhakaDistrict,
  savarUpazila,
  {
    id: "865a1d36-c74f-5386-9193-35734f5edd33",
    level: "upazila",
    parentId: dhakaDistrict.id,
    name: "ধামরাই উপজেলা",
  },
  {
    id: "eab63fe6-faf6-5b82-af34-5b9b43808c64",
    level: "district",
    parentId: chattogramDivision.id,
    name: "চট্টগ্রাম জেলা",
  },
  {
    id: "3899a98a-b6bf-54d5-9299-ef8720ef5154",
    level: "district",
    parentId: chattogramDivision.id,
    name: "কুমিল্লা জেলা",
  },
];

const variantId = "00000000-0000-4000-8000-000000000a01";

async function mockCartAndDelivery(page: Page) {
  const quoteRequests: Record<string, unknown>[] = [];
  await page.route("**/api/v1/cart", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          json: {
            schemaVersion: 1,
            currency: "BDT",
            revision: 3,
            lines: [
              {
                variantId,
                quantity: 1,
                availability: "available",
                image: null,
                product: {
                  slug: "location-search-tee",
                  name: "Location Search Tee",
                  color: "Black",
                  sizeLabel: "M",
                  unitPriceBdt: 1500,
                  compareAtPriceBdt: null,
                  currency: "BDT",
                },
              },
            ],
            combos: [],
          },
        })
      : route.fallback(),
  );
  await page.route("**/api/v1/geography", (route) =>
    route.fulfill({
      json: {
        schemaVersion: BANGLADESH_GEOGRAPHY_SCHEMA_VERSION,
        datasetVersion: BANGLADESH_GEOGRAPHY_VERSION,
        authority:
          "Bangladesh National Portal and Bangladesh Government Press (Cabinet Division)",
        snapshotDate: "2026-10-08",
        locations,
      },
    }),
  );
  const quoteId = "00000000-0000-4000-8000-000000000a02";
  const quote = (destination: Record<string, unknown>) => {
    const createdAt = new Date();
    return {
      schemaVersion: QUOTE_SCHEMA_VERSION,
      id: quoteId,
      currency: "BDT",
      cartRevision: 3,
      lines: [
        {
          variantId,
          comboGroupId: null,
          productName: "Location Search Tee",
          color: "Black",
          sizeLabel: "M",
          quantity: 1,
          unitPriceBdt: 1500,
          compareAtPriceBdt: null,
          grossAmountBdt: 1500,
        },
      ],
      comboGroups: [],
      merchandiseGrossBdt: 1500,
      destination: {
        geographyVersion: BANGLADESH_GEOGRAPHY_VERSION,
        divisionId: destination.divisionId,
        divisionName: dhakaDivision.name,
        districtId: destination.districtId,
        districtName: dhakaDistrict.name,
        upazilaId: destination.upazilaId ?? null,
        upazilaName: destination.upazilaId ? savarUpazila.name : null,
      },
      delivery: {
        tariffVersion: "E2E_DELIVERY_V1",
        effectiveFrom: "2026-10-08",
        zone: "inside_dhaka",
        grossAmountBdt: 80,
      },
      totalBdt: 1580,
      validityPolicyVersion: QUOTE_VALIDITY_POLICY_VERSION,
      createdAt: createdAt.toISOString(),
      expiresAt: new Date(createdAt.getTime() + 15 * 60_000).toISOString(),
    };
  };
  let lastQuote: ReturnType<typeof quote> | null = null;
  await page.route("**/api/v1/quotes**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      const body = request.postDataJSON() as Record<string, unknown>;
      quoteRequests.push(body);
      lastQuote = quote(body);
      await route.fulfill({ status: 201, json: lastQuote });
      return;
    }
    await route.fulfill({ json: { status: "current", quote: lastQuote } });
  });
  return quoteRequests;
}

async function searchDistricts(page: Page, query: string) {
  const search = page.getByRole("combobox", { name: "Search districts..." });
  await search.fill(query);
  return page.getByRole("option");
}

for (const viewport of [
  { name: "desktop", width: 1280, height: 900 },
  { name: "mobile", width: 390, height: 844 },
]) {
  test(`cart finds districts by English and Bangla names on ${viewport.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const quoteRequests = await mockCartAndDelivery(page);
    await page.goto("/cart");
    const district = page.getByRole("combobox", {
      name: "District",
      exact: true,
    });
    await district.click();

    // English, as typed on the live site where it found nothing.
    let options = await searchDistricts(page, "Dhaka");
    await expect(options).toHaveCount(1);
    await expect(options.first()).toHaveText(/ঢাকা জেলা\s*Dhaka/);

    // Bangla still works.
    options = await searchDistricts(page, "ঢাকা");
    await expect(options).toHaveCount(1);

    // Older official spellings and a common transliteration.
    options = await searchDistricts(page, "Chittagong");
    await expect(options).toHaveText([/চট্টগ্রাম জেলা\s*Chattogram/]);
    options = await searchDistricts(page, "comilla");
    await expect(options).toHaveText([/কুমিল্লা জেলা\s*Cumilla/]);

    // No result, then recovery.
    options = await searchDistricts(page, "London");
    await expect(options).toHaveCount(0);
    await expect(page.getByText("No results found.")).toBeVisible();
    options = await searchDistricts(page, "dhaka");
    await expect(options).toHaveCount(1);

    // Keyboard selection.
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(district).toHaveText(/ঢাকা জেলা/);

    const upazila = page.getByRole("combobox", { name: /^Upazila/ });
    await upazila.click();
    await page
      .getByRole("combobox", { name: "Search upazilas..." })
      .fill("savar");
    await expect(page.getByRole("option", { name: /সাভার/ })).toBeVisible();
    await expect(page.getByRole("option", { name: /ধামরাই/ })).toHaveCount(0);
    await page.getByRole("option", { name: /সাভার/ }).click();
    await expect(upazila).toHaveText(/সাভার উপজেলা/);

    await page.getByRole("button", { name: "Get delivery quote" }).click();
    await expect(
      page.getByRole("heading", { name: "Delivery quote" }),
    ).toBeVisible();
    // The quote uses the stable dataset ids, not the search text.
    expect(quoteRequests).toEqual([
      {
        geographyVersion: BANGLADESH_GEOGRAPHY_VERSION,
        divisionId: dhakaDivision.id,
        districtId: dhakaDistrict.id,
        upazilaId: savarUpazila.id,
      },
    ]);
    await expect(page.getByText("ঢাকা জেলা · সাভার উপজেলা")).toBeVisible();
  });
}
