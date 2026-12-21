import { defineConfig } from "@playwright/test";

// The capture run renders every screen at the window size a user sees.
export default defineConfig({
  testDir: "./tests/capture",
  testMatch: ["capture.spec.ts", "chat-capture.spec.ts"],
  timeout: 60_000,
  workers: 1,
  outputDir: "artifacts/capture-playwright",
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:1421",
    viewport: { width: 1280, height: 820 },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    launchOptions: process.env.HOI4_TEST_BROWSER_PATH
      ? { executablePath: process.env.HOI4_TEST_BROWSER_PATH }
      : {},
  },
  webServer: {
    command: "node scripts/start_browser_fixture.mjs",
    url: "http://127.0.0.1:1421",
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
