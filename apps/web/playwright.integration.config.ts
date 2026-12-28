import { defineConfig, devices } from "@playwright/test";

const host = "127.0.0.1";
const webPort = 3180;
const apiPort = 3181;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "integration/**/*.spec.ts",
  fullyParallel: false,
  // CI runners are slower than a workstation; retry once or twice before failing.
  retries: process.env.CI ? 2 : 0,
  // The dev server compiles each page on first visit. One page can take over 20s
  // on a workstation, and longer on CI runners.
  expect: { timeout: process.env.CI ? 45_000 : 5_000 },
  timeout: process.env.CI ? 120_000 : 30_000,
  workers: 1,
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
      command: "exec node ../api/test/e2e-server.mjs",
      url: `http://${host}:${apiPort}/api/health/ready`,
      reuseExistingServer: false,
      timeout: 120_000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
      env: { PORT: String(apiPort), HOST: host },
    },
    {
      command: `pnpm exec next dev --hostname ${host} --port ${webPort}`,
      url: `http://${host}:${webPort}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        API_INTERNAL_URL: `http://${host}:${apiPort}`,
        CLIENT_URL: `http://${host}:${webPort}`,
        NEXT_DIST_DIR: ".next-e2e-integration",
        PUBLIC_DATA_REVALIDATE_SECONDS: "0",
      },
    },
  ],
});
