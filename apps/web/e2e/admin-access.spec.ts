import { expect, test } from "@playwright/test";

// Every admin page, with sample ids for dynamic segments. The layout must
// decide on the server before any admin UI (sidebar, headings) is rendered.
const adminRoutes = [
  "/admin",
  "/admin/catalog",
  "/admin/catalog/create",
  "/admin/catalog/e2e-product/edit",
  "/admin/catalog/categories",
  "/admin/catalog/categories/create",
  "/admin/catalog/categories/e2e-category/edit",
  "/admin/catalog/size-guides",
  "/admin/catalog/size-guides/create",
  "/admin/catalog/size-guides/e2e-guide/edit",
  "/admin/customers",
  "/admin/inventory",
  "/admin/inventory/e2e-variant",
  "/admin/orders",
  "/admin/orders/create",
  "/admin/orders/abandoned",
  "/admin/orders/reconciliation",
  "/admin/orders/00000000-0000-4000-8000-000000000001",
  "/admin/orders/00000000-0000-4000-8000-000000000001/invoice",
  "/admin/settings/delivery",
  "/admin/settings/storefront",
  "/admin/storefront/banners",
  "/admin/storefront/banners/create",
  "/admin/storefront/banners/e2e-banner/edit",
  "/admin/users",
];

async function expectServerRedirect(
  request: import("@playwright/test").APIRequestContext,
  path: string,
  location: string,
  cookie?: string,
) {
  const response = await request.get(path, {
    maxRedirects: 0,
    headers: cookie ? { cookie } : {},
  });
  // Next.js answers a server redirect with 307 and no admin markup.
  expect(response.status(), path).toBe(307);
  expect(new URL(response.headers().location!, "http://x").pathname).toBe(
    location,
  );
  expect(await response.text()).not.toContain("Administration");
}

test("anonymous visitors are redirected to sign in from every admin page", async ({
  request,
}) => {
  for (const path of adminRoutes) {
    await expectServerRedirect(request, path, "/account");
  }
});

test("signed-in customers without staff access are sent to the storefront", async ({
  request,
}) => {
  for (const path of adminRoutes) {
    await expectServerRedirect(
      request,
      path,
      "/",
      "lkfashionmart-e2e-role=customer",
    );
  }
});

test("anonymous browser navigation never shows the admin shell", async ({
  page,
}) => {
  await page.goto("/admin/orders");
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByText("Administration")).toHaveCount(0);
});
