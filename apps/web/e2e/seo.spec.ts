import { expect, test, type Page } from "@playwright/test";

function mockApiUrl(baseURL: string | undefined, path: string): string {
  const url = new URL(baseURL!);
  url.port = String(Number(url.port) + 1);
  url.pathname = path;
  url.search = "";
  return url.toString();
}

// SEO surfaces need a published catalog; seed it instead of depending on
// state left behind by earlier specs.
test.beforeEach(async ({ request, baseURL }) => {
  const response = await request.put(
    `${mockApiUrl(baseURL, "/__e2e/product-grid")}?kids=1&images=1`,
  );
  expect(response.ok()).toBe(true);
});

test.afterEach(async ({ request, baseURL }) => {
  await request.delete(mockApiUrl(baseURL, "/__e2e/product-grid"));
});

async function jsonLdBlocks(page: Page) {
  const blocks = await page
    .locator('script[type="application/ld+json"]')
    .allTextContents();
  return blocks.map((block) => JSON.parse(block));
}

test("homepage carries keyword metadata and Organization/LocalBusiness schema", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page).toHaveTitle(
    "LK Fashion Mart | Kids & Ladies Clothing in Bangladesh | Cash on Delivery",
  );
  const description = await page
    .locator('meta[name="description"]')
    .getAttribute("content");
  expect(description).toContain("kids clothing");
  expect(description).toContain("cash on delivery");

  // Large image previews for Google Images / Discover.
  const googlebot = await page
    .locator('meta[name="googlebot"]')
    .getAttribute("content");
  expect(googlebot).toMatch(/max-image-preview:\s*large/);

  const graph = (await jsonLdBlocks(page)).flatMap(
    (block) => block["@graph"] ?? [block],
  );
  const organization = graph.find((node) => node["@type"] === "Organization");
  expect(organization?.telephone).toBe("+8801894948009");
  expect(organization?.sameAs).toContain(
    "https://www.facebook.com/lkfashionmart.official",
  );

  const store = graph.find((node) => node["@type"] === "ClothingStore");
  expect(store?.telephone).toBe("+8801894948009");
  expect(store?.address?.streetAddress).toContain("Zamzam Tower");
  expect(store?.address?.addressLocality).toBe("Narayanganj");
  expect(store?.openingHoursSpecification?.[0]?.opens).toBe("10:00");
  expect(store?.openingHoursSpecification?.[0]?.closes).toBe("21:00");
  expect(store?.openingHoursSpecification?.[0]?.dayOfWeek).not.toContain(
    "Friday",
  );
});

test("shop and category pages carry Bangladesh cash-on-delivery metadata", async ({
  page,
}) => {
  await page.goto("/shop");
  await expect(page).toHaveTitle(
    "Shop All Clothing in Bangladesh | Kids Sets, Combos & More | LK Fashion Mart",
  );

  await page.goto("/shop/categories/t-shirts");
  await expect(page).toHaveTitle(
    /^T-shirts(?: ৳[\d,]+(?:–৳[\d,]+)?)? \| Buy Online in Bangladesh with Cash on Delivery \| LK Fashion Mart$/,
  );
  const description = await page
    .locator('meta[name="description"]')
    .getAttribute("content");
  expect(description).toContain("cash on delivery");

  const breadcrumb = (await jsonLdBlocks(page)).find(
    (block) => block["@type"] === "BreadcrumbList",
  );
  // Fixture hierarchy: T-shirts sits under Clothing, so the data-driven
  // breadcrumb includes the ancestor. Root categories omit it.
  expect(
    breadcrumb?.itemListElement?.map((item: { name: string }) => item.name),
  ).toEqual(["Home", "Shop", "Clothing", "T-shirts"]);
});

test("about and contact pages publish the public phone, address and hours", async ({
  page,
}) => {
  await page.goto("/about");
  await expect(
    page.getByRole("heading", { name: "About Us", level: 1 }),
  ).toBeVisible();
  await expect(page.getByText(/Your Style, Our Passion/)).toBeVisible();
  await expect(page.getByText(/Zamzam Tower/).first()).toBeVisible();
  await expect(
    page.getByRole("link", { name: "01894948009" }).first(),
  ).toHaveAttribute("href", "tel:+8801894948009");

  await page.goto("/contact");
  await expect(
    page.getByRole("heading", { name: "Contact Us", level: 1 }),
  ).toBeVisible();
  await expect(page.getByText(/Rupayan Town 2nd Gate/).first()).toBeVisible();
  await expect(
    page.getByText(/Saturday.*Thursday.*10:00.*21:00/).first(),
  ).toBeVisible();
  await expect(page.getByText(/Friday: Closed/).first()).toBeVisible();
  await expect(
    page.getByRole("link", { name: "01894948009" }).first(),
  ).toHaveAttribute("href", "tel:+8801894948009");

  const breadcrumb = (await jsonLdBlocks(page)).find(
    (block) => block["@type"] === "BreadcrumbList",
  );
  expect(
    breadcrumb?.itemListElement?.map((item: { name: string }) => item.name),
  ).toEqual(["Home", "Contact Us"]);

  const footer = page.getByRole("contentinfo");
  await expect(
    footer.getByRole("link", { name: "About Us", exact: true }),
  ).toHaveAttribute("href", "/about");
  await expect(
    footer.getByRole("link", { name: "Contact Us", exact: true }),
  ).toHaveAttribute("href", "/contact");
});

