import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  DEFAULT_LIST_PAGE_SIZE,
  type CatalogMedia,
} from "@lkfashionmart/contracts";
import { chooseSelectOption } from "./select";

async function openProductActions(page: Page, productName: string) {
  const productRow = page.getByRole("row").filter({ hasText: productName });
  const actionsButton = productRow.getByRole("button", {
    name: /^Actions for products row \d+$/,
  });
  await expect(async () => {
    await actionsButton.click();
    await expect(actionsButton).toHaveAttribute("aria-expanded", "true", {
      timeout: 500,
    });
  }).toPass({ timeout: 10_000 });
}

async function openProductEdit(page: Page, productName: string) {
  await openProductActions(page, productName);
  await page.getByRole("menuitem", { name: "Edit product" }).click();
}

const productImageFixture = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVQImWO4I+d2R86NAYUCAFJZB4Fg78ImAAAAAElFTkSuQmCC",
  "base64",
);

async function uploadProductImage(page: Page, altText: string): Promise<void> {
  await page.getByLabel("Choose images").setInputFiles({
    name: "front.png",
    mimeType: "image/png",
    buffer: productImageFixture,
  });
  // Alt text is prefilled from the descriptive file name, then replaced.
  await expect(page.getByLabel("Alt text for front.png")).toHaveValue("Front");
  await page.getByLabel("Alt text for front.png").fill(altText);
  await page.getByRole("button", { name: "Upload images" }).click();
  await expect(
    page.getByLabel("Alt text for image 1", { exact: true }),
  ).toHaveValue(altText);
}

