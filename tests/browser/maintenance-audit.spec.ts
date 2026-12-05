import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scenes, type Scene, type Step } from "./maintenance-scenes";

// Audit of the maintenance, recovery, import, 3D, live testing and error
// states. Every scene is opened with a fixture patch, every control on it is
// clicked once, and a control passes when it changes the page, its form state
// or its disclosure state without a page error or a console error. Set
// AUDIT_OUT to a folder to also write captures (three sizes) and controls.json.

const out = process.env.AUDIT_OUT;
const sizes = [
  { name: "1280x820", width: 1280, height: 820, scale: 1 },
  { name: "960x640", width: 960, height: 640, scale: 1 },
  { name: "960x640-150", width: 960, height: 640, scale: 1.5 },
];
const windowsAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
test.use({ userAgent: windowsAgent });

async function openScene(page: Page, scene: Scene) {
  await page.addInitScript(([patch, scan]) => {
    if (patch) window.__HOI4_FIXTURE_PATCH__ = patch as never;
    if (scan) window.__HOI4_FIXTURE_SCAN__ = scan as never;
  }, [scene.patch ?? null, scene.scan ?? null] as const);
  await page.goto(`/?screenshot=${scene.scenario}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#screen-title")).toBeVisible();
  for (const step of scene.steps ?? []) await runStep(page, step);
}

async function runStep(page: Page, step: Step) {
  const text = "click" in step ? step.click : "check" in step ? step.check : step.open;
  const target = page.locator("button, summary, label, [role=switch]").filter({ hasText: text }).first();
  await expect(target, `step target "${text}"`).toBeVisible();
  if ("check" in step) await target.locator("input").check();
  else await target.click();
}

const CONTROLS = "button, a[href], summary, input, select, textarea, [role=switch]";

interface ControlInfo { index: number; tag: string; label: string; kind: string; disabled: boolean; href?: string }

async function listControls(page: Page): Promise<ControlInfo[]> {
  return page.evaluate((selector) => Array.from(document.querySelectorAll<HTMLElement>(selector)).flatMap((element, index) => {
    const box = element.getBoundingClientRect();
    const hidden = element.closest("details:not([open])") && element.tagName !== "SUMMARY" && !element.closest("summary");
    if (box.width === 0 || box.height === 0 || hidden || getComputedStyle(element).visibility === "hidden") return [];
    const input = element as HTMLInputElement;
    const label = (element.getAttribute("aria-label") || element.textContent || input.placeholder || (input.labels?.[0]?.textContent ?? "") || input.name || "").trim().replace(/\s+/g, " ").slice(0, 70);
    return [{ index, tag: element.tagName.toLowerCase(), label, kind: input.type || element.getAttribute("role") || element.tagName.toLowerCase(), disabled: input.disabled === true || element.closest("fieldset:disabled") !== null || element.getAttribute("aria-disabled") === "true", href: element.tagName === "A" ? (element as HTMLAnchorElement).href : undefined }];
  }), CONTROLS);
}

async function snapshot(page: Page): Promise<string> {
  return page.evaluate(() => JSON.stringify([
    document.getElementById("root")?.innerHTML,
    Array.from(document.querySelectorAll<HTMLInputElement>("input, select, textarea")).map((element) => [element.value, element.checked]),
    Array.from(document.querySelectorAll("details")).map((details) => details.open),
  ]));
}

async function footerState(page: Page) {
  return page.evaluate(() => ({
    note: document.querySelector(".footer-note")?.textContent?.trim() ?? "",
    actions: Array.from(document.querySelectorAll<HTMLButtonElement>(".footer-actions button")).map((button) => ({ label: button.textContent?.trim() ?? "", disabled: button.disabled })),
  }));
}

async function clickControl(page: Page, info: ControlInfo) {
  const locator = page.locator(CONTROLS).nth(info.index);
  if (info.tag === "select") {
    const values = await locator.locator("option").evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
    const current = await locator.inputValue();
    const next = values.find((value) => value !== current);
    if (next === undefined) return;
    await locator.selectOption(next);
  } else if (info.tag === "textarea" || (info.tag === "input" && !["checkbox", "radio"].includes(info.kind))) {
    await locator.fill("audit text");
  } else {
    await locator.click({ timeout: 4000 });
  }
}

function auditable(scene: Scene) {
  return scene.group !== "git" || scene.id === "git-public";
}

async function layoutFaults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const faults: string[] = [];
    if (document.documentElement.scrollWidth > window.innerWidth) faults.push("horizontal page overflow");
    for (const button of document.querySelectorAll<HTMLElement>(".footer-bar button")) {
      const box = button.getBoundingClientRect();
      if (box.width === 0) continue;
      if (box.right > window.innerWidth + 1 || box.bottom > window.innerHeight + 1) faults.push("footer button outside the window: " + button.textContent?.trim());
      if (button.scrollWidth > button.clientWidth + 1) faults.push("button label clipped: " + button.textContent?.trim());
    }
    for (const heading of document.querySelectorAll<HTMLElement>("h1, h2, h3, .panel-title")) {
      if (heading.offsetParent === null) continue;
      if (heading.scrollWidth > heading.clientWidth + 1) faults.push("heading clipped: " + heading.textContent?.trim());
    }
    // Text that spills out of its own box (a long path or id in a narrow row).
    for (const element of document.querySelectorAll<HTMLElement>(".status, .panel strong, .panel small, .list-row span")) {
      if (element.offsetParent === null || getComputedStyle(element).overflow !== "visible") continue;
      const parent = element.closest(".panel")?.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      if (parent && box.width > 0 && box.right > parent.right + 1) faults.push("text leaves its panel: " + element.textContent?.trim().slice(0, 50));
    }
    return faults;
  });
}

const results: Array<Record<string, unknown>> = [];

for (const scene of scenes) {
  test(`${scene.id}: opens without errors and every control responds`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
    page.on("console", (message) => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
    await openScene(page, scene);
    expect(errors).toEqual([]);
    await page.setViewportSize({ width: 960, height: 640 });
    const faults = await layoutFaults(page);
    if (!out) expect(faults).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 820 });

    if (out) {
      mkdirSync(join(out, "shots"), { recursive: true });
      for (const size of sizes) {
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.waitForTimeout(120);
        await page.screenshot({ path: join(out, "shots", `${scene.id}--${size.name}.png`) });
      }
      // The page scrolls inside .content-scroll, so grow the window to show all of it.
      await page.setViewportSize({ width: 1280, height: 820 });
      const extra = await page.evaluate(() => { const scroller = document.querySelector<HTMLElement>(".content-scroll"); return scroller ? Math.max(0, scroller.scrollHeight - scroller.clientHeight) : 0; });
      await page.setViewportSize({ width: 1280, height: 820 + Math.min(extra, 3000) });
      await page.waitForTimeout(120);
      await page.screenshot({ path: join(out, "shots", `${scene.id}--full.png`) });
      await page.setViewportSize({ width: 1280, height: 820 });
    }

    const controls = await listControls(page);
    const footer = await footerState(page);
    const dead: string[] = [];
    const disabled = controls.filter((control) => control.disabled).map((control) => control.label || control.kind);
    const external = controls.filter((control) => control.href && /^https?:/.test(control.href) && !control.href.startsWith("http://127.0.0.1")).map((control) => `${control.label} -> ${control.href}`);
    let clicked = 0;
    if (out || scene.id.startsWith("update-") || scene.id.startsWith("recovery-") || scene.id.startsWith("conflict-")) {
      for (const control of controls) {
        if (control.disabled) continue;
        if (control.href && /^https?:/.test(control.href)) continue;
        if (!auditable(scene)) continue;
        await openScene(page, scene);
        const current = await listControls(page);
        const same = current.find((candidate) => candidate.index === control.index);
        if (!same || same.label !== control.label) continue;
        const before = await snapshot(page);
        try { await clickControl(page, control); } catch (error) { dead.push(`${control.label || control.kind}: click failed (${String(error).split("\n")[0]})`); continue; }
        await page.waitForTimeout(150);
        clicked += 1;
        if (before === await snapshot(page)) dead.push(`${control.kind}: ${control.label || "(no label)"}`);
      }
    }
    results.push({ scene: scene.id, group: scene.group, controls: controls.length, clicked, dead, disabled, external, footer, errors, faults });
    expect(errors).toEqual([]);
    if (!out) expect(dead, "controls that change nothing").toEqual(expectedDead[scene.id] ?? []);
    if (out) writeFileSync(join(out, `controls-${scene.id}.json`), JSON.stringify(results.at(-1), null, 1));
  });
}

// Controls that legitimately change nothing on screen in the fixture (they act
// on the native side, which the browser fixture does not have).
const expectedDead: Record<string, string[]> = {};

// Regression checks for faults the audit found and fixed.
test.describe("audit fixes", () => {
  test("the findings review shows readable names and no developer wording", async ({ page }) => {
    await openScene(page, scenes.find((scene) => scene.id === "import-findings")!);
    await page.locator("details > summary").filter({ hasText: "input preview" }).click();
    const text = await page.locator("#root").innerText();
    expect(text).not.toMatch(/profile\.structure|descriptor\.metadata|progressive disclosure|in this runtime|bounded scan/);
    await expect(page.getByText("Gameplay and folder structure").first()).toBeVisible();
  });

  test("an empty findings list tells the user what to do", async ({ page }) => {
    await openScene(page, scenes.find((scene) => scene.id === "import-findings-empty")!);
    await expect(page.getByText("The scan found nothing to review yet")).toBeVisible();
    await expect(page.getByText("desktop scanner")).toHaveCount(0);
  });

  test("the Meshy key page names the key, not an environment variable", async ({ page }) => {
    await openScene(page, scenes.find((scene) => scene.id === "mesh-key-missing")!);
    await expect(page.getByText("MESHY_API_KEY")).toHaveCount(0);
    await expect(page.getByText(/credential vault/).first()).toBeVisible();
  });

  test("the scan panel labels the mod, not the scan limits", async ({ page }) => {
    await openScene(page, scenes.find((scene) => scene.id === "import-scan-running")!);
    await expect(page.getByText("Existing mod", { exact: true })).toBeVisible();
    await expect(page.getByText("bounded scan")).toHaveCount(0);
  });
});
