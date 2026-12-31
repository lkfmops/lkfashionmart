import { expect, test } from "@playwright/test";

test("localhost E2E keeps the live GTM container disabled", async ({
  page,
}) => {
  const homeResponse = await page.goto("/");
  expect(homeResponse?.status()).toBe(200);
  expect(await page.title()).toBe(
    "LK Fashion Mart | Clothing Online in Bangladesh with Cash on Delivery",
  );

  const headers = homeResponse!.headers();
  const contentSecurityPolicy = headers["content-security-policy"] ?? "";
  expect(contentSecurityPolicy).toMatch(/nonce-/);
  expect(contentSecurityPolicy).toContain("upgrade-insecure-requests");
  expect(contentSecurityPolicy).toContain("script-src-elem");
  expect(contentSecurityPolicy).toContain("connect-src");
  expect(contentSecurityPolicy).toContain("frame-src");
  expect(contentSecurityPolicy).not.toContain("googletagmanager.com");
  expect(contentSecurityPolicy).not.toContain("google-analytics.com");
  expect(contentSecurityPolicy).not.toContain("in.stape.io");
  expect(contentSecurityPolicy).not.toContain("clarity.ms");
  expect(contentSecurityPolicy).not.toContain("style-src-attr");
  expect(contentSecurityPolicy).not.toMatch(
    /script-src(?:-elem)?[^;]*'unsafe-(?:eval|inline)'/,
  );
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  const nonce = contentSecurityPolicy.match(/'nonce-([^']+)'/)?.[1];
  expect(nonce).toBeTruthy();
  const homeHtml = await homeResponse!.text();
  expect(homeHtml).toContain(`nonce="${nonce}"`);
  expect(homeHtml).not.toContain("googletagmanager.com/gtm.js");
  expect(homeHtml).not.toContain("gtm.js?id=");
  const themeStyle = await page.locator("style").evaluateAll((elements) => {
    const element = elements.find((style) =>
      style.textContent?.includes("--background:"),
    );
    return element
      ? {
          nonce: (element as HTMLStyleElement).nonce,
          text: element.textContent,
        }
      : null;
  });
  expect(themeStyle).not.toBeNull();
  expect(themeStyle?.nonce).toBe(nonce);
  expect(themeStyle?.text).toContain(
    ".storefront-theme{--background:#ffffff;--brand:#9472b4;--brand-strong:color-mix(in srgb,#9472b4 90%,#000000);--primary:var(--brand-strong);--sidebar-primary:var(--brand-strong)}",
  );
  expect(await page.locator(".storefront-theme").getAttribute("style")).toBe(
    null,
  );
  const repeatedResponse = await page.request.get("/");
  const repeatedPolicy =
    repeatedResponse.headers()["content-security-policy"] ?? "";
  const repeatedNonce = repeatedPolicy.match(/'nonce-([^']+)'/)?.[1];
  expect(repeatedNonce).toBeTruthy();
  expect(repeatedNonce).not.toBe(nonce);
  expect(await repeatedResponse.text()).toContain(`nonce="${repeatedNonce}"`);

  const adminResponse = await page.request.get("/admin", { maxRedirects: 0 });
  const adminPolicy = adminResponse.headers()["content-security-policy"] ?? "";
  expect(adminPolicy).toContain("frame-src 'self'");
  expect(adminPolicy).not.toContain("googletagmanager.com");
  expect(adminPolicy).not.toContain("google-analytics.com");
  expect(adminPolicy).not.toContain("clarity.ms");
  expect(adminPolicy).not.toContain("style-src-attr");

  const crawlerResponse = await page.request.get("/", {
    headers: { "User-Agent": "facebookexternalhit/1.1" },
  });
  expect(crawlerResponse.status()).toBe(200);
  const crawlerHead =
    (await crawlerResponse.text()).match(/<head>([\s\S]*?)<\/head>/)?.[1] ?? "";
  expect(crawlerHead).toBeTruthy();
  expect(crawlerHead).toContain(
    "<title>LK Fashion Mart | Clothing Online in Bangladesh with Cash on Delivery</title>",
  );
  expect(crawlerHead).toContain(
    '<meta name="description" content="Shop clothing online in Bangladesh at LK Fashion Mart:',
  );
  expect(crawlerHead).toContain('href="https://lkfashionmart.invalid"');
  expect(crawlerHead).toContain(
    '<meta name="twitter:card" content="summary_large_image"',
  );
  expect(crawlerHead).toContain(
    '<meta name="twitter:image:alt" content="LK Fashion Mart logo"',
  );
  expect(crawlerHead).toContain('rel="icon"');
  expect(crawlerHead).toMatch(/href="\/icon\/64(?:\?[^"]*)?"/);
  expect(crawlerHead).toContain('rel="manifest" href="/manifest.webmanifest"');
  expect(crawlerHead).toContain('rel="apple-touch-icon"');

  const manifestResponse = await page.request.get("/manifest.webmanifest");
  expect(manifestResponse.status()).toBe(200);
  expect(manifestResponse.headers()["content-type"]).toContain("json");
  const manifest = await manifestResponse.json();
  expect(manifest).toMatchObject({
    id: "/",
    name: "LK Fashion Mart",
    short_name: "LK Fashion",
    description: "Browse products from LK Fashion Mart.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#9472b4",
  });
  expect(manifest.icons).toEqual([
    expect.objectContaining({ src: "/icon/192", sizes: "192x192" }),
    expect.objectContaining({ src: "/icon/512", sizes: "512x512" }),
  ]);
  for (const icon of [...manifest.icons, { src: "/icon/64", sizes: "64x64" }]) {
    const response = await page.request.get(icon.src);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("image/png");
    const image = await response.body();
    const expectedDimension = Number(icon.sizes.split("x")[0]);
    expect(image.subarray(0, 8)).toEqual(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    );
    expect(image.readUInt32BE(16)).toBe(expectedDimension);
    expect(image.readUInt32BE(20)).toBe(expectedDimension);
  }

  const appleIconResponse = await page.request.get("/apple-icon");
  expect(appleIconResponse.status()).toBe(200);
  expect(appleIconResponse.headers()["content-type"]).toContain("image/png");
  const appleIcon = await appleIconResponse.body();
  expect(appleIcon.subarray(0, 8)).toEqual(
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  );
  expect(appleIcon.readUInt32BE(16)).toBe(180);
  expect(appleIcon.readUInt32BE(20)).toBe(180);

  const fallbackImageUrl = crawlerHead
    .match(/<meta property="og:image" content="([^"]+)"/)?.[1]
    ?.replaceAll("&amp;", "&");
  expect(fallbackImageUrl).toBeTruthy();
  const parsedFallbackImageUrl = new URL(fallbackImageUrl!);
  expect(parsedFallbackImageUrl.origin).toBe("https://lkfashionmart.invalid");
  expect(parsedFallbackImageUrl.pathname).toBe("/lkfashionmart-social.png");
  const fallbackImageResponse = await page.request.get(
    "/lkfashionmart-social.png",
  );
  expect(fallbackImageResponse.status()).toBe(200);
  expect(fallbackImageResponse.headers()["content-type"]).toContain(
    "image/png",
  );

  await expect(
    page.locator('header img[alt="LK Fashion Mart logo"]'),
  ).toHaveAttribute("src", "/lkfashionmart-logo.svg");
  const bundledLogoResponse = await page.request.get("/lkfashionmart-logo.svg");
  expect(bundledLogoResponse.status()).toBe(200);
  const bundledIconResponse = await page.request.get("/lkfashionmart-icon.svg");
  expect(bundledIconResponse.status()).toBe(200);
  expect(bundledIconResponse.headers()["content-type"]).toContain(
    "image/svg+xml",
  );
  expect(bundledLogoResponse.headers()["content-type"]).toContain(
    "image/svg+xml",
  );

  const robotsResponse = await page.request.get("/robots.txt");
  expect(robotsResponse.status()).toBe(200);
  expect(await robotsResponse.text()).toContain(
    "Sitemap: https://lkfashionmart.invalid/sitemap.xml",
  );
  const sitemapResponse = await page.request.get("/sitemap.xml");
  expect(sitemapResponse.status()).toBe(200);
  expect(await sitemapResponse.text()).toContain(
    "<loc>https://lkfashionmart.invalid/</loc>",
  );

  const healthResponse = await page.request.get("/api/health/ready");
  expect(healthResponse.status()).toBe(200);
  expect(await healthResponse.json()).toEqual({
    status: "ok",
    database: "ok",
    redis: "ok",
  });

  await page.goto("/account");
  await expect(
    page.getByRole("heading", { name: "Your account", level: 1 }),
  ).toBeVisible();
  await expect(page).toHaveTitle("LK Fashion Mart | Your account");

  const invalidProductResponse = await page.goto("/shop/products/INVALID-SLUG");
  expect(invalidProductResponse?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Page not found", level: 1 }),
  ).toBeVisible();

  const unknownCategoryResponse = await page.goto(
    "/shop/categories/nonexistent-category",
  );
  expect(unknownCategoryResponse?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Page not found", level: 1 }),
  ).toBeVisible();

  const unknownRouteResponse = await page.goto("/unknown-route");
  expect(unknownRouteResponse?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Page not found", level: 1 }),
  ).toBeVisible();
});

