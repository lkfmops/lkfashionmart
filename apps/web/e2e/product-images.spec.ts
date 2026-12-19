import { expect, test } from "@playwright/test";
import type { Page, Route } from "@playwright/test";

// The mock API gives "Grid Tee N" a main image with media id suffix N*10-9 and
// a hover image with suffix N*10-8 (see /__e2e/product-grid?images=2).
function gridMediaId(tee: number, image: 1 | 2): string {
  return `00000000-0000-4000-9000-${String((tee - 1) * 10 + image).padStart(12, "0")}`;
}

function mockApiUrl(baseURL: string | undefined, path: string): string {
  const url = new URL(baseURL!);
  url.port = String(Number(url.port) + 1);
  url.pathname = path;
  url.search = "";
  return url.toString();
}

/** Makes these media ids answer like the live outage: 503 with an error body. */
async function failMedia(page: Page, mediaIds: string[]): Promise<void> {
  const failing = new Set(mediaIds);
  await page.route("**/api/v1/catalog/media/**", async (route: Route) => {
    const mediaId = new URL(route.request().url()).pathname.split("/")[5];
    if (mediaId && failing.has(mediaId)) {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          statusCode: 503,
          errorCode: "CATALOG_MEDIA_STORAGE_UNAVAILABLE",
        }),
      });
      return;
    }
    await route.fallback();
  });
}

function card(page: Page, name: string) {
  return page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
}

async function opacity(locator: ReturnType<Page["locator"]>): Promise<string> {
  return locator.evaluate((element) => getComputedStyle(element).opacity);
}

test.describe("product card images", () => {
  test.use({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });

  test.beforeEach(async ({ request, baseURL }) => {
    const response = await request.put(
      `${mockApiUrl(baseURL, "/__e2e/product-grid")}?images=2`,
    );
    expect(response.ok()).toBe(true);
  });

  test.afterEach(async ({ request, baseURL }) => {
    await request.delete(mockApiUrl(baseURL, "/__e2e/product-grid"));
  });

  test("keeps a working main image visible when the hover image fails", async ({
    page,
  }) => {
    await failMedia(page, [
      gridMediaId(1, 2),
      gridMediaId(2, 1),
      gridMediaId(3, 1),
      gridMediaId(3, 2),
    ]);
    await page.goto("/shop?limit=24");

    // Grid Tee 1: hover image fails, main image stays on hover and focus.
    const brokenHover = card(page, "Grid Tee 1");
    const main = brokenHover.locator('[data-card-image="primary"]');
    await expect(main).toHaveAttribute("data-load-state", "loaded");
    await expect(
      brokenHover.locator('[data-card-image="secondary"]'),
    ).toHaveCount(0);
    await brokenHover.getByRole("link", { name: "View Grid Tee 1" }).hover();
    expect(await opacity(main)).toBe("1");
    await expect(main).toBeVisible();

    // Grid Tee 2: main image fails, the loaded hover image takes its place.
    const brokenMain = card(page, "Grid Tee 2");
    await expect(brokenMain.locator('[data-card-image="primary"]')).toHaveCount(
      0,
    );
    const replacement = brokenMain.getByRole("img", {
      name: "Grid Tee 2 image 2",
    });
    await expect(replacement).toBeVisible();
    expect(await opacity(replacement)).toBe("1");

    // Grid Tee 3: both fail, the card shows a placeholder and stays a link.
    const bothBroken = card(page, "Grid Tee 3");
    await expect(
      bothBroken.locator('[data-card-image="placeholder"]'),
    ).toBeVisible();
    await expect(bothBroken.getByRole("img")).toHaveCount(0);
    await expect(
      bothBroken.getByRole("link", { name: "View Grid Tee 3" }),
    ).toHaveAttribute("href", "/shop/products/grid-tee-3");
  });

  test("swaps to a loaded hover image on pointer hover and keyboard focus", async ({
    page,
  }) => {
    await page.goto("/shop?limit=24");
    const healthy = card(page, "Grid Tee 4");
    const main = healthy.locator('[data-card-image="primary"]');
    const hover = healthy.locator('[data-card-image="secondary"]');
    await expect(hover).toHaveAttribute("data-load-state", "loaded");
    // The hover image is decorative; only the main image is announced.
    await expect(hover).toHaveAttribute("aria-hidden", "true");
    await expect(hover).toHaveAttribute("alt", "");
    expect(await opacity(hover)).toBe("0");

    await healthy.getByRole("link", { name: "View Grid Tee 4" }).hover();
    await expect.poll(() => opacity(hover)).toBe("1");
    await expect.poll(() => opacity(main)).toBe("0");

    await page.mouse.move(0, 0);
    await expect.poll(() => opacity(main)).toBe("1");

    // Keyboard focus shows the same swap through :focus-visible.
    const link = healthy.getByRole("link", { name: "View Grid Tee 4" });
    await link.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(link).toBeFocused();
    await expect.poll(() => opacity(hover)).toBe("1");
  });
});

test("product gallery shows a placeholder for a failed detail image", async ({
  page,
}) => {
  // Both fixture images share one detail URL; fail every media request for it.
  await page.route("**/api/v1/catalog/media/**/detail/**", (route) =>
    route.fulfill({ status: 503, body: "" }),
  );
  await page.goto("/shop/products/media-e2e-fixture");
  const gallery = page.getByRole("region", {
    name: "Media E2E fixture product images",
  });
  await expect(
    gallery.getByRole("img", {
      name: "A one-pixel product image used to verify media delivery. (image unavailable)",
    }),
  ).toBeVisible();
  await expect(gallery.getByText("Image unavailable").first()).toBeVisible();
});
