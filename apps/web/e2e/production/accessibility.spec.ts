import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// An automated WCAG 2.1 A/AA scan of the main storefront pages. It catches
// regressions such as contrast, names and landmarks; it is not a full audit.
const pages = [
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

const viewports = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};

for (const [name, viewport] of Object.entries(viewports)) {
  test(`storefront pages pass the automated accessibility scan (${name})`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(viewport);
    const found: Record<string, string[]> = {};
    for (const path of pages) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      if (results.violations.length) {
        found[path] = results.violations.map(
          (violation) =>
            `${violation.id}: ${violation.nodes
              .slice(0, 3)
              .map((node) => node.target.join(" "))
              .join(" | ")}`,
        );
      }
    }
    expect(found).toEqual({});
  });
}

test("the homepage has one H1 and desktop shows Track My Order", async ({
  page,
}) => {
  await page.setViewportSize(viewports.desktop);
  await page.goto("/");
  await expect(page.locator("h1")).toHaveCount(1);
  const trackOrder = page
    .getByRole("banner")
    .getByRole("link", { name: "Track My Order" });
  await expect(trackOrder).toBeVisible();
  await trackOrder.click();
  await expect(page).toHaveURL(/\/track-order$/);

  await page.setViewportSize(viewports.mobile);
  await page.goto("/");
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Track My Order" }),
  ).toBeHidden();
});