test("admin checkbox fallback stays visually hidden under production CSP", async ({
  page,
  baseURL,
}) => {
  await page.context().addCookies([
    {
      name: "lkfashionmart-e2e-role",
      value: "admin",
      url: baseURL!,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);

  const response = await page.goto("/admin/storefront/banners/create");
  expect(response?.status()).toBe(200);
  const contentSecurityPolicy =
    response?.headers()["content-security-policy"] ?? "";
  expect(contentSecurityPolicy).not.toContain("style-src-attr");

  const checkbox = page.getByRole("checkbox", {
    name: "Publish this banner",
  });
  await expect(checkbox).toBeVisible();
  const nativeInput = page.locator(
    '[data-slot="checkbox"] + input[aria-hidden="true"][type="checkbox"]',
  );
  await expect(nativeInput).toHaveCount(1);
  const renderedInputs = await nativeInput.evaluateAll((inputs) =>
    inputs.map((input) => {
      const bounds = input.getBoundingClientRect();
      return {
        position: getComputedStyle(input).position,
        width: bounds.width,
        height: bounds.height,
      };
    }),
  );
  expect(
    renderedInputs.every(
      ({ position, width, height }) =>
        position === "absolute" && width <= 1 && height <= 1,
    ),
  ).toBe(true);
});

test("production admin orders table renders shared row-selection controls", async ({
  page,
  baseURL,
}) => {
  await page.context().addCookies([
    {
      name: "lkfashionmart-e2e-role",
      value: "admin",
      url: baseURL!,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);

  const response = await page.goto("/admin/orders");
  expect(response?.status()).toBe(200);
  expect(response?.headers()["content-security-policy"] ?? "").not.toContain(
    "style-src-attr",
  );

  const table = page.getByRole("table", { name: "Orders" });
  await expect(table).toBeVisible();
  await expect(
    table.getByRole("checkbox", {
      name: "Select all orders on this page",
    }),
  ).toBeVisible();
  const checkboxRoots = table.locator('[data-slot="checkbox"]');
  const nativeInputs = table.locator(
    '[data-slot="checkbox"] + input[aria-hidden="true"][type="checkbox"]',
  );
  const accessibleCheckboxCount = await table.getByRole("checkbox").count();
  expect(accessibleCheckboxCount).toBe(await checkboxRoots.count());
  await expect(nativeInputs).toHaveCount(accessibleCheckboxCount);
  expect(
    await nativeInputs.evaluateAll((inputs) =>
      inputs.every((input) => {
        const bounds = input.getBoundingClientRect();
        return (
          getComputedStyle(input).position === "absolute" &&
          bounds.width <= 1 &&
          bounds.height <= 1
        );
      }),
    ),
  ).toBe(true);
  await expect(
    table.getByRole("columnheader", { name: "Actions" }),
  ).toBeVisible();
  await table
    .getByRole("button", {
      name: "Actions for orders row 1",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("menuitem", { name: "View order" }),
  ).toBeVisible();
  await expect(
    page.getByRole("menu").getByText("Actions", { exact: true }),
  ).toBeVisible();
});

test("production storefront renders processed media through the same-origin API rewrite", async ({
  page,
}) => {
  const imageResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname.startsWith("/api/v1/catalog/media/");
  });
  const productResponse = await page.goto("/shop/products/media-e2e-fixture");
  expect(productResponse?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Media E2E fixture", level: 1 }),
  ).toBeVisible();

  const image = page.getByRole("img", {
    name: "A one-pixel product image used to verify media delivery.",
  });
  await expect(image).toBeVisible();
  await expect
    .poll(() =>
      image.evaluate((element) => (element as HTMLImageElement).naturalWidth),
    )
    .toBe(1);
  await expect(
    page.locator('[data-slot="carousel-content"] > div'),
  ).toHaveAttribute("style", /transform:/);
  await expect(
    page.getByRole("button", { name: "Show image 2: Secondary media fixture" }),
  ).toHaveCSS("aspect-ratio", "1 / 1");

  const productCrawlerResponse = await page.request.get(
    "/shop/products/media-e2e-fixture",
    { headers: { "User-Agent": "facebookexternalhit/1.1" } },
  );
  expect(productCrawlerResponse.status()).toBe(200);
  const productHead = (await productCrawlerResponse.text()).match(
    /<head>([\s\S]*?)<\/head>/,
  )?.[1];
  expect(productHead).toBeTruthy();
  expect(productHead).toContain(
    '<meta property="og:title" content="Media E2E fixture"',
  );
  expect(productHead).toContain(
    'href="https://lkfashionmart.invalid/shop/products/media-e2e-fixture"',
  );
  expect(productHead).toContain(
    'property="og:image" content="https://lkfashionmart.invalid/api/v1/catalog/media/',
  );
  expect(productHead).toContain(
    '<meta name="twitter:image:alt" content="A one-pixel product image used to verify media delivery."',
  );

  const response = await imageResponse;
  expect(new URL(response.url()).origin).toBe(new URL(page.url()).origin);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("image/webp");
  expect(response.headers()["cache-control"]).toBe("private, no-store");
});

test("storefront pages load without Content Security Policy violations", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const violations: Array<Record<string, string>> = [];
    (
      window as unknown as { __cspViolations: typeof violations }
    ).__cspViolations = violations;
    document.addEventListener("securitypolicyviolation", (event) => {
      const element = event.target as Element | null;
      violations.push({
        directive: event.effectiveDirective,
        blocked: event.blockedURI,
        source: event.sourceFile,
        line: String(event.lineNumber),
        sample: event.sample,
        kind:
          element instanceof HTMLImageElement &&
          element.matches("img[data-nimg]")
            ? "next-image"
            : element instanceof HTMLInputElement &&
                element.matches('input[aria-hidden="true"]')
              ? "hidden-input"
              : "other",
        element:
          element && "outerHTML" in element
            ? element.outerHTML.slice(0, 160)
            : String(element),
      });
    });
  });
  const paths = [
    "/",
    "/shop",
    "/shop/products/media-e2e-fixture",
    "/shop/products/e2e-combo",
    "/cart",
    "/checkout",
    "/account",
    "/track-order",
    "/privacy-policy",
  ];
  // Browsers still report inline style attributes that the policy blocks.
  // Two framework-owned ones are expected, and globals.css restores their
  // effect: next/image (`color:transparent`, and the `fill` positioning) and
  // Base UI's visually hidden form inputs. Anything else is a regression.
  type Violation = { directive: string; kind: string };
  const isExpected = (violation: Violation) =>
    violation.directive === "style-src-attr" && violation.kind !== "other";
  const found: Record<string, unknown[]> = {};
  for (const path of paths) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const violations = await page.evaluate(
      () =>
        (window as unknown as { __cspViolations: Violation[] }).__cspViolations,
    );
    const unexpected = violations.filter((violation) => !isExpected(violation));
    if (unexpected.length) found[path] = unexpected;

    const layout = await page.evaluate(() => ({
      fill: [...document.querySelectorAll('img[data-nimg="fill"]')]
        .filter((image) => (image as HTMLElement).offsetParent)
        .map((image) => {
          // A fill image covers the padding box of its containing block.
          const block = (image as HTMLElement).offsetParent!;
          const box = image.getBoundingClientRect();
          return {
            position: getComputedStyle(image).position,
            fits:
              Math.abs(box.width - block.clientWidth) < 1 &&
              Math.abs(box.height - block.clientHeight) < 1,
          };
        }),
      hiddenInputs: [...document.querySelectorAll('input[aria-hidden="true"]')]
        .map((input) => input.getBoundingClientRect())
        .filter((box) => box.width > 1 || box.height > 1).length,
    }));
    for (const image of layout.fill) {
      expect(image, `fill image on ${path}`).toEqual({
        position: "absolute",
        fits: true,
      });
    }
    expect(layout.hiddenInputs, `visible hidden inputs on ${path}`).toBe(0);
  }
  expect(found).toEqual({});
});

