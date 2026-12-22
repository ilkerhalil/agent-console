import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  outputDir: "/results/artifacts",
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: {
    baseURL: "http://console:8480",
    viewport: { width: 1366, height: 768 },
    trace: "retain-on-failure",
  },
});