test("admin sidebar follows permissions and closes after mobile navigation", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([
    {
      name: "lkfashionmart-e2e-role",
      value: "staff",
      url: baseURL!,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/catalog");
  const sidebarWrapper = page.locator('[data-slot="sidebar-wrapper"]');
  await expect(sidebarWrapper).toHaveAttribute("data-mobile", "true");
  await page.getByRole("button", { name: "Toggle Sidebar" }).click();

  await expect(
    page.locator('[data-slot="sidebar"][data-mobile="true"]'),
  ).toBeVisible();
  const navigation = page.getByRole("navigation", { name: "Administration" });
  await expect(
    navigation.getByRole("link", { name: "Categories" }),
  ).toHaveCount(0);
  await navigation.getByRole("link", { name: "Size guides" }).click();
  await expect(page).toHaveURL(/\/admin\/catalog\/size-guides$/);
  await expect(
    page.locator('[data-slot="sidebar"][data-mobile="true"]'),
  ).not.toBeVisible();
  await page.goto("/admin");
  await expect(
    page.getByRole("link", { name: "Manage categories" }),
  ).toHaveCount(0);

  await context.clearCookies({ name: "lkfashionmart-e2e-role" });
  await context.addCookies([
    {
      name: "lkfashionmart-e2e-role",
      value: "admin",
      url: baseURL!,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.reload();
  await expect(sidebarWrapper).toHaveAttribute("data-mobile", "true");
  await page.getByRole("button", { name: "Toggle Sidebar" }).click();
  await expect(
    navigation.getByRole("link", { name: "Categories" }),
  ).toBeVisible();
  await navigation.getByRole("link", { name: "Categories" }).click();
  await expect(page).toHaveURL(/\/admin\/catalog\/categories$/);
  await page.goto("/admin");
  await expect(
    page.getByRole("link", { name: "Manage categories" }),
  ).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(sidebarWrapper).toHaveAttribute("data-mobile", "false");
  const desktopSidebar = page.locator('[data-slot="sidebar"][data-state]');
  await expect(desktopSidebar).toBeVisible();
  await expect(desktopSidebar).toHaveAttribute("data-state", "expanded");
  await page.getByRole("button", { name: "Toggle Sidebar" }).click();
  await expect(desktopSidebar).toHaveAttribute("data-state", "collapsed");
  await page.reload();
  await expect(desktopSidebar).toHaveAttribute("data-state", "collapsed");
});

test("staff manages reusable size guides and apparel products safely", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(process.env.CI ? 300_000 : 120_000);

  await page.goto("/shop");
  await expect(
    page.getByRole("heading", { name: "Products", level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "No products are available yet" }),
  ).toBeVisible();

  await page.goto(`/shop?search=${"x".repeat(161)}&audience=unisex`);
  await expect(page.locator('p[role="alert"]')).toContainText(
    "The search or filters in this URL are invalid.",
  );
  await expect(
    page.getByRole("link", { name: /LK Fashion Mart E2E/ }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Clear search and filters" }).click();

  const malformedSlug = await page.goto("/shop/products/INVALID-SLUG");
  expect(malformedSlug?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Page not found", level: 1 }),
  ).toBeVisible();
  await page.goto("/");

  await page.goto("/account");
  await expect(
    page.getByRole("heading", { name: "Your account", level: 1 }),
  ).toBeVisible();
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();

  await context.addCookies([
    {
      name: "lkfashionmart-e2e-role",
      value: "staff",
      url: baseURL!,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/admin/catalog/size-guides/create");
  await expect(
    page.getByRole("heading", { name: "Create size guide", level: 1 }),
  ).toBeVisible();
  await page.getByLabel("Guide name").fill("LK Fashion Mart Classic Tee");
  await page.getByRole("combobox", { name: "Guide category" }).click();
  await expect(
    page.getByRole("option", { name: "Clothing", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("option", { name: "Clothing / T-shirts", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("option", { name: "Sweatwear", exact: true }),
  ).toBeEnabled();
  await page.getByRole("option", { name: "Clothing", exact: true }).click();
  await page.getByLabel("Fit (optional)").fill("Regular");
  await page.getByRole("button", { name: "Add size" }).click();
  await page.getByRole("button", { name: "Add size" }).click();
  await page.locator("#size-label-0").fill("S");
  await page.locator("#size-0-chest_width").fill("20.0");
  await page.locator("#size-0-body_length").fill("28.0");
  await page.locator("#size-label-1").fill("M");
  await page.locator("#size-1-chest_width").fill("21.0");
  await page.locator("#size-1-body_length").fill("29.0");
  const secondSizeHandle = page.getByRole("button", {
    name: "Reorder size row 2",
  });
  await secondSizeHandle.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Space");
  await expect(page.getByLabel("Size label, row 1")).toHaveValue("M");
  await expect(page.getByLabel("Size label, row 2")).toHaveValue("S");
  await page.getByRole("button", { name: "Create guide" }).click();
  await expect(page).toHaveURL(/\/admin\/catalog\/size-guides$/);
  const sizeGuideRow = page
    .getByRole("row")
    .filter({ hasText: "LK Fashion Mart Classic Tee" })
    .first();
  await sizeGuideRow
    .getByRole("button", { name: /^Actions for size guides row \d+$/ })
    .click();
  await page.getByRole("menuitem", { name: "Edit size guide" }).click();
  await expect(page).toHaveURL(/\/admin\/catalog\/size-guides\/.+\/edit$/);
  await expect(page.getByLabel("Size label, row 1")).toHaveValue("M");
  await expect(page.getByLabel("Size label, row 2")).toHaveValue("S");
  await expect(
    page.getByRole("columnheader", { name: "Chest width (in)" }),
  ).toBeVisible();
  await expect(page.locator("#size-0-chest_width")).toHaveValue("21");
  await expect(page.locator("#size-0-body_length")).toHaveValue("29");
  const guideEditId = new URL(page.url()).pathname.split("/").at(-2);
  if (!guideEditId) throw new Error("Size guide edit URL has no guide ID.");
  const staleGuidePattern = `**/api/v1/catalog/size-guides/${guideEditId}`;
  await page.route(staleGuidePattern, async (route) => {
    if (route.request().method() !== "PATCH") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 412,
      json: {
        statusCode: 412,
        message:
          "This size guide changed after you opened it. Reload the latest version before saving.",
      },
    });
  });
  await page
    .getByLabel("Guide name")
    .fill("LK Fashion Mart Classic Tee stale edit");
  await page.getByRole("button", { name: "Save guide" }).click();
  await expect(page.locator('p[role="alert"]')).toContainText(
    "This size guide changed after you opened it.",
  );
  page.once("dialog", (dialog) => {
    expect(dialog.message()).toBe(
      "Reload the latest size guide? Unsaved changes will be lost.",
    );
    void dialog.accept();
  });
  await page.getByRole("button", { name: "Reload latest size guide" }).click();
  await expect(page.getByLabel("Guide name")).toHaveValue(
    "LK Fashion Mart Classic Tee",
  );
  await page.unroute(staleGuidePattern);
  await page.goto("/admin/catalog");
  await expect(
    page.getByRole("heading", { name: "Products", level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(0);
  await page.goto("/admin/catalog/create");
  await page.getByRole("combobox", { name: "Product category" }).click();
  await expect(
    page.getByRole("option", { name: "Clothing", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("option", { name: "Clothing / T-shirts", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("option", { name: "Sweatwear", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("option", { name: "Clothing / T-shirts", exact: true })
    .click();
  await page.getByLabel("Fit (optional, for example Regular)").fill("Regular");
  await page.getByLabel("Fabric GSM").fill("180");
  await page.getByRole("button", { name: "Load 100 more size guides" }).click();
  await page.getByRole("combobox", { name: "Reusable size guide" }).click();
  await expect(
    page.getByRole("option", { name: /Legacy guide beyond the first page/ }),
  ).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page
    .getByLabel("Name", { exact: true })
    .fill("LK Fashion Mart E2E Tee");
  await page.locator("#product-slug").fill("lkfashionmart-e2e-tee");
  await page
    .getByLabel("Description", { exact: true })
    .fill("A test product used to verify the clothing catalog workflow.");
  await chooseSelectOption(page, "Audience", "Unisex");
  await page.getByRole("button", { name: "Add variant" }).click();
  await variantField(page, 1, "SKU").fill("AA-TEE-BLK-S");
  await variantField(page, 1, "Color").fill("Black");
  await variantField(page, 1, "Size").fill("S");
  await variantField(page, 1, "Selling price (BDT)").fill("1999");
  await page.getByRole("button", { name: "Add variant" }).click();
  await variantField(page, 2, "SKU").fill("AA-TEE-BLK-M");
  await variantField(page, 2, "Color").fill("Black");
  await variantField(page, 2, "Size").fill("M");
  await variantField(page, 2, "Selling price (BDT)").fill("2200");
  await chooseSelectOption(
    page,
    "Reusable size guide",
    /LK Fashion Mart Classic Tee/,
  );
  await variantField(page, 2, "Selling price (BDT)").fill("2200.50");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(
    page.getByText("Enter each price as a whole BDT amount, for example 1999."),
  ).toBeVisible();
  await variantField(page, 2, "Selling price (BDT)").fill("2200");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/admin\/catalog$/);

  await openProductEdit(page, "LK Fashion Mart E2E Tee");
  await expect(page.getByLabel("Fabric GSM")).toHaveValue("180");
  const staleProductPattern = "**/api/v1/catalog/products/*";
  await page.route(staleProductPattern, async (route) => {
    if (route.request().method() !== "PATCH") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 412,
      json: {
        statusCode: 412,
        message:
          "This product changed after you opened it. Reload the latest version before saving.",
      },
    });
  });
  await page
    .getByLabel("Description", { exact: true })
    .fill("A stale description that must not replace the latest product.");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator('p[role="alert"]')).toContainText(
    "This product changed after you opened it.",
  );
  page.once("dialog", (dialog) => {
    expect(dialog.message()).toBe(
      "Reload the latest product? Unsaved changes will be lost.",
    );
    void dialog.accept();
  });
  await page.getByRole("button", { name: "Reload latest product" }).click();
  await expect(page.getByLabel("Description", { exact: true })).toHaveText(
    "A test product used to verify the clothing catalog workflow.",
  );
  await page.unroute(staleProductPattern);
  await uploadProductImage(page, "Front view of LK Fashion Mart E2E Tee");
  // Clearing GSM saves null (unknown), so the PDP shows no fabric weight.
  await page.getByLabel("Fabric GSM").fill("");
  await page.getByLabel("Published on the storefront").check();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/admin\/catalog$/);
  await expect(page.getByText("Published", { exact: true })).toBeVisible();
  await expect(page.getByText("৳1,999", { exact: true })).toBeVisible();

  await page.goto("/shop/products/lkfashionmart-e2e-tee");
  await expect(page.getByText(/\d+ GSM/)).toHaveCount(0);
  await expect(
    page.getByText("Delivery & returns", { exact: true }),
  ).toHaveCount(0);
  // WhatsApp opens the support chat with the product and a link back to it.
  const productWhatsapp = new URL(
    (await page
      .getByRole("link", { name: "WhatsApp", exact: true })
      .getAttribute("href"))!,
  );
  expect(`${productWhatsapp.origin}${productWhatsapp.pathname}`).toBe(
    "https://wa.me/8801894948009",
  );
  const productMessage = productWhatsapp.searchParams.get("text")!;
  expect(productMessage).toContain("LK Fashion Mart E2E Tee");
  expect(productMessage).toContain(
    "http://localhost:3000/shop/products/lkfashionmart-e2e-tee",
  );

  await page.goto("/admin/catalog");
  const managedProducts = page.getByRole("main");
  await expect(
    managedProducts.getByRole("row", { name: /LK Fashion Mart E2E Tee/ }),
  ).toBeVisible();

  const productListPattern = "**/api/v1/catalog/products/manage?*";
  let refreshAttempts = 0;
  await page.route(productListPattern, async (route) => {
    refreshAttempts += 1;
    if (refreshAttempts === 1) {
      await route.fulfill({
        status: 503,
        json: {
          statusCode: 503,
          message: "Product refresh is temporarily unavailable.",
        },
      });
      return;
    }
    await route.continue();
  });

  await page.getByRole("button", { name: "Refresh products" }).click();
  const refreshAlert = managedProducts.getByRole("alert");
  await expect(refreshAlert).toContainText(
    "Product refresh is temporarily unavailable.",
  );
  await expect(refreshAlert).toContainText(
    "The product rows shown below may be outdated.",
  );
  await expect(
    managedProducts.getByRole("row", { name: /LK Fashion Mart E2E Tee/ }),
  ).toBeVisible();

  await refreshAlert
    .getByRole("button", { name: "Retry product refresh" })
    .click();
  await expect(refreshAlert).toHaveCount(0);
  await expect(
    managedProducts.getByRole("row", { name: /LK Fashion Mart E2E Tee/ }),
  ).toBeVisible();
  expect(refreshAttempts).toBe(2);

  await page.unroute(productListPattern);
  let overlappingRequests = 0;
  let releaseOlderRequest!: () => void;
  const olderRequestGate = new Promise<void>((resolve) => {
    releaseOlderRequest = resolve;
  });
  await page.route(productListPattern, async (route) => {
    overlappingRequests += 1;
    if (overlappingRequests === 1) {
      await olderRequestGate;
      await route.fulfill({
        status: 200,
        headers: { "x-e2e-response": "older" },
        json: {
          products: [],
          limit: DEFAULT_LIST_PAGE_SIZE,
          offset: 0,
          hasMore: false,
          nextOffset: null,
        },
      });
      return;
    }
    await route.continue();
  });

  const newerResponse = page.waitForResponse(
    (response) =>
      response.url().includes("/api/v1/catalog/products/manage?") &&
      response.status() === 200,
  );
  await page.evaluate(() => {
    const refreshButton = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Refresh products"]',
    );
    if (!refreshButton) throw new Error("Product refresh button was missing.");
    refreshButton.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    refreshButton.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await expect.poll(() => overlappingRequests).toBe(2);
  await newerResponse;
  await expect(
    page.getByRole("button", { name: "Refresh products" }),
  ).toBeEnabled();
  await expect(
    managedProducts.getByRole("row", { name: /LK Fashion Mart E2E Tee/ }),
  ).toBeVisible();

  const olderResponse = page.waitForResponse(
    async (response) =>
      response.url().includes("/api/v1/catalog/products/manage?") &&
      (await response.headerValue("x-e2e-response")) === "older",
  );
  releaseOlderRequest();
  await olderResponse;
  await expect(
    managedProducts.getByRole("row", { name: /LK Fashion Mart E2E Tee/ }),
  ).toBeVisible();
  await expect(refreshAlert).toHaveCount(0);
  await page.unroute(productListPattern);

  await page.goto("/");
  await page.getByRole("button", { name: "Open search" }).click();
  await chooseSelectOption(page, "Product category", "Clothing / T-shirts");
  const productFilters = page.locator('aside[aria-label="Product filters"]');
  const storefrontSearch = page.locator("header form").last();
  await storefrontSearch.getByRole("searchbox").fill("LK Fashion Mart E2E");
  await storefrontSearch.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/\/shop\/categories\/t-shirts/);
  await expect(page).toHaveURL(/search=LK\+Fashion\+Mart\+E2E/);
  await expect(page.getByText("From ৳1,999", { exact: true })).toBeVisible();
  await productFilters.getByRole("checkbox", { name: "Black" }).check();
  await expect(page).toHaveURL(/color=Black/);
  await productFilters.getByRole("checkbox", { name: "M" }).check();
  await expect(page).toHaveURL(/size=M/);
  await productFilters.getByRole("checkbox", { name: "S" }).check();
  await expect
    .poll(() => new URL(page.url()).searchParams.getAll("size"))
    .toEqual(expect.arrayContaining(["M", "S"]));
  await expect(page).toHaveURL(/\/shop\/categories\/t-shirts/);
  await expect(page).toHaveURL(/color=Black/);
  const selectedSizes = new URL(page.url()).searchParams.getAll("size");
  expect(selectedSizes).toEqual(expect.arrayContaining(["M", "S"]));
  await expect(page).toHaveURL(/search=LK\+Fashion\+Mart\+E2E/);
  await expect(
    page.getByRole("link", { name: "LK Fashion Mart E2E Tee", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("1 product shown", { exact: true }),
  ).toBeAttached();
  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(
    /\/shop\/categories\/t-shirts\?search=LK\+Fashion\+Mart\+E2E/,
  );
  // One click applies availability immediately: URL, chip and switch agree.
  const inStockSwitch = productFilters.getByRole("switch", {
    name: /In stock only/,
  });
  await inStockSwitch.click();
  await expect(page).toHaveURL(/inStockOnly=true/);
  await expect(
    page.getByRole("link", { name: "Remove In stock only filter" }),
  ).toBeVisible();
  await expect(inStockSwitch).toHaveAttribute("aria-checked", "true");
  await inStockSwitch.click();
  await expect(page).not.toHaveURL(/inStockOnly=true/);
  await expect(inStockSwitch).toHaveAttribute("aria-checked", "false");
  await expect(
    page.getByRole("link", { name: "Remove In stock only filter" }),
  ).toHaveCount(0);
  // Regression: toggling off must not crash the page (React removeChild
  // error from removing its hidden input), and a second on/off cycle works.
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  await inStockSwitch.click();
  await expect(page).toHaveURL(/inStockOnly=true/);
  await expect(inStockSwitch).toHaveAttribute("aria-checked", "true");
  await inStockSwitch.click();
  await expect(page).not.toHaveURL(/inStockOnly=true/);
  await expect(inStockSwitch).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  // True empty state: zero matches shows no unrelated products.
  await page.goto("/shop/categories/t-shirts?search=NoSuchProductXYZ");
  await expect(page.getByText("0 products match your filters")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "No matching products" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "LK Fashion Mart E2E Tee", exact: true }),
  ).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/shop/categories/t-shirts?search=LK+Fashion+Mart+E2E");
  await page.getByRole("button", { name: /Filters/ }).click();
  const mobileFilterSheet = page.getByRole("dialog", { name: "Filters" });
  await expect(mobileFilterSheet).toBeVisible();
  await mobileFilterSheet.getByRole("checkbox", { name: "Black" }).check();
  await mobileFilterSheet.getByRole("checkbox", { name: "S" }).check();
  // Phone filters are applied together, not on every tap.
  await expect(page).not.toHaveURL(/color=Black/);
  await mobileFilterSheet
    .getByRole("button", { name: /Show .*results?/ })
    .click();
  await expect(page).toHaveURL(/color=Black/);
  await expect(page).toHaveURL(/size=S/);
  await expect(page).toHaveURL(/search=LK\+Fashion\+Mart\+E2E/);
  await expect(mobileFilterSheet).not.toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/admin/catalog/create");

  let releaseSlugSuggestion!: () => void;
  let notifySlugSuggestionRequest!: () => void;
  const slugSuggestionRequest = new Promise<void>((resolve) => {
    notifySlugSuggestionRequest = resolve;
  });
  const slugSuggestionResponseGate = new Promise<void>((resolve) => {
    releaseSlugSuggestion = resolve;
  });
  const slugSuggestionPattern = "**/api/v1/catalog/products/slug-suggestion?*";
  await page.route(slugSuggestionPattern, async (route) => {
    notifySlugSuggestionRequest();
    await slugSuggestionResponseGate;
    await route.continue();
  });
  await page.getByLabel("Name", { exact: true }).fill("Duplicate slug item");
  await page.locator("#product-slug").fill("lkfashionmart-e2e-tee");
  await slugSuggestionRequest;
  const slugSuggestionResponse = page.waitForResponse((response) =>
    response.url().includes("/api/v1/catalog/products/slug-suggestion?"),
  );
  releaseSlugSuggestion();
  await slugSuggestionResponse;
  await page.unroute(slugSuggestionPattern);
  await expect(page.locator("#product-slug")).toHaveValue(
    "lkfashionmart-e2e-tee",
  );
  await chooseSelectOption(page, "Audience", "Unisex");
  await chooseSelectOption(page, "Product category", "Clothing / T-shirts");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(
    page.getByText("A product with this slug already exists"),
  ).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/shop");
  await expect(
    page.getByRole("link", { name: /LK Fashion Mart E2E Tee/ }).first(),
  ).toBeVisible();
  await page
    .getByRole("link", { name: /LK Fashion Mart E2E Tee/ })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "LK Fashion Mart E2E Tee", level: 1 }),
  ).toBeVisible();
  const startingPrice = "From ৳1,999";
  await expect(
    page.getByText(startingPrice, { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page
      .getByLabel("Quick purchase actions")
      .getByText(startingPrice, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "A test product used to verify the clothing catalog workflow.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "S", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "M", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Color: Black")).toBeVisible();
  await page.getByRole("button", { name: "S", exact: true }).click();
  const selectedPrice = "৳1,999";
  await expect(
    page.getByText(selectedPrice, { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page
      .getByLabel("Quick purchase actions")
      .getByText(selectedPrice, { exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/color=Black/);
  await expect(page).toHaveURL(/size=S/);
  // The size guide opens from a control next to the size selector.
  await page
    .locator("details summary")
    .filter({ hasText: "Size chart" })
    .click();
  const sizeGuideSheet = page
    .locator("details")
    .filter({ hasText: "Size chart" });
  await expect(sizeGuideSheet).toBeVisible();
  await expect(
    sizeGuideSheet.getByRole("switch", { name: "Use centimeters" }),
  ).toHaveCount(0);
  await expect(
    sizeGuideSheet.getByText("Chest", { exact: true }),
  ).toBeVisible();
  await expect(sizeGuideSheet.getByText("20", { exact: true })).toBeVisible();
  await expect(sizeGuideSheet.getByText("28", { exact: true })).toBeVisible();
  await page
    .locator("details summary")
    .filter({ hasText: "Size chart" })
    .click();
  await expect(
    sizeGuideSheet.getByText("Chest", { exact: true }),
  ).not.toBeVisible();

  await page.goto("/admin/catalog/create");
  await page
    .getByLabel("Name", { exact: true })
    .fill("LK Fashion Mart E2E T-shirt");
  await page.locator("#product-slug").fill("lkfashionmart-e2e-t-shirt");
  await chooseSelectOption(page, "Audience", "Men");
  await chooseSelectOption(page, "Product category", "Clothing / T-shirts");
  await page.getByLabel("Fit (optional, for example Regular)").fill("Regular");
  await page.getByRole("button", { name: "Add variant" }).click();
  await page
    .getByLabel("Description", { exact: true })
    .fill("A test product used to verify the clothing catalog workflow.");
  await variantField(page, 1, "SKU").fill("AA-TEE-WHT-M");
  await variantField(page, 1, "Color").fill("White");
  await variantField(page, 1, "Size").fill("M");
  await variantField(page, 1, "Selling price (BDT)").fill("1999");
  await chooseSelectOption(
    page,
    "Reusable size guide",
    /LK Fashion Mart Classic Tee/,
  );
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/admin\/catalog$/);

  await openProductEdit(page, "LK Fashion Mart E2E T-shirt");
  await uploadProductImage(page, "Front view of LK Fashion Mart E2E T-shirt");
  await page.getByLabel("Published on the storefront").check();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/admin\/catalog$/);

  await page.goto("/admin/catalog?limit=1&offset=0");
  await expect(
    page.getByRole("table", { name: "Products" }).locator("tbody tr"),
  ).toHaveCount(1);
  await page.getByRole("link", { name: "Go to next page" }).click();
  await expect(page).toHaveURL(/offset=1/);
  await expect(
    page.getByRole("table", { name: "Products" }).locator("tbody tr"),
  ).toHaveCount(1);
  await expect(
    page.getByRole("link", { name: "Go to previous page" }),
  ).toBeVisible();

  await page.goto("/?limit=1&offset=0&category=t-shirts");
  await expect(page).toHaveURL(
    /\/shop\/categories\/t-shirts\?limit=1&offset=0/,
  );
  const publicProductName = page.locator("main ul li h2");
  await expect(publicProductName).toHaveCount(2);
  expect(await publicProductName.allTextContents()).toEqual(
    expect.arrayContaining([
      "LK Fashion Mart E2E Tee",
      "LK Fashion Mart E2E T-shirt",
    ]),
  );
  await page.goto("/shop/categories/t-shirts?limit=1&offset=1");
  await expect(publicProductName).toHaveCount(1);
  await page.getByRole("link", { name: "Previous" }).click();
  await expect(page).toHaveURL("/shop/categories/t-shirts?limit=1");

  await page.goto("/admin/catalog");
  await openProductEdit(page, "LK Fashion Mart E2E T-shirt");
  await page.getByLabel("Published on the storefront").uncheck();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/admin\/catalog$/);

  await openProductActions(page, "LK Fashion Mart E2E Tee");
  const mediaEditHref = await page
    .getByRole("menuitem", { name: "Edit product" })
    .getAttribute("href");
  await page.keyboard.press("Escape");
  if (!mediaEditHref) throw new Error("Product edit link has no href.");
  const mediaProductId = mediaEditHref.split("/").at(-2);
  if (!mediaProductId) throw new Error("Product edit link has no product ID.");
  const mediaRow: CatalogMedia = {
    id: "7a641e03-941b-4605-9a6c-5d97f9684cf7",
    commandId: "b3dd6b45-82ac-4bf4-88d9-7c76cb14e879",
    productId: mediaProductId,
    variantId: null,
    altText: "Front view of LK Fashion Mart E2E Tee",
    reason: "Recover interrupted media upload",
    deletionReason: null,
    contentType: "image/png",
    sizeBytes: 68,
    sortOrder: 0,
    status: "uploading",
    createdAt: "2026-10-07T00:00:00.000Z",
    updatedAt: "2026-10-07T00:00:00.000Z",
  };
  let mediaRows: CatalogMedia[] = [mediaRow];
  let uploadAttempts = 0;
  let deleteAttempts = 0;
  const pngBuffer = productImageFixture;
  await page.route(
    "**/api/v1/catalog/products/manage/*/media**",
    async (route) => {
      const method = route.request().method();
      if (method === "GET") {
        if (new URL(route.request().url()).pathname.endsWith("/preview")) {
          await route.fulfill({
            status: 200,
            contentType: "image/png",
            body: pngBuffer,
          });
          return;
        }
        await route.fulfill({ status: 200, json: { media: mediaRows } });
        return;
      }
      if (method === "POST") {
        uploadAttempts += 1;
        if (uploadAttempts === 1) {
          await route.fulfill({
            status: 503,
            json: {
              statusCode: 503,
              message: "Storage is temporarily unavailable.",
              errorCode: "CATALOG_MEDIA_STORAGE_UNAVAILABLE",
            },
          });
          return;
        }
        mediaRows = [{ ...mediaRows[0]!, status: "ready" }];
        await route.fulfill({ status: 201, json: mediaRows[0] });
        return;
      }
      if (method === "PATCH") {
        const body = route.request().postDataJSON() as { altText: string };
        mediaRows = mediaRows.map((row) => ({ ...row, altText: body.altText }));
        await route.fulfill({ status: 200, json: mediaRows[0] });
        return;
      }
      if (method === "DELETE") {
        expect(route.request().postDataJSON()).toEqual({});
        deleteAttempts += 1;
        if (deleteAttempts === 1) {
          mediaRows = [
            {
              ...mediaRows[0]!,
              status: "deleting",
              deletionReason: null,
            },
          ];
          await route.fulfill({
            status: 503,
            json: {
              statusCode: 503,
              message: "Storage is temporarily unavailable.",
              errorCode: "CATALOG_MEDIA_STORAGE_UNAVAILABLE",
            },
          });
          return;
        }
        mediaRows = [];
        await route.fulfill({ status: 204, body: "" });
        return;
      }
      await route.fulfill({ status: 405 });
    },
  );

  await page.goto("/admin/catalog");
  await openProductEdit(page, "LK Fashion Mart E2E Tee");
  await expect(
    page.getByRole("heading", { name: "Product media" }),
  ).toBeVisible();
  await expect(
    page.getByText("Upload incomplete", { exact: true }),
  ).toBeVisible();
  const retryFile = page.getByLabel(
    "Choose original file to retry Front view of LK Fashion Mart E2E Tee",
  );
  await retryFile.setInputFiles({
    name: "front.png",
    mimeType: "image/png",
    buffer: pngBuffer,
  });
  await expect(
    page.getByRole("region", { name: "Product media" }).getByRole("alert"),
  ).toContainText("Storage is temporarily unavailable.");
  await retryFile.setInputFiles({
    name: "front.png",
    mimeType: "image/png",
    buffer: pngBuffer,
  });
  const uploadedPreview = page
    .getByRole("region", { name: "Product media" })
    .locator('img[src$="/preview"]');
  await expect(uploadedPreview).toBeVisible();
  await uploadedPreview.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      uploadedPreview.evaluate(
        (image) => (image as HTMLImageElement).naturalWidth,
      ),
    )
    .toBeGreaterThan(0);
  await page
    .getByLabel("Alt text for image 1", { exact: true })
    .fill("Renamed LK Fashion Mart E2E Tee");
  await expect(page.locator("[data-slot='toast']")).toHaveCount(0, {
    timeout: 15_000,
  });
  await page.getByRole("button", { name: "Save alt text for image 1" }).click();
  await expect(page.getByText("Alt text saved")).toBeVisible();
  await expect(
    page.getByLabel("Alt text for image 1", { exact: true }),
  ).toHaveValue("Renamed LK Fashion Mart E2E Tee");
  await expect(
    page.getByRole("button", { name: "Save alt text for image 1" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Delete image 1" }).click();
  await expect(
    page.getByText("Deletion incomplete", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Retry deletion of image 1" }).click();
  await expect(
    page.getByText("No media has been uploaded for this product."),
  ).toBeVisible();

  await page.goto("/admin/catalog");
  await openProductEdit(page, "LK Fashion Mart E2E Tee");
  await page.getByLabel("Published on the storefront").uncheck();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/admin\/catalog$/);
  await page.goto("/shop");
  await expect(
    page.getByRole("heading", { name: "No products are available yet" }),
  ).toBeVisible();
  const unpublishedResponse = await page.goto(
    "/shop/products/lkfashionmart-e2e-tee",
  );
  expect(unpublishedResponse?.status()).toBe(404);

  await page.goto("/admin/catalog/categories/create");
  await expect(
    page.getByRole("alert").filter({
      hasText: "Only administrators can manage product categories.",
    }),
  ).toBeVisible();
  await context.addCookies([
    {
      name: "lkfashionmart-e2e-role",
      value: "admin",
      url: baseURL!,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/admin/catalog/categories/create");
  await page.getByLabel("Name", { exact: true }).fill("Accessories");
  await page.getByLabel("Slug").fill("accessories");
  await page.getByRole("button", { name: "Create category" }).click();
  await expect(page).toHaveURL(/\/admin\/catalog\/categories$/);
  await expect(page.getByRole("row", { name: /Accessories/ })).toBeVisible();
  const accessoriesRow = page
    .getByRole("row")
    .filter({ hasText: "Accessories" });
  await accessoriesRow
    .getByRole("button", {
      name: /^Actions for product categories row \d+$/,
    })
    .click();
  await page.getByRole("menuitem", { name: "Edit category" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Accessories stale edit");
  await page.route("**/api/v1/catalog/categories/*", async (route) => {
    if (route.request().method() !== "PATCH") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 412,
      json: {
        statusCode: 412,
        message:
          "This category changed after you opened it. Reload the latest version before saving.",
      },
    });
  });
  await page.getByRole("button", { name: "Save category" }).click();
  await expect(page.locator('p[role="alert"]')).toContainText(
    "This category changed after you opened it.",
  );
  page.once("dialog", (dialog) => {
    expect(dialog.message()).toBe(
      "Reload the latest category? Unsaved changes will be lost.",
    );
    void dialog.accept();
  });
  await page.getByRole("button", { name: "Reload latest category" }).click();
  await expect(page.getByRole("row", { name: /Accessories/ })).toBeVisible();
  await expect(
    page.getByRole("row", { name: /Accessories stale edit/ }),
  ).toHaveCount(0);
  await context.addCookies([
    {
      name: "lkfashionmart-e2e-role",
      value: "staff",
      url: baseURL!,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);

  await context.clearCookies();
  await page.goto("/admin/catalog");
  await expect(page).toHaveURL(/\/account$/);

  await context.addCookies([
    {
      name: "lkfashionmart-e2e-role",
      value: "customer",
      url: baseURL!,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/admin/catalog");
  await expect(page).toHaveURL(/\/$/);
});

test("combo items are chosen one card at a time and the cart receives the chosen variants", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const cartLoaded = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      response.url().endsWith("/api/v1/cart"),
  );
  await page.goto("/shop/products/e2e-combo");
  await expect(
    page.getByRole("heading", { name: "E2E Color and Size Combo", level: 1 }),
  ).toBeVisible();
  expect((await cartLoaded).status()).toBe(200);
  await expect(page.getByText("Preparing your cart…")).toHaveCount(0);
  await expect(page.getByText("Loading your cart…")).toHaveCount(0);

  const firstItem = page.getByRole("region", { name: "Item 1 of 2" });
  const secondItem = page.getByRole("region", { name: "Item 2 of 2" });
  // Each color is its own product in the catalog, but every item shows one
  // style with that style's colors only, one of each product by default.
  await expect(firstItem.getByText("Full Zip Jacket - Navy")).toBeVisible();
  await expect(secondItem.getByText("Half Zip Jacket - Black")).toBeVisible();
  const firstItemColors = firstItem.getByRole("group", {
    name: "Color for item 1",
  });
  const secondItemColors = secondItem.getByRole("group", {
    name: "Color for item 2",
  });
  // Colors are photo swatches when every color has its own product photo.
  await expect(firstItemColors.locator("img")).toHaveCount(2);
  await expect(
    firstItemColors.getByRole("button", { name: "Navy" }),
  ).toHaveAttribute("aria-pressed", "true");
  const firstItemSizes = firstItem.getByRole("group", {
    name: "Size for item 1",
  });
  const secondItemSizes = secondItem.getByRole("group", {
    name: "Size for item 2",
  });
  // Each preselected color comes only in M, so the set starts complete.
  await expect(firstItemSizes.locator('[aria-pressed="true"]')).toHaveText("M");
  await expect(secondItemSizes.locator('[aria-pressed="true"]')).toHaveText(
    "M",
  );
  // Only the selling price shows: no crossed-out price or "Save" line.
  await expect(page.getByText(/^Save /)).toHaveCount(0);
  await expect(page.getByRole("deletion")).toHaveCount(0);

  // Each item's size can change on its own and moves to a color in that size.
  await secondItemSizes.getByRole("button", { name: "L", exact: true }).click();
  await expect(
    secondItemColors.getByRole("button", { name: "Olive" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    secondItemColors.getByRole("button", { name: "Black" }),
  ).toBeDisabled();
  await expect(firstItemSizes.locator('[aria-pressed="true"]')).toHaveText("M");
  await expect(page.getByText(/^Choose a (size|color) for /)).toHaveCount(0);

  // "Change" lets an item repeat a product: two full-zips in different sizes.
  await secondItem
    .getByRole("combobox", { name: "Change product for item 2" })
    .click();
  await page
    .getByRole("option", { name: "Full Zip Jacket", exact: true })
    .click();
  await expect(secondItem.getByText("Full Zip Jacket - Red")).toBeVisible();
  await expect(secondItemSizes.locator('[aria-pressed="true"]')).toHaveText(
    "L",
  );
  await expect(
    secondItemColors.getByRole("button", { name: "Red" }),
  ).toHaveAttribute("aria-pressed", "true");

  // The WhatsApp message lists each chosen item under the combo and price.
  const comboWhatsapp = new URL(
    (await page
      .getByRole("link", { name: "WhatsApp", exact: true })
      .getAttribute("href"))!,
  );
  expect(comboWhatsapp.searchParams.get("text")).toBe(
    [
      "Hi! I'd like to order:",
      "",
      "E2E Color and Size Combo (৳2,000)",
      "1. Full Zip Jacket - Navy, M",
      "2. Full Zip Jacket - Red, L",
      "",
      "http://localhost:3000/shop/products/e2e-combo",
    ].join("\n"),
  );

  const addRequest = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      request.url().endsWith("/api/v1/cart/combos"),
  );
  await page.getByRole("button", { name: "Add to cart" }).click();
  const request = await addRequest;
  expect(request.postDataJSON()).toMatchObject({
    productId: "00000000-0000-4000-8000-000000000303",
    comboRevision: 1,
    selections: [
      {
        componentId: "00000000-0000-4000-8000-000000000301",
        variantId: "00000000-0000-4000-8000-000000000311",
      },
      {
        componentId: "00000000-0000-4000-8000-000000000305",
        variantId: "00000000-0000-4000-8000-000000000312",
      },
    ],
  });
  await expect(page.getByText("Combo added to your cart.")).toBeVisible();
});

test("customer Order page explains cancellation", async ({ page }) => {
  const orderId = "b7e38a23-2ef7-49f0-a30f-8c25877e631e";
  await page.route(`**/api/v1/orders/${orderId}`, async (route) =>
    route.fulfill({
      status: 200,
      json: {
        id: orderId,
        reference: "ORD-026-00001",
        currency: "BDT",
        status: "cancelled",
        paymentMethod: "cod",
        collectionStatus: "uncollected",
        collectedAmountBdt: null,
        fulfillmentStatus: "cancelled",
        courierHandoff: null,
        lines: [
          {
            variantId: "0d8c92cf-d31c-4ca7-9c99-4aad8e103565",
            productName: "Test shirt",
            color: "Blue",
            sizeLabel: "M",
            quantity: 1,
            unitPriceBdt: 250,
            grossAmountBdt: 250,
          },
        ],
        merchandiseGrossBdt: 250,
        manualDiscountBdt: 0,
        delivery: {
          tariffVersion: "TEST_DELIVERY_V1",
          effectiveFrom: "2026-10-08",
          grossAmountBdt: 80,
        },
        totalBdt: 330,
        codAmountDueBdt: 330,
        channel: "website",
        utmSource: null,
        utmMedium: null,
        utmCampaign: null,
        cancellationReason: "staff_cancelled",
        holdReasonCode: null,
        confirmedAt: null,
        cancelledAt: "2026-10-08T12:00:00.000Z",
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
      },
    }),
  );

  await page.goto(`/orders/${orderId}`);
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "cancelled before courier pickup" }),
  ).toBeVisible();
  await expect(page.getByText("Nothing is payable")).toBeVisible();
});

function variantField(page: Page, index: number, label: string) {
  return page
    .getByRole("row", { name: `Variant ${index}` })
    .getByLabel(label, { exact: true });
}

test("combo create form explains missing combo items instead of a raw count error", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([
    {
      name: "lkfashionmart-e2e-role",
      value: "staff",
      url: baseURL!,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.route(
    "**/api/v1/catalog/combos/manage/candidates**",
    async (route) => {
      await route.fulfill({
        json: [
          {
            id: "6f1d7c39-2f0b-4b0e-9a57-1f9f1f0d7a11",
            name: "Half-Zip Sweatshirt (Pullover) - Navy",
            variants: [
              {
                id: "0b7f3c2e-5d1a-4f6b-8a9e-2c4d6e8f0a12",
                color: "Navy",
                sizeLabel: "M",
                price: { amountBdt: 990 },
              },
            ],
          },
        ],
      });
    },
  );
  await page.goto("/admin/catalog/create");
  await chooseSelectOption(page, "Product type", "Combo");
  await page
    .getByLabel("Name", { exact: true })
    .fill("Sweatshirt & Jacket Combo - Navy");
  await chooseSelectOption(page, "Audience", "Unisex");
  await page.getByLabel("Combo price (BDT)").fill("1680");
  await page.getByLabel("Regular price (BDT, optional)").fill("2300");
  await page.getByRole("button", { name: "Create combo draft" }).click();

  await expect(
    page.getByText("Choose at least two items for this fixed combo."),
  ).toBeVisible();
  await expect(
    page.getByText("Some fields need attention. Check the messages above."),
  ).toBeVisible();
  await expect(page.getByText(/Too small/)).toHaveCount(0);
  await expect(page.getByLabel("Items in combo")).not.toHaveAttribute(
    "aria-invalid",
    "true",
  );

  // One item is still not enough for a fixed combo, and the message stays.
  await page.getByLabel("Search products to add").fill("Half-Zip");
  await page
    .getByRole("button", {
      name: "Add Half-Zip Sweatshirt (Pullover) - Navy to combo",
    })
    .click();
  await page.getByRole("button", { name: "Create combo draft" }).click();
  await expect(
    page.getByText("Choose at least two items for this fixed combo."),
  ).toBeVisible();
  await expect(page.getByText(/Too small/)).toHaveCount(0);
  await expect(page).toHaveURL(/\/admin\/catalog\/create$/);
});

test("staff format a product description with the rich-text editor", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(process.env.CI ? 180_000 : 90_000);
  await context.addCookies([
    {
      name: "lkfashionmart-e2e-role",
      value: "staff",
      url: baseURL!,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/admin/catalog/create");
  await page
    .getByLabel("Name", { exact: true })
    .fill("LK Fashion Mart Editor Tee");
  await page.locator("#product-slug").fill("lkfashionmart-editor-tee");
  await chooseSelectOption(page, "Audience", "Unisex");
  await page.getByRole("button", { name: "Add variant" }).click();
  await variantField(page, 1, "SKU").fill("AA-EDITOR-BLK-M");
  await variantField(page, 1, "Color").fill("Black");
  await variantField(page, 1, "Size").fill("M");
  await variantField(page, 1, "Selling price (BDT)").fill("1999");

  const editor = page.getByRole("textbox", {
    name: "Description",
    exact: true,
  });
  const toolbar = page.getByRole("toolbar", { name: "Description formatting" });
  await editor.click();
  await page.keyboard.type("Soft everyday tee.");
  await page.keyboard.press("Enter");
  await toolbar.getByRole("button", { name: "Subheading" }).click();
  await expect(
    toolbar.getByRole("button", { name: "Subheading" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("Product details");
  await page.keyboard.press("Enter");
  await toolbar.getByRole("button", { name: "Bulleted list" }).click();
  await page.keyboard.type("Fabric: ");
  await page.keyboard.press("ControlOrMeta+b");
  await page.keyboard.type("Cotton");
  await page.keyboard.press("ControlOrMeta+b");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Fit: Regular");
  await expect(toolbar).toContainText("59 / 5000");

  const created = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/v1/catalog/products",
  );
  await page.getByRole("button", { name: "Create draft" }).click();
  const body = (await created).postDataJSON() as {
    description?: unknown;
    descriptionDocument: unknown;
  };
  expect(body.description).toBeUndefined();
  expect(body.descriptionDocument).toEqual({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Soft everyday tee." }],
      },
      {
        type: "heading",
        attrs: { level: 3 },
        content: [{ type: "text", text: "Product details" }],
      },
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "Fabric: " },
                  { type: "text", marks: [{ type: "bold" }], text: "Cotton" },
                ],
              },
            ],
          },
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Fit: Regular" }],
              },
            ],
          },
        ],
      },
    ],
  });
  await expect(page).toHaveURL(/\/admin\/catalog$/);

  await openProductEdit(page, "LK Fashion Mart Editor Tee");
  const reopened = page.getByRole("textbox", {
    name: "Description",
    exact: true,
  });
  await expect(reopened.locator("h3")).toHaveText("Product details");
  await expect(reopened.locator("li")).toHaveText([
    "Fabric: Cotton",
    "Fit: Regular",
  ]);
  await expect(reopened.locator("strong")).toHaveText("Cotton");
});
