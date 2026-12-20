import { expect, test } from "@playwright/test";

function mockApiUrl(baseURL: string | undefined, path: string): string {
  const url = new URL(baseURL!);
  url.port = String(Number(url.port) + 1);
  url.pathname = path;
  url.search = "";
  return url.toString();
}

function card(page: import("@playwright/test").Page, name: string) {
  return page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
}

test.describe("combo product cards", () => {
  test.beforeEach(async ({ request, baseURL }) => {
    const response = await request.put(
      `${mockApiUrl(baseURL, "/__e2e/product-grid")}?combos=1`,
    );
    expect(response.ok()).toBe(true);
  });

  test.afterEach(async ({ request, baseURL }) => {
    await request.delete(mockApiUrl(baseURL, "/__e2e/product-grid"));
  });

  test("tell similar combos apart by count, colors and how items are chosen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/shop?search=Classic+Polo");

    const fixed = card(page, "Classic Polo Combo 1");
    await expect(fixed.getByText("Combo of 3", { exact: true })).toBeVisible();
    await expect(
      fixed.getByText("Navy, Black, White", { exact: true }),
    ).toBeVisible();

    // Sold-out colors are not counted for a flexible combo.
    const oneSize = card(page, "Classic Polo Combo 2");
    await expect(
      oneSize.getByText("Combo of 2", { exact: true }),
    ).toBeVisible();
    await expect(
      oneSize.getByText("2 colors, one size for all", { exact: true }),
    ).toBeVisible();

    const mixed = card(page, "Classic Polo Combo 3");
    await expect(mixed.getByText("Combo of 4", { exact: true })).toBeVisible();
    await expect(
      mixed.getByText("5 colors, mix sizes", { exact: true }),
    ).toBeVisible();

    // Single products keep their plain card.
    await page.goto("/shop?search=Grid+Tee+1");
    const single = card(page, "Grid Tee 1");
    await expect(single).toBeVisible();
    await expect(single.getByText(/Combo/)).toHaveCount(0);
  });
});

test("product purchase area states payment, delivery and returns from the published policies", async ({
  page,
}) => {
  // The Refund Policy page may compile on its first visit, which takes a while on CI.
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/shop/products/e2e-combo");
  const facts = page.getByRole("list", {
    name: "Payment, delivery and returns",
  });
  await expect(facts).toContainText(
    "Cash on delivery. Pay when your order arrives.",
  );
  await expect(facts).toContainText("We deliver within Bangladesh.");
  await expect(facts).toContainText(
    "contact us within 3 days of receiving your parcel",
  );
  // The same window is stated on the Refund Policy it links to.
  await facts.getByRole("link", { name: "Refund Policy" }).click();
  // The dev server compiles a page on its first visit.
  await expect(page).toHaveURL(/\/refund-policy$/, { timeout: 60_000 });
  await expect(page.getByText("3 days", { exact: true })).toBeVisible();
  // WhatsApp ordering stays beside the facts.
  await page.goBack();
  await expect(
    page.getByRole("link", { name: /Order On WhatsApp|Ask On WhatsApp/ }),
  ).toBeVisible();
});