test("product descriptions render as formatted text without raw markers", async ({
  page,
}) => {
  // The combo fixture's description was saved as text with Markdown-style
  // bold and bullets, as many live descriptions were before the editor.
  await page.goto("/shop/products/e2e-combo");
  const details = page.getByRole("region", { name: "Product details" });
  await expect(details.getByRole("listitem")).toHaveText([
    "Fabric: Cotton",
    "Sizes: M, L",
  ]);
  await expect(details.locator("strong")).toHaveText([
    "Product Details",
    "Cotton",
  ]);
  await expect(details).not.toContainText("**");
  // HTML in a description is shown as text, never parsed.
  await expect(details).toContainText("<b>Shown as text</b>");
  await expect(details.locator("b")).toHaveCount(0);

  const structuredData = JSON.parse(
    (await page
      .locator('script[type="application/ld+json"]')
      .first()
      .textContent()) ?? "{}",
  ) as { description?: string };
  expect(structuredData.description).toBe(
    "A combo fixture for storefront option preservation.\nProduct Details\nFabric: Cotton\nSizes: M, L\n<b>Shown as text</b>",
  );
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    /^A combo fixture for storefront option preservation\.\s+Product Details/,
  );
});

test("unpublishing in admin immediately drops the cached public PDP", async ({
  page,
  baseURL,
}) => {
  const seedResponse = await page.request.post(
    new URL(
      "/__e2e/cache-product",
      process.env.API_INTERNAL_URL ?? "http://127.0.0.1:3001",
    ).href,
  );
  expect(seedResponse.ok()).toBe(true);
  // Warm the production 60s public data cache for the PDP and listing
  // before the unpublish; without tag invalidation the direct PDP kept
  // rendering the Draft product.
  const publishedResponse = await page.goto("/shop/products/cache-e2e-tee");
  expect(publishedResponse?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Cache E2E Tee", level: 1 }),
  ).toBeVisible();
  await page.goto("/shop?search=Cache%20E2E%20Tee");
  await expect(
    page.locator('a[href="/shop/products/cache-e2e-tee"]').first(),
  ).toBeVisible();

  await page.context().addCookies([
    {
      name: "lkfashionmart-e2e-role",
      value: "staff",
      url: baseURL!,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/admin/catalog/00000000-0000-4000-8000-0000000003b1/edit");
  await page.waitForLoadState("networkidle");
  const publishedToggle = page.getByLabel("Published on the storefront");
  await expect(publishedToggle).toBeChecked();
  await publishedToggle.uncheck();
  await expect(publishedToggle).not.toBeChecked();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/admin\/catalog$/);

  const unpublishedResponse = await page.goto("/shop/products/cache-e2e-tee");
  expect(unpublishedResponse?.status()).toBe(404);
  await page.goto("/shop?search=Cache%20E2E%20Tee");
  await expect(
    page.locator('a[href="/shop/products/cache-e2e-tee"]'),
  ).toHaveCount(0);
  const sitemapAfter = await page.request.get("/sitemap.xml");
  expect(await sitemapAfter.text()).not.toContain(
    "/shop/products/cache-e2e-tee",
  );
  // A published sibling combo is unaffected.
  const comboResponse = await page.goto("/shop/products/e2e-combo");
  expect(comboResponse?.status()).toBe(200);
});
