import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

// The ChaosX Bot bubble on the welcome and Ready screens, closed and open, at the window size and at a phone width.
// The chat server is stood in, so the panel shows a signed-in conversation.
const out = resolve(process.env.HOI4_CHAT_CAPTURE_DIR ?? "test-results/chat");
mkdirSync(out, { recursive: true });
const windowsAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const VIEWPORTS = [{ suffix: "desktop", width: 1280, height: 820 }, { suffix: "narrow", width: 390, height: 844 }];

for (const scenario of ["welcome", "ready"] as const) for (const viewport of VIEWPORTS) for (const open of [false, true]) {
  const name = `chat-${scenario}-${open ? "open" : "closed"}-${viewport.suffix}`;
  test(name, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, reducedMotion: "reduce", userAgent: windowsAgent, baseURL: "http://127.0.0.1:1421" });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`/?screenshot=${scenario}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#screen-title")).toBeVisible();
    const launcher = page.getByRole("button", { name: "Chat with ChaosX Bot" });
    await expect(launcher).toBeVisible();
    if (open) {
      await launcher.click();
      await page.locator(".cx-panel").waitFor({ state: "visible" });
    } else {
      await page.waitForTimeout(300);
      // The bubble never covers the footer's main buttons.
      const bubble = await launcher.boundingBox();
      for (const button of await page.locator(".footer-bar .button").all()) {
        const box = await button.boundingBox();
        if (!box || !bubble) continue;
        const overlap = bubble.x < box.x + box.width && bubble.x + bubble.width > box.x && bubble.y < box.y + box.height && bubble.y + bubble.height > box.y;
        expect(overlap, "the bubble covers a footer button").toBe(false);
      }
    }
    await page.screenshot({ path: join(out, `${name}.png`) });
    await context.close();
    expect(errors).toEqual([]);
  });
}
