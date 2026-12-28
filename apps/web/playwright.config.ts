import { defineConfig, devices } from "@playwright/test";

const host = "127.0.0.1";
const webPort = 3180;
const apiPort = 3181;

export default defineConfig({
  testDir: "./e2e",
  testMatch: [
    "admin-access.spec.ts",
    "admin-datatables.spec.ts",
    "analytics.spec.ts",
    "catalog.spec.ts",
    "content-security-policy.spec.ts",
    "delivery-location-search.spec.ts",
    "legal.spec.ts",
    "seo.spec.ts",
    "orders.spec.ts",
    "product-images.spec.ts",
    "storefront-merchandising.spec.ts",
  ],
  fullyParallel: false,
  // CI runners are slower than a workstation; one retry absorbs a genuine
  // flake without tripling every real failure's 45s expect timeout.
  retries: process.env.CI ? 1 : 0,
  // The dev server compiles each page on first visit. One page can take over
  // 20s on a workstation, and longer on CI runners (same budget as the
  // integration suite, which runs against the same dev server).
  expect: { timeout: process.env.CI ? 45_000 : 5_000 },
  timeout: process.env.CI ? 120_000 : 30_000,
  workers: 1,
  preserveOutput: "always",
  reporter: "list",
  use: {
    baseURL: `http://${host}:${webPort}`,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      command: "node e2e/mock-api.mjs",
      url: `http://${host}:${apiPort}/api/health/ready`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: { PORT: String(apiPort), HOST: host },
    },
    {
      command: `pnpm exec next dev --hostname ${host} --port ${webPort}`,
      url: `http://${host}:${webPort}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        API_INTERNAL_URL: `http://${host}:${apiPort}`,
        NEXT_DIST_DIR: ".next-e2e",
        // Fixtures mutate the mock catalog between tests; the 60s public
        // data cache would serve the previous test's catalog.
        PUBLIC_DATA_REVALIDATE_SECONDS: "0",
      },
    },
  ],
});
