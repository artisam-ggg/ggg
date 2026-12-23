import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.APP_URL ?? "http://localhost:3100";

/**
 * Month 2 #448: accessibility checks for the D1–D4 pages. Needs a running
 * production build and a local throwaway database (see docs/month-2/accessibility-review.md).
 * Unlike e2e/, it uses no wallet, Friendbot or Testnet transaction.
 */
export default defineConfig({
  testDir: "./e2e-a11y",
  outputDir: "./test-results/a11y",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 6,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL, timezoneId: "Asia/Manila" },
  projects: [
    { name: "setup", testMatch: /setup\.ts/ },
    {
      name: "desktop",
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "mobile",
      dependencies: ["setup"],
      use: { ...devices["Pixel 7"] },
    },
    {
      // WCAG 1.4.10 Reflow: 320 CSS px, the same as 1280 px at 400% zoom.
      name: "reflow-320",
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 320, height: 640 } },
    },
  ],
});
