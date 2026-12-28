import { expect, test } from "@playwright/test";

const legalPages = [
  { path: "/privacy-policy", heading: "Privacy Policy" },
  { path: "/cookie-policy", heading: "Cookie Policy" },
  { path: "/refund-policy", heading: "Refund Policy" },
  { path: "/terms-and-conditions", heading: "Terms & Conditions" },
  { path: "/review-policy", heading: "Review Policy" },
];

for (const { path, heading } of legalPages) {
  test(`${heading} page renders with the Clarity site disclosure`, async ({
    page,
  }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole("heading", { name: heading, level: 1 }),
    ).toBeVisible();
    await expect(page.getByText(/Last updated:/)).toBeVisible();

    const footer = page.getByRole("contentinfo");
    await expect(
      footer.getByText(
        /By using this site, you agree to Microsoft Clarity analytics/,
      ),
    ).toBeVisible();
    // Footer also carries a Policies nav Privacy Policy link; scope to the
    // Clarity disclosure sentence so the locator stays unambiguous.
    const disclosure = footer.locator("p", {
      hasText: /By using this site, you agree to Microsoft Clarity analytics/,
    });
    await expect(
      disclosure.getByRole("link", { name: "Privacy Policy", exact: true }),
    ).toHaveAttribute("href", "/privacy-policy");
  });
}

test("privacy policy discloses Clarity and links Microsoft's privacy statement", async ({
  page,
}) => {
  await page.goto("/privacy-policy");
  await expect(
    page.getByRole("link", { name: "Microsoft Privacy Statement" }),
  ).toHaveAttribute("href", "https://privacy.microsoft.com/privacystatement");
});

test("refund policy explains defective-item delivery costs and refund timing", async ({
  page,
}) => {
  await page.goto("/refund-policy");

  await expect(
    page.getByText(
      /For a defective item, we cover the return delivery charge and, if you exchange it, the replacement delivery charge\./,
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      /issued within 3 business days after we receive and check them\./,
    ),
  ).toBeVisible();
});
