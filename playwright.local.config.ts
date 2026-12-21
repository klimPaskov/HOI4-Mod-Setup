import { defineConfig, devices } from "@playwright/test";

// Local-only copy of playwright.web.config.ts on a free port.
export default defineConfig({
  testDir: "./tests/web",
  timeout: 240_000,
  workers: 1,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:4199/HOI4-Mod-Setup/app/",
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } },
  ],
  webServer: {
    command: "node node_modules/vite/bin/vite.js preview --config vite.web.config.ts --host 127.0.0.1 --port 4199 --strictPort",
    url: "http://127.0.0.1:4199/HOI4-Mod-Setup/app/",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