test("sitemap lists the shop, about, contact and delivery pages", async ({
  page,
}) => {
  const response = await page.request.get("/sitemap.xml");
  expect(response.status()).toBe(200);
  const body = await response.text();
  expect(body).toContain("/shop</loc>");
  expect(body).toContain("/about</loc>");
  expect(body).toContain("/contact</loc>");
  expect(body).toContain("/delivery</loc>");
  // Category entries carry no lastmod (no accurate date exists);
  // product entries keep theirs.
  const categoryBlock = body.match(
    /<url>\s*<loc>[^<]*\/shop\/categories\/[^<]*<\/loc>[\s\S]*?<\/url>/,
  )?.[0];
  expect(categoryBlock).toBeTruthy();
  expect(categoryBlock).not.toContain("<lastmod>");
  const productBlock = body.match(
    /<url>\s*<loc>[^<]*\/shop\/products\/[^<]*<\/loc>[\s\S]*?<\/url>/,
  )?.[0];
  expect(productBlock).toContain("<lastmod>");
  // Product entries carry image sitemap entries for Google Images.
  expect(body).toContain("<image:image>");
  expect(body).toContain("<image:loc>");
});

test("category pages publish visible copy, FAQ schema and internal links", async ({
  page,
}) => {
  await page.goto("/shop/categories/t-shirts");

  await expect(
    page.getByRole("heading", { name: "T-shirts at LK Fashion Mart" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Do you offer cash on delivery?" }),
  ).toBeVisible();
  await expect(page.getByText(/within 3 days of receiving/)).toBeVisible();

  const faq = (await jsonLdBlocks(page)).find(
    (block) => block["@type"] === "FAQPage",
  );
  expect(faq?.mainEntity?.length).toBeGreaterThanOrEqual(3);
  const answers = faq.mainEntity.map(
    (entry: { acceptedAnswer: { text: string } }) => entry.acceptedAnswer.text,
  );
  expect(answers.join(" ")).toContain("cash on delivery");
  expect(answers.join(" ")).toContain("3 days");
  // Category FAQ prices come from the in-stock catalog, not hardcoded copy.
  expect(answers.join(" ")).toContain("৳500");

  const guide = page.getByRole("navigation", {
    name: "More from LK Fashion Mart",
  });
  await expect(
    guide.getByRole("link", { name: "All products" }),
  ).toHaveAttribute("href", "/shop");
  await expect(
    guide.getByRole("link", { name: "Refund policy" }),
  ).toHaveAttribute("href", "/refund-policy");
  await expect(guide.getByRole("link", { name: "Contact us" })).toHaveAttribute(
    "href",
    "/contact",
  );
});

test("product schema carries brand, seller, return window and BD shipping", async ({
  page,
}) => {
  await page.goto("/shop/products/grid-tee-1");

  const blocks = await jsonLdBlocks(page);
  const product = blocks.find((block) =>
    ["Product", "ProductGroup"].includes(block["@type"]),
  );
  expect(product?.brand).toEqual({
    "@type": "Brand",
    name: "LK Fashion Mart",
  });

  // Gallery images carry their alt text as ImageObject captions, and the
  // lead image is the Open Graph image.
  expect(product?.image?.length).toBeGreaterThan(0);
  for (const image of product.image) {
    expect(image["@type"]).toBe("ImageObject");
    expect(image.contentUrl).toContain("/catalog/media/");
    expect(image.caption?.length).toBeGreaterThan(0);
  }
  const ogImage = await page
    .locator('meta[property="og:image"]')
    .first()
    .getAttribute("content");
  expect(ogImage).toContain("/catalog/media/");

  const offers = [
    product?.offers,
    ...(product?.hasVariant ?? []).map(
      (variant: { offers?: unknown }) => variant.offers,
    ),
  ].filter(Boolean);
  expect(offers.length).toBeGreaterThan(0);
  for (const offer of offers) {
    expect(offer.seller?.name).toBe("LK Fashion Mart");
    expect(offer.acceptedPaymentMethod).toBe("Cash on delivery");
    expect(offer.hasMerchantReturnPolicy?.merchantReturnDays).toBe(3);
    expect(offer.hasMerchantReturnPolicy?.applicableCountry).toBe("BD");
    expect(offer.hasMerchantReturnPolicy?.url).toContain("/refund-policy");
    expect(offer.hasMerchantReturnPolicy?.merchantReturnLink).toContain(
      "/refund-policy",
    );
    expect(offer.hasMerchantReturnPolicy?.returnFees).toBe(
      "https://schema.org/ReturnFeesCustomerResponsibility",
    );
    expect(offer.hasMerchantReturnPolicy?.itemDefectReturnFees).toBe(
      "https://schema.org/FreeReturn",
    );
    expect(offer.hasMerchantReturnPolicy?.returnMethod).toBe(
      "https://schema.org/ReturnByMail",
    );
    expect(offer.itemCondition).toBe("https://schema.org/NewCondition");
    // One conservative countrywide shipping entry from the admin tariff
    // fixture: highest zone fee with that zone's transit window. Exact
    // per-zone fees remain visible on the PDP and /delivery page.
    expect(offer.shippingDetails).toHaveLength(1);
    expect(offer.shippingDetails[0].shippingRate).toEqual({
      "@type": "MonetaryAmount",
      value: 120,
      currency: "BDT",
    });
    expect(offer.shippingDetails[0].shippingDestination).toEqual({
      "@type": "DefinedRegion",
      addressCountry: "BD",
    });
    expect(offer.shippingDetails[0].deliveryTime.transitTime).toMatchObject({
      minValue: 2,
      maxValue: 3,
      unitCode: "DAY",
    });
    // No fake reviews.

    expect(product?.review).toBeUndefined();
    expect(product?.aggregateRating).toBeUndefined();
  }
});

test("delivery page publishes admin tariff rates and estimates", async ({
  page,
}) => {
  await page.goto("/delivery");
  await expect(
    page.getByRole("heading", { name: "Delivery", level: 1 }),
  ).toBeVisible();
  await expect(page.getByText(/Inside Dhaka: ৳80/)).toBeVisible();
  await expect(page.getByText(/estimated 1–2 days/)).toBeVisible();
  await expect(page.getByText(/Outside Dhaka: ৳120/)).toBeVisible();
  await expect(page.getByText(/estimated 2–3 days/)).toBeVisible();
  await expect(page.getByText(/cash on delivery/i).first()).toBeVisible();

  const breadcrumb = (await jsonLdBlocks(page)).find(
    (block) => block["@type"] === "BreadcrumbList",
  );
  expect(
    breadcrumb?.itemListElement?.map((item: { name: string }) => item.name),
  ).toEqual(["Home", "Delivery"]);
});

test("robots.txt disallows transactional routes and lists the sitemap", async ({
  page,
}) => {
  const response = await page.request.get("/robots.txt");
  expect(response.status()).toBe(200);
  const body = await response.text();
  for (const path of ["/admin", "/account", "/cart", "/checkout"]) {
    expect(body).toContain(`Disallow: ${path}\n`);
  }
  // Order URLs stay crawlable so their noindex can be seen and the
  // indexed URL dropped; disallowing them would freeze it in the index.
  expect(body).not.toContain("Disallow: /orders");
  expect(body).toContain("Sitemap:");
});

test("/kids redirects to the kids category and 404s are noindex only", async ({
  page,
}) => {
  const response = await page.goto("/kids");
  expect(page.url()).toContain("/shop/categories/kids");
  expect(response?.status()).toBe(200);

  const missing = await page.goto("/no-such-page-xyz");
  expect(missing?.status()).toBe(404);
  const contents = await page
    .locator('meta[name="robots"]')
    .evaluateAll((metas) =>
      metas.map((meta) => meta.getAttribute("content") ?? ""),
    );
  expect(contents.join(" ")).toContain("noindex");
  expect(contents.join(" ")).not.toContain("index, follow");
});

test("duplicate category URLs permanently redirect to the canonical category", async ({
  page,
}) => {
  // Migration 0100 deactivated the duplicate "Pants" synonym layer above
  // Trousers; its old URL and the Full-Zip alias must keep working.
  for (const [source, destination] of [
    ["/shop/categories/pants", "/shop/categories/trousers"],
    ["/shop/categories/full-zip-jacket", "/shop/categories/full-zipper-jacket"],
  ] as const) {
    const response = await page.request.get(source, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers()["location"]).toContain(destination);
  }
});

test("breadcrumbs hide on mobile but keep BreadcrumbList schema", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

  for (const path of ["/shop/products/media-e2e-fixture", "/about"]) {
    await page.goto(path);
    await expect(page.locator('nav[aria-label="Breadcrumb"]')).toBeHidden();
    const breadcrumb = (await jsonLdBlocks(page)).find(
      (block) => block["@type"] === "BreadcrumbList",
    );
    expect(breadcrumb?.itemListElement?.length).toBeGreaterThan(1);
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/about");
  await expect(page.locator('nav[aria-label="Breadcrumb"]')).toBeVisible();
});

test("canonical matrix keeps facets and invalid pages out of the index", async ({
  page,
}) => {
  const canonical = () =>
    page.locator('link[rel="canonical"]').getAttribute("href");
  const robots = () =>
    page.locator('meta[name="robots"]').getAttribute("content");

  await page.goto("/shop?sort=updated-descending");
  expect(await canonical()).toContain("/shop");
  expect(await canonical()).not.toContain("sort=");

  await page.goto("/shop?offset=1");
  expect(await robots()).toContain("noindex");

  await page.goto("/shop/categories/t-shirts?type=single");
  expect(await canonical()).toMatch(/\/shop\/categories\/t-shirts$/);
  expect(await canonical()).not.toContain("type=");

  // Offset beyond the end is an empty soft-404 surface: noindex and no
  // self-canonical on shop, new arrivals, or a category.
  for (const path of [
    "/shop?offset=240",
    "/shop/new?offset=240",
    "/shop/categories/t-shirts?offset=240",
  ]) {
    await page.goto(path);
    expect(await robots()).toContain("noindex");
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  }

  // An empty category stays reachable with a truthful empty state, but
  // leaves the index and sitemap until it has a buyable product.
  await page.goto("/shop/categories/sweatwear");
  expect(await robots()).toContain("noindex");
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "No products in this category yet" }),
  ).toBeVisible();
  const sitemap = await page.request.get("/sitemap.xml");
  expect(await sitemap.text()).not.toContain("/shop/categories/sweatwear");
});

