import { defineConfig } from "@playwright/test";

// The built web edition (dist-web/) at its Pages path, for the capture run.
export default defineConfig({
  testDir: "./tests/capture",
  testMatch: "web-capture.spec.ts",
  timeout: 240_000,
  workers: 1,
  outputDir: "artifacts/capture-playwright",
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:4173/HOI4-Mod-Setup/app/",
    viewport: { width: 1280, height: 820 },
    reducedMotion: "reduce",
  },
  webServer: {
    command: "node node_modules/vite/bin/vite.js preview --config vite.web.config.ts --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173/HOI4-Mod-Setup/app/",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
