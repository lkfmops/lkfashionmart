import { expect, test } from "@playwright/test";

// Runs against the production build: prefetching and the back/forward route
// cache behave differently in `next dev`.
const fixtureUrl = new URL(
  "/__e2e/product-grid",
  process.env.API_INTERNAL_URL ?? "http://127.0.0.1:3001",
).href;

test.describe("infinite product grids", () => {
  test.use({ viewport: { width: 390, height: 680 }, reducedMotion: "reduce" });

  test.beforeEach(async ({ request }) => {
    expect((await request.put(fixtureUrl)).ok()).toBe(true);
  });

  test.afterEach(async ({ request }) => {
    await request.delete(fixtureUrl);
  });

  test("appends filtered results once per page and stops at the end", async ({
    page,
  }) => {
    const requests: URL[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname === "/api/v1/catalog/products") requests.push(url);
    });
    await page.goto(
      "/shop/categories/t-shirts?limit=12&search=Grid&color=Blue&color=Red&size=M&minPriceBdt=0&sort=price-ascending",
    );
    const cards = page.locator("main article h2");
    await expect(cards).toHaveCount(12);
    const first = await cards.first().textContent();
    const more = page.getByRole("link", { name: "Load more products" });
    await expect(more).toHaveAttribute("href", /offset=12/);
    await more.scrollIntoViewIfNeeded();
    await expect(cards).toHaveCount(23);
    await expect(cards.first()).toHaveText(first!);
    expect(new Set(await cards.allTextContents()).size).toBe(23);
    await expect(more).toHaveCount(0);
    expect(requests).toHaveLength(1);
    const params = requests[0]!.searchParams;
    expect(params.getAll("color")).toEqual(["Blue", "Red"]);
    expect(params.get("cursor")).toBeTruthy();
    expect(Object.fromEntries(params)).toMatchObject({
      category: "t-shirts",
      search: "Grid",
      size: "M",
      minPriceBdt: "0",
      sort: "price-ascending",
      limit: "12",
      offset: "12",
    });
  });

  test("shows every product when one is unpublished between batches", async ({
    page,
    request,
  }) => {
    await page.goto("/shop?limit=12");
    const cards = page.locator("main article h2");
    await expect(cards).toHaveCount(12);
    const removed = await cards.first().textContent();
    const slug = removed!.toLowerCase().replaceAll(" ", "-");
    await request.patch(`${fixtureUrl}?remove=${slug}`);
    await page
      .getByRole("link", { name: "Load more products" })
      .scrollIntoViewIfNeeded();
    // An offset of 12 would now start one product later and skip one.
    await expect(cards).toHaveCount(23);
    expect(new Set(await cards.allTextContents()).size).toBe(23);
  });

  test("stops loading on scroll after two batches so the footer stays reachable", async ({
    page,
  }) => {
    await page.goto("/shop?limit=5");
    const cards = page.locator("main article");
    const more = page.getByRole("link", { name: "Load more products" });
    await more.scrollIntoViewIfNeeded();
    await expect(cards).toHaveCount(10);
    await more.scrollIntoViewIfNeeded();
    await expect(cards).toHaveCount(15);
    await more.scrollIntoViewIfNeeded();
    await page.waitForLoadState("networkidle");
    await expect(cards).toHaveCount(15);
    await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
    await expect(page.getByRole("contentinfo")).toBeInViewport();
    await more.click();
    await expect(cards).toHaveCount(20);
  });

  test("holds a row of skeleton cards while a batch loads", async ({
    page,
  }) => {
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/v1/catalog/products?**", async (route) => {
      await released;
      await route.continue();
    });
    await page.goto("/shop?limit=12");
    await page
      .getByRole("link", { name: "Load more products" })
      .scrollIntoViewIfNeeded();
    const skeletons = page.locator('main li[aria-hidden="true"]');
    await expect(skeletons).toHaveCount(4);
    release();
    await expect(page.locator("main article")).toHaveCount(23);
    await expect(skeletons).toHaveCount(0);
  });

  test("keeps cards on error and retries", async ({ page }) => {
    await page.route(
      "**/api/v1/catalog/products?**",
      (route) => route.fulfill({ status: 503 }),
      { times: 1 },
    );
    await page.goto("/shop/new?limit=10");
    const cards = page.locator("main article");
    await expect(cards).toHaveCount(10);
    await page
      .getByRole("link", { name: "Load more products" })
      .scrollIntoViewIfNeeded();
    const retry = page.getByRole("link", { name: "Try again" });
    await expect(retry).toBeVisible();
    await expect(cards).toHaveCount(10);
    await retry.click();
    await expect(cards).toHaveCount(20);
  });

  test("keyboard loading keeps focus and Back restores the last card without refetching", async ({
    page,
  }) => {
    let requests = 0;
    await page.route("**/api/v1/catalog/products?**", async (route) => {
      requests++;
      const response = await route.fetch();
      const json = await response.json();
      // Reuse the mock server's product detail page for the last card.
      json.products.at(-1).slug = "media-e2e-fixture";
      await route.fulfill({ response, json });
    });
    await page.goto("/shop?limit=12");
    const more = page.getByRole("link", { name: "Load more products" });
    await more.focus();
    await more.press("Enter");
    const cards = page.locator("main article");
    await expect(cards).toHaveCount(23);
    await expect(cards.nth(12).getByRole("link")).toBeFocused();
    const last = cards.last().getByRole("link");
    await last.click();
    await expect(page).toHaveURL(/shop\/products\/media-e2e-fixture/);
    await page.goBack();
    await expect(last).toBeInViewport();
    expect(requests).toBe(1);
  });

  test("skips a product repeated at the page boundary", async ({ page }) => {
    await page.addInitScript(() =>
      Reflect.deleteProperty(window, "IntersectionObserver"),
    );
    await page.route("**/api/v1/catalog/products?**", async (route) => {
      const url = new URL(route.request().url());
      // The last card of page one moved to the start of page two.
      url.searchParams.delete("cursor");
      url.searchParams.set("offset", "11");
      const response = await route.fetch({ url: url.href });
      const json = await response.json();
      await route.fulfill({ response, json: { ...json, offset: 12 } });
    });
    await page.goto("/shop?limit=12");
    const more = page.getByRole("link", { name: "Load more products" });
    await more.scrollIntoViewIfNeeded();
    const cards = page.locator("main article h2");
    await expect(cards).toHaveCount(12);
    await more.click();
    await expect(cards).toHaveCount(23);
    expect(new Set(await cards.allTextContents()).size).toBe(23);
  });

  test("covers a product with a skeleton only while it opens", async ({
    page,
  }) => {
    await page.goto("/shop?limit=12");
    const cards = page.locator("main article");
    await expect(cards).toHaveCount(12);
    await expect(page.locator('main [data-slot="skeleton"]')).toHaveCount(0);
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/shop/products/**", async (route) => {
      await released;
      await route.continue();
    });
    await cards.first().getByRole("link").first().click();
    await expect(cards.first().locator('[data-slot="skeleton"]')).toBeVisible();
    release();
    await expect(page).toHaveURL(/\/shop\/products\//);
  });

  test("the homepage previews new arrivals without loading more", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("list", { name: "New arrivals" }).getByRole("article"),
    ).toHaveCount(10);
    await expect(
      page.getByRole("link", { name: "Load more products" }),
    ).toHaveCount(0);
  });

  test("indexes only the default list and its pages", async ({ page }) => {
    const robots = page.locator('meta[name="robots"]');
    const canonical = page.locator('link[rel="canonical"]');
    await page.goto("/shop?offset=24");
    await expect(canonical).toHaveAttribute("href", /\/shop\?offset=24$/);
    await expect(robots).toHaveCount(0);
    for (const variant of [
      "/shop?sort=price-ascending",
      "/shop/new?limit=10",
    ]) {
      await page.goto(variant);
      await expect(robots).toHaveAttribute("content", "noindex, follow");
      await expect(canonical).toHaveCount(0);
    }
  });

  test("retains direct page links without JavaScript", async ({
    browser,
    baseURL,
  }) => {
    const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
    await page.goto("/shop/new?limit=10");
    await expect(page.locator("main article")).toHaveCount(10);
    await page.getByRole("link", { name: "Load more products" }).click();
    await expect(page).toHaveURL(/offset=10/);
    await page.getByRole("link", { name: "Previous" }).click();
    await expect(page).toHaveURL("/shop/new?limit=10");
    await page.close();
  });
});