test("legal pages self-canonicalize and utility routes send noindex", async ({
  page,
}) => {
  await page.goto("/privacy-policy");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    /\/privacy-policy$/,
  );
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
    "content",
    /\/privacy-policy$/,
  );

  const response = await page.request.get("/track-order");
  expect(response.headers()["x-robots-tag"]).toContain("noindex");
});

test("product pages render with one supported Open Graph type", async ({
  page,
}) => {
  await page.goto("/shop/products/grid-tee-1");
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  await expect(page).toHaveTitle(/Grid Tee/);
  await expect(page.locator('meta[name="description"]')).toHaveCount(1);
  // product:* via metadata `other` renders as name=, not property=, so
  // it is ineffective for crawlers and must not be emitted.
  await expect(page.locator('meta[name="product:price:amount"]')).toHaveCount(
    0,
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveCount(1);
  // Next throws on unsupported og:type "product"; exactly one valid
  // property tag must survive with the rest of the metadata.
  const productOgType = page.locator('meta[property="og:type"]');
  await expect(productOgType).toHaveCount(1);
  await expect(productOgType).toHaveAttribute("content", "website");
  await expect(page.locator('meta[name="og:type"]')).toHaveCount(0);
});

test("combo PDP metadata and selector only offer complete-set sizes", async ({
  page,
  request,
  baseURL,
}) => {
  const fixture = await request.put(
    `${mockApiUrl(baseURL, "/__e2e/product-grid")}?combos=1`,
  );
  expect(fixture.ok()).toBe(true);
  // Fixed combo: M has a complete set, XXL is sold out on every component.
  await page.goto("/shop/products/classic-polo-combo-1?size=XXL");
  const description = await page
    .locator('meta[name="description"]')
    .getAttribute("content");
  expect(description).toContain("Sizes: M.");
  expect(description).not.toContain("XXL");
  const xxl = page.getByRole("button", { name: "Choose size XXL" });
  await expect(xxl).toBeDisabled();
  await expect(xxl).toHaveAttribute("aria-pressed", "false");
  await expect(
    page.getByRole("button", { name: "Choose size M" }),
  ).toHaveAttribute("aria-pressed", "false");
});

test("filtered category listings drop the guide and FAQ schema", async ({
  page,
}) => {
  await page.goto("/shop/categories/t-shirts?audience=unisex");
  await expect(
    page.locator('meta[name="robots"]').getAttribute("content"),
  ).resolves.toContain("noindex");
  await expect(
    page.getByRole("heading", { name: "T-shirts at LK Fashion Mart" }),
  ).toHaveCount(0);
  const filteredBlocks = await jsonLdBlocks(page);
  expect(
    filteredBlocks.find((block) => block["@type"] === "FAQPage"),
  ).toBeUndefined();

  // Pagination/sort alone are not filters: the guide stays.
  await page.goto("/shop/categories/t-shirts?sort=newest&offset=0");
  await expect(
    page.getByRole("heading", { name: "T-shirts at LK Fashion Mart" }),
  ).toBeVisible();
  const unfilteredBlocks = await jsonLdBlocks(page);
  expect(
    unfilteredBlocks.find((block) => block["@type"] === "FAQPage"),
  ).toBeDefined();
});
