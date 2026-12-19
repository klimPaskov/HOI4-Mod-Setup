import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { captureScenes } from "./capture-scenes";
import type { Step } from "../browser/maintenance-scenes";

// Renders each capture scene at 1280x820 into HOI4_CAPTURE_DIR and leaves one
// result file per scene for scripts/capture_all_screens.mjs to collect.
const out = resolve(process.env.HOI4_CAPTURE_DIR ?? "test-results/screens");
const parts = join(out, ".parts");
mkdirSync(parts, { recursive: true });
const windowsAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
test.use({ userAgent: windowsAgent });

async function runStep(page: Page, step: Step) {
  const text = "click" in step ? step.click : "check" in step ? step.check : step.open;
  const target = page.locator("button, summary, label, [role=switch]").filter({ hasText: text }).first();
  await expect(target, `step target "${text}"`).toBeVisible();
  if ("check" in step) await target.locator("input").check();
  else await target.click();
}

captureScenes.forEach((scene, index) => {
  const number = String(index + 1).padStart(2, "0");
  const file = `${number}-${scene.id}.png`;
  test(`${number} ${scene.id}`, async ({ page }) => {
    const base = { number, id: scene.id, scenario: scene.scenario };
    if (scene.skip) {
      writeFileSync(join(parts, `${number}.json`), JSON.stringify({ ...base, file: null, skipped: scene.skip }));
      test.skip(true, scene.skip);
      return;
    }
    await page.addInitScript(([patch, scan]) => {
      if (patch) window.__HOI4_FIXTURE_PATCH__ = patch as never;
      if (scan) window.__HOI4_FIXTURE_SCAN__ = scan as never;
    }, [scene.patch ?? null, scene.scan ?? null] as const);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`/?screenshot=${scene.scenario}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#screen-title")).toBeVisible();
    for (const step of scene.steps ?? []) await runStep(page, step);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(out, file), fullPage: false });
    const size = page.viewportSize();
    writeFileSync(join(parts, `${number}.json`), JSON.stringify({ ...base, file, skipped: null, width: size?.width, height: size?.height, title: await page.locator("#screen-title").innerText(), pageErrors: errors }));
    expect(errors).toEqual([]);
  });
});
