import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { captureScenes } from "./capture-scenes";
import { accountScenes, openAccount, seedAccount, stubAccountServer } from "./account-scenes";
import { ALLOWED_FONT_SIZES, ALLOWED_FONT_WEIGHTS, CARD_SELECTOR, EXTRA_ALLOWED_COLORS, HEADING_SELECTOR, LOOSE_TEXT_EXEMPT, LOOSE_TEXT_SELECTOR, SCROLLER_SELECTOR, auditLayout } from "./layout-rules";
import type { Step } from "./capture-scenes";

// Renders each capture scene at 1280x820 into HOI4_CAPTURE_DIR and leaves one
// result file per scene for scripts/capture_all_screens.mjs to collect.
const out = resolve(process.env.HOI4_CAPTURE_DIR ?? "test-results/screens");
const parts = join(out, ".parts");
mkdirSync(parts, { recursive: true });
const windowsAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
test.use({ userAgent: windowsAgent });

async function runStep(page: Page, step: Step) {
  const text = "focus" in step ? step.focus : "click" in step ? step.click : "check" in step ? step.check : step.open;
  if ("focus" in step) {
    // A key press first, so the browser shows the keyboard focus ring.
    await page.keyboard.press("Tab");
    await page.locator(step.focus).first().focus();
    return;
  }
  const target = page.locator("button, summary, label, [role=switch]").filter({ hasText: text }).first();
  await expect(target, `step target "${text}"`).toBeVisible();
  if ("check" in step) await target.locator("input").check();
  else await target.click();
}

captureScenes.forEach((scene, index) => {
  const number = String(index + 1).padStart(2, "0");
  const file = `${number}-${scene.id}.png`;
  test(`${number} ${scene.id}`, async ({ browser }) => {
    const base = { number, id: scene.id, scenario: scene.scenario };
    if (scene.skip) {
      writeFileSync(join(parts, `${number}.json`), JSON.stringify({ ...base, file: null, skipped: scene.skip }));
      test.skip(true, scene.skip);
      return;
    }
    const context = await browser.newContext({ viewport: scene.size ?? { width: 1280, height: 820 }, deviceScaleFactor: scene.scale ?? 1, reducedMotion: "reduce", userAgent: scene.userAgent ?? windowsAgent, baseURL: "http://127.0.0.1:1421" });
    const page = await context.newPage();
    await page.addInitScript(([patch, scan, backend]) => {
      if (patch) window.__HOI4_FIXTURE_PATCH__ = patch as never;
      if (scan) window.__HOI4_FIXTURE_SCAN__ = scan as never;
      if (backend) {
        // A stand-in for the desktop bridge: the commands a scene lists answer, any other fails as it would offline.
        (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
          invoke: async (command: string) => {
            if (command in (backend as Record<string, unknown>)) return (backend as Record<string, unknown>)[command];
            throw new Error(`${command} is not available in the capture`);
          },
          transformCallback: () => 0,
        };
      }
    }, [scene.patch ?? null, scene.scan ?? null, scene.backend ?? null] as const);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`/?screenshot=${scene.scenario}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#screen-title")).toBeVisible();
    for (const step of scene.steps ?? []) await runStep(page, step);
    await page.evaluate(() => document.fonts.ready);
    let shot = page.locator("body");
    if (scene.element) {
      for (const selector of scene.element) {
        if (await page.locator(selector).count()) { shot = page.locator(selector).first(); break; }
      }
      await expect(shot, `element ${scene.element.join(" or ")}`).not.toHaveText("");
    }
    const layout = await page.evaluate(auditLayout, { scroller: SCROLLER_SELECTOR, card: CARD_SELECTOR, heading: HEADING_SELECTOR, loose: LOOSE_TEXT_SELECTOR, looseExempt: LOOSE_TEXT_EXEMPT, sizes: ALLOWED_FONT_SIZES, weights: ALLOWED_FONT_WEIGHTS, colors: EXTRA_ALLOWED_COLORS });
    if (scene.element) await shot.screenshot({ path: join(out, file) });
    else await page.screenshot({ path: join(out, file), fullPage: false });
    const size = page.viewportSize();
    writeFileSync(join(parts, `${number}.json`), JSON.stringify({ ...base, file, skipped: null, group: scene.group ?? null, scale: scene.scale ?? 1, element: Boolean(scene.element), width: size?.width, height: size?.height, title: await page.locator("#screen-title").innerText(), pageErrors: errors, layout }));
    await context.close();
    expect(errors).toEqual([]);
  });
});

// The account dialog (D-403) over the Home screen, with the account server stood in.
// Each at the window size and at a phone width, where the dialog becomes a full-height sheet.
const ACCOUNT_VIEWPORTS = [{ suffix: "", width: 1280, height: 820 }, { suffix: "-narrow", width: 390, height: 844 }];
for (const viewport of ACCOUNT_VIEWPORTS) accountScenes.forEach((scene, index) => {
  const number = `a${String(index + 1).padStart(2, "0")}${viewport.suffix}`;
  const file = `${number}-${scene.id}.png`;
  test(`${number} ${scene.id}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, reducedMotion: "reduce", userAgent: scene.userAgent ?? windowsAgent, baseURL: "http://127.0.0.1:1421" });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await stubAccountServer(page, scene.kind);
    await page.goto("/?screenshot=description", { waitUntil: "domcontentloaded" });
    await seedAccount(page, scene.kind);
    await expect(page.locator("#screen-title")).toBeVisible();
    await openAccount(page, scene);
    await page.evaluate(() => document.fonts.ready);
    const layout = await page.evaluate(auditLayout, { scroller: SCROLLER_SELECTOR, card: CARD_SELECTOR, heading: HEADING_SELECTOR, loose: LOOSE_TEXT_SELECTOR, looseExempt: LOOSE_TEXT_EXEMPT, sizes: ALLOWED_FONT_SIZES, weights: ALLOWED_FONT_WEIGHTS, colors: EXTRA_ALLOWED_COLORS });
    await page.screenshot({ path: join(out, file), fullPage: false });
    const size = page.viewportSize();
    writeFileSync(join(parts, `${number}.json`), JSON.stringify({ number, id: scene.id, scenario: "description", file, skipped: null, group: "Account", scale: 1, element: false, width: size?.width, height: size?.height, title: String(scene.expect), pageErrors: errors, layout }));
    await context.close();
    expect(errors).toEqual([]);
  });
});
