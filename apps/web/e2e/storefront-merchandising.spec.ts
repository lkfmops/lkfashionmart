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

  test("float only the combo badge over the image, with no variant detail", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/shop?search=Classic+Polo");

    const fixed = card(page, "Classic Polo Combo 1");
    const badge = fixed.locator("[data-combo-badge]");
    await expect(badge).toHaveText("Combo of 3");
    await expect(badge).toBeVisible();
    await expect(badge).toHaveCSS("position", "absolute");
    const badgeBox = await badge.boundingBox();
    const headingBox = await fixed
      .getByRole("heading", { name: "Classic Polo Combo 1", exact: true })
      .boundingBox();
    expect(badgeBox).not.toBeNull();
    expect(headingBox).not.toBeNull();
    // Floating over the image means above the title in the card body.
    expect(badgeBox!.y + badgeBox!.height).toBeLessThan(headingBox!.y);
    await expect(fixed.locator("[data-combo-detail]")).toHaveCount(0);
    await expect(
      fixed.getByText("Navy, Black, White", { exact: true }),
    ).toHaveCount(0);

    const oneSize = card(page, "Classic Polo Combo 2");
    await expect(
      oneSize.getByText("Combo of 2", { exact: true }),
    ).toBeVisible();
    await expect(oneSize.locator("[data-combo-detail]")).toHaveCount(0);

    const mixed = card(page, "Classic Polo Combo 3");
    await expect(mixed.getByText("Combo of 4", { exact: true })).toBeVisible();
    await expect(mixed.locator("[data-combo-detail]")).toHaveCount(0);

    // Single products keep their plain card.
    await page.goto("/shop?search=Grid+Tee+1");
    const single = card(page, "Grid Tee 1");
    await expect(single).toBeVisible();
    await expect(single.getByText(/Combo/)).toHaveCount(0);
  });

  test("category route filters Singles and Combos with a canonical All URL", async ({
    page,
  }) => {
    await page.goto("/shop/categories/t-shirts");
    const typeNav = page.getByRole("navigation", {
      name: "Filter by product type",
    });
    await expect(typeNav.getByRole("link", { name: /All/ })).toBeVisible();
    await expect(typeNav.getByRole("link", { name: /Singles/ })).toBeVisible();
    await typeNav.getByRole("link", { name: /Combos/ }).click();
    await expect(page).toHaveURL(
      /\/shop\/categories\/t-shirts\?(limit=\d+&)?type=combo$/,
    );
    await expect(card(page, "Classic Polo Combo 1")).toBeVisible();
    await expect(card(page, "Grid Tee 1")).toHaveCount(0);
    // The type facet canonicalizes to the unfiltered category.
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      /\/shop\/categories\/t-shirts$/,
    );
    await typeNav.getByRole("link", { name: /Singles/ }).click();
    await expect(page).toHaveURL(
      /\/shop\/categories\/t-shirts\?(limit=\d+&)?type=single$/,
    );
    await expect(card(page, "Grid Tee 1")).toBeVisible();
    await expect(card(page, "Classic Polo Combo 1")).toHaveCount(0);
    await typeNav.getByRole("link", { name: /All/ }).click();
    await expect(page).toHaveURL(/\/shop\/categories\/t-shirts(\?limit=\d+)?$/);
  });
});

test.describe("homepage and shop audiences", () => {
  test.afterEach(async ({ request, baseURL }) => {
    await request.delete(mockApiUrl(baseURL, "/__e2e/product-grid"));
  });

  test("homepage shows a row per audience with products, each product once", async ({
    page,
    request,
    baseURL,
  }) => {
    // 23 grid tees, every third of them a kids product.
    const fixture = await request.put(
      `${mockApiUrl(baseURL, "/__e2e/product-grid")}?kids=1`,
    );
    expect(fixture.ok()).toBe(true);
    // Wider than the container's max width, so a shelf still inside it
    // would be visibly narrower than the viewport.
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto("/");
    const shelves = ["New Arrivals", "Kids", "Unisex"];
    for (const name of shelves) {
      const shelf = page.getByRole("region", { name, exact: true });
      await expect(shelf.getByRole("article").first()).toBeVisible();
      expect(await shelf.getByRole("article").count()).toBeLessThanOrEqual(8);
      // Product shelves are full width with only small page padding;
      // title and "See all" align to the grid edges.
      const shelfBox = await shelf.boundingBox();
      const titleBox = await shelf
        .getByRole("heading", { level: 2 })
        .boundingBox();
      const seeAllBox = await shelf
        .getByRole("link", { name: `See all ${name}` })
        .boundingBox();
      expect(shelfBox).not.toBeNull();
      expect(titleBox).not.toBeNull();
      expect(seeAllBox).not.toBeNull();
      expect(shelfBox!.x).toBeLessThanOrEqual(16);
      expect(shelfBox!.width).toBeGreaterThanOrEqual(1600 - 32);
      expect(Math.abs(titleBox!.x - shelfBox!.x)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(
          seeAllBox!.x + seeAllBox!.width - (shelfBox!.x + shelfBox!.width),
        ),
      ).toBeLessThanOrEqual(1);
    }
    // Mobile keeps the same small padding, no clipped overflow.
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileBox = await page
      .getByRole("region", { name: "New Arrivals", exact: true })
      .boundingBox();
    expect(mobileBox).not.toBeNull();
    expect(mobileBox!.x).toBeLessThanOrEqual(12);
    expect(mobileBox!.x + mobileBox!.width).toBeLessThanOrEqual(390);
    // No row for an audience without products.
    for (const name of ["Men", "Women"]) {
      await expect(page.getByRole("region", { name, exact: true })).toHaveCount(
        0,
      );
    }
    await expect(
      page.getByRole("link", { name: "See all New Arrivals" }),
    ).toHaveAttribute("href", "/shop/new");
    await expect(
      page.getByRole("link", { name: "See all Kids" }),
    ).toHaveAttribute("href", "/shop?audience=kids");
    const names = await page
      .getByRole("region")
      .filter({ has: page.getByRole("article") })
      .getByRole("heading", { level: 3 })
      .allTextContents();
    expect(names.length).toBeGreaterThan(8);
    expect(new Set(names).size).toBe(names.length);
  });

  test("homepage shelves lead with in-stock products and hide a sold-out audience", async ({
    page,
    request,
    baseURL,
  }) => {
    // Every kids tee is sold out; unisex tees are in stock.
    const fixture = await request.put(
      `${mockApiUrl(baseURL, "/__e2e/product-grid")}?kids=1&soldoutKids=1`,
    );
    expect(fixture.ok()).toBe(true);
    await page.goto("/");
    const arrivals = page.getByRole("region", {
      name: "New Arrivals",
      exact: true,
    });
    await expect(arrivals.getByRole("article").first()).toBeVisible();
    // In-stock-first: no sold-out kids tee fills New Arrivals while
    // in-stock unisex tees exist, and the Kids shelf is hidden entirely.
    await expect(arrivals.getByText("Sold out", { exact: true })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("region", { name: "Kids", exact: true }),
    ).toHaveCount(0);
    const unisex = page.getByRole("region", { name: "Unisex", exact: true });
    await expect(unisex.getByRole("article").first()).toBeVisible();
    await expect(unisex.getByText("Sold out", { exact: true })).toHaveCount(0);
  });

  test("shop chips filter by audiences that have products", async ({
    page,
    request,
    baseURL,
  }) => {
    const fixture = await request.put(
      `${mockApiUrl(baseURL, "/__e2e/product-grid")}?kids=1`,
    );
    expect(fixture.ok()).toBe(true);
    await page.goto("/shop");
    const chips = page.getByRole("navigation", { name: "Shop by audience" });
    await expect(chips.getByRole("link")).toHaveText([
      "All",
      "Kids 8 products",
      "Unisex 15 products",
    ]);
    await expect(chips.getByRole("link", { name: "All" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await chips.getByRole("link", { name: /^Kids/ }).click();
    await expect(page).toHaveURL(/\/shop\?audience=kids$/);
    await expect(chips.getByRole("link", { name: /^Kids/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      page
        .getByRole("region", { name: "Product results" })
        .getByRole("article"),
    ).toHaveCount(8);
    // The filter panel no longer repeats the audience choice.
    await expect(page.getByRole("radio")).toHaveCount(0);
    await chips.getByRole("link", { name: "All" }).click();
    await expect(page).toHaveURL(/\/shop$/);

    // Shoppers sort by newest or price; the default order is unnamed.
    const sort = page.getByRole("combobox", { name: "Sort by" });
    await expect(sort).toHaveText("Sort by");
    await sort.click();
    await expect(page.getByRole("option")).toHaveText([
      "Newest",
      "Price: low to high",
      "Price: high to low",
    ]);
  });
});

test("floating WhatsApp button shows on the homepage only", async ({
  page,
}) => {
  const whatsapp = page.getByRole("link", {
    name: "Chat with LK Fashion Mart on WhatsApp",
  });
  await page.goto("/");
  await expect(whatsapp).toBeVisible();
  await page.goto("/shop");
  await expect(whatsapp).toHaveCount(0);
  await page.goto("/shop/products/e2e-combo");
  await expect(whatsapp).toHaveCount(0);
});

test("phone header icons stay clear of the centred logo at 320px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  const header = page.getByRole("banner");
  const logo = header.getByRole("link", { name: "LK Fashion Mart home" });
  const search = header.getByRole("button", { name: "Open search" });
  const logoBox = await logo.boundingBox();
  const searchBox = await search.boundingBox();
  expect(searchBox!.x).toBeGreaterThanOrEqual(logoBox!.x + logoBox!.width);
  // When they overlapped, the logo link took the tap meant for search.
  await search.click();
  await expect(page.getByRole("searchbox")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("footer keeps the page gutter where the container fills the screen", async ({
  page,
}) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  const copyright = footer.getByText(/All rights reserved/);
  const disclosure = footer.getByText(/Microsoft Clarity analytics/);
  // At exactly 1024 and 1280px the container is as wide as the screen.
  for (const width of [1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const left = await copyright.boundingBox();
    const right = await disclosure.boundingBox();
    expect(left!.x).toBeGreaterThanOrEqual(20);
    expect(right!.x + right!.width).toBeLessThanOrEqual(width - 20 + 0.5);
  }
});

test("product purchase area states payment, delivery and returns from the published policies", async ({
  page,
}) => {
  // The Refund Policy page may compile on its first visit, which takes a while on CI.
  test.setTimeout(process.env.CI ? 180_000 : 90_000);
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
    page.getByRole("link", { name: /^(WhatsApp|Ask WhatsApp)$/ }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Messenger" })).toHaveAttribute(
    "href",
    "https://www.facebook.com/lkfashionmart.official",
  );
  await page.getByText("Delivery & cash on delivery").click();
  await expect(page.getByText(/product \+ delivery ৳2,080/)).toBeVisible();
  await expect(page.getByText(/product \+ delivery ৳2,120/)).toBeVisible();
});
