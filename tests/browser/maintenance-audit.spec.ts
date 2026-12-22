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

interface ControlInfo { index: number; tag: string; label: string; kind: string; disabled: boolean; href?: string; selected: boolean }

async function listControls(page: Page): Promise<ControlInfo[]> {
  return page.evaluate((selector) => Array.from(document.querySelectorAll<HTMLElement>(selector)).flatMap((element, index) => {
    const box = element.getBoundingClientRect();
    const hidden = element.closest("details:not([open])") && element.tagName !== "SUMMARY" && !element.closest("summary");
    // The ChaosX chat is a separate widget with its own tests (src/ui/chaosx), and opening it calls the account API.
    if (element.closest(".cx-root")) return [];
    if (box.width === 0 || box.height === 0 || hidden || getComputedStyle(element).visibility === "hidden") return [];
    const input = element as HTMLInputElement;
    const label = (element.getAttribute("aria-label") || element.textContent || input.placeholder || (input.labels?.[0]?.textContent ?? "") || input.name || "").trim().replace(/\s+/g, " ").slice(0, 70);
    return [{ index, tag: element.tagName.toLowerCase(), label, kind: input.type || element.getAttribute("role") || element.tagName.toLowerCase(), disabled: input.disabled === true || element.closest("fieldset:disabled") !== null || element.getAttribute("aria-disabled") === "true", href: element.tagName === "A" ? (element as HTMLAnchorElement).href : undefined, selected: (input.type === "radio" && input.checked) || element.getAttribute("aria-pressed") === "true" }];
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
        // Choosing what is already chosen changes nothing, and that is correct.
        if (control.disabled || control.selected) continue;
        if (control.href && /^https?:/.test(control.href)) continue;
        if (!auditable(scene)) continue;
        await openScene(page, scene);
        const current = await listControls(page);
        const same = current.find((candidate) => candidate.index === control.index);
        if (!same || same.label !== control.label) continue;
        const before = await snapshot(page);
        const opened: Page[] = [];
        const onPage = (openedPage: Page) => { opened.push(openedPage); };
        page.context().on("page", onPage);
        try { await clickControl(page, control); } catch (error) { page.context().off("page", onPage); dead.push(`${control.label || control.kind}: click failed (${String(error).split("\n")[0]})`); continue; }
        await page.waitForTimeout(150);
        clicked += 1;
        // A button may open a page in a new tab (Link Discord signed out): that is a response.
        // The new tab can attach a little after the snapshot on a slow runner, so wait for it. A control that answers at once never waits.
        if (opened.length === 0 && before === await snapshot(page)) {
          const deadline = Date.now() + 8000;
          while (opened.length === 0 && Date.now() < deadline) await page.waitForTimeout(50);
        }
        page.context().off("page", onPage);
        if (opened.length > 0) {
          for (const openedPage of opened) {
            await openedPage.waitForLoadState("domcontentloaded").catch(() => undefined);
            await openedPage.close();
          }
        } else if (before === await snapshot(page)) dead.push(`${control.kind}: ${control.label || "(no label)"}`);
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
const expectedDead: Record<string, string[]> = {
  "conflict-resolved": ["button: Use newUse the new file from the kit", "button: MergeCombine both, checked before saving", "button: Keep bothSave the new file beside yours", "button: SkipChange nothing for now"],
  "recovery-picker": ["button: Choose another project"],
  "recovery-picker-chosen": ["button: Choose another project"],
};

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
    await expect(page.locator("#screen-title")).toHaveText("Nothing to review");
    await expect(page.getByRole("heading", { name: "Nothing to review" })).toHaveCount(1);
    await expect(page.locator("#screen-supporting")).toHaveText("The scan found no mod files in this folder.");
    await expect(page.getByText(/Edit only the values that are wrong/)).toHaveCount(0);
    await expect(page.getByText("Confirm scan findings")).toHaveCount(0);
    await expect(page.getByText("desktop scanner")).toHaveCount(0);
  });

  test("the Meshy key page names the key, not an environment variable", async ({ page }) => {
    await openScene(page, scenes.find((scene) => scene.id === "mesh-key-missing")!);
    await expect(page.getByText("MESHY_API_KEY")).toHaveCount(0);
    await expect(page.getByText(/credential vault/).first()).toBeVisible();
  });

  const scene = (id: string) => scenes.find((candidate) => candidate.id === id)!;

  test("Store stays disabled until a Meshy key is typed", async ({ page }) => {
    await openScene(page, scene("mesh-key-missing"));
    const store = page.getByRole("button", { name: "Store", exact: true });
    await expect(store).toBeDisabled();
    await page.getByLabel("Meshy API key", { exact: true }).fill("placeholder-not-a-key");
    await expect(store).toBeEnabled();
  });

  test("an optional missing key is not flagged as a problem", async ({ page }) => {
    await openScene(page, scene("mesh-key-missing"));
    await expect(page.locator(".status", { hasText: "Not stored yet" })).not.toHaveClass(/status-review/);
    await expect(page.getByText(/– Not stored/)).toHaveCount(0);
    await openScene(page, scene("mesh-key-present"));
    await expect(page.getByText("Stored; checking…")).toBeVisible();
  });

  test("the manage rail never ticks steps the user did not take", async ({ page }) => {
    await openScene(page, scene("recovery-resume"));
    await expect(page.getByRole("navigation", { name: "Maintenance phases" })).toBeVisible();
    // Recovery is the second item of its two-step rail, so Overview before it carries the tick.
    await expect(page.locator(".phase-item.active")).toHaveText(/Recovery/);
    // The overview shows the rail of the task ahead, on its first step, with nothing ticked.
    await openScene(page, scene("update-pick"));
    await expect(page.getByRole("navigation", { name: "Maintenance phases" })).toBeVisible();
    await expect(page.locator(".phase-item")).toHaveCount(5);
    await expect(page.locator(".phase-item.completed")).toHaveCount(0);
    await expect(page.locator(".phase-item").first()).toHaveClass(/active/);
    await expect(page.locator(".phase-item.active")).toHaveText(/Overview/);
    await expect(page.locator(".rail-label")).toHaveText("MANAGE");
    await openScene(page, scene("update-parts"));
    await expect(page.locator(".phase-item.active")).toHaveText(/Change parts/);
    await expect(page.locator(".phase-item.completed")).toHaveCount(1);
  });

  test("reviewing an update keeps the manage rail instead of the setup rail", async ({ page }) => {
    await openScene(page, scene("review-update"));
    await expect(page.getByRole("navigation", { name: "Maintenance phases" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Setup phases" })).toHaveCount(0);
  });

  test("the eyebrow above a title repeats the sidebar step name", async ({ page }) => {
    await openScene(page, scene("mesh-workflows-on"));
    await expect(page.locator(".eyebrow")).toHaveText("Workflows");
    await expect(page.locator(".phase-item.active")).toContainText("Workflows");
    await openScene(page, scene("git-public"));
    await expect(page.locator(".eyebrow")).toHaveText("Git");
  });

  test("the recovery picker is titled for what it does and keeps its buttons inside the panel", async ({ page }) => {
    await openScene(page, scene("recovery-picker"));
    await expect(page.locator("#screen-title")).toHaveText("Manage this setup");
    await expect(page.locator(".panel-title")).toHaveText("Choose a project");
    await expect(page.locator(".footer-actions .button.primary")).toHaveCount(0);
    const panel = await page.locator(".panel").first().boundingBox();
    const last = await page.getByRole("button", { name: "Remove managed components" }).boundingBox();
    expect(last!.x + last!.width).toBeLessThanOrEqual(panel!.x + panel!.width - 12);
  });

  test("the screens after a maintenance run keep the manage rail, and the recovery picker has no backup note", async ({ page }) => {
    await openScene(page, scene("ready-after-update"));
    await expect(page.locator(".rail-label")).toHaveText("MANAGE");
    await openScene(page, scene("review-nothing-to-do"));
    await expect(page.locator(".footer-note")).toHaveText("Nothing needs to change.");
    await openScene(page, scene("recovery-picker"));
    await expect(page.locator(".footer-note")).toHaveText("");
  });

  test("a failure is shown as an alert banner, not as footer text", async ({ page }) => {
    await openScene(page, scene("update-pick-error"));
    const banner = page.locator(".banner-error");
    await expect(banner).toHaveAttribute("role", "alert");
    await expect(banner).toContainText("The update source could not be reached");
    await expect(page.locator(".footer-note")).not.toContainText("could not be reached");
  });

  test("a conflict whose preview failed says so instead of loading forever", async ({ page }) => {
    await openScene(page, scene("conflict-unresolved"));
    await expect(page.getByText("The file preview is unavailable")).toBeVisible();
    await expect(page.getByText("Loading preview…")).toHaveCount(0);
    await expect(page.getByText("Preview unavailable.")).toHaveCount(3);
  });

  test("findings that cannot be edited say View, editable ones say Edit", async ({ page }) => {
    await openScene(page, scene("import-findings"));
    const row = (label: string) => page.locator(".finding-row").filter({ hasText: label });
    await expect(row("Gameplay and folder structure")).toContainText("View");
    await expect(row("Launcher file")).toContainText("Edit");
    await expect(row("Localisation conventions")).toContainText("Review");
  });

  test("the review of a removal is not worded or laid out like a first install", async ({ page }) => {
    await openScene(page, scene("review-remove"));
    await expect(page.locator("#screen-title")).toHaveText("Review the removal");
    const removeButton = page.getByRole("button", { name: "Remove components", exact: true });
    await expect(removeButton).toBeVisible();
    await expect(removeButton).toHaveClass(/danger/);
    await expect(page.getByRole("button", { name: "Start installation" })).toHaveCount(0);
    for (const text of ["Add development tools", "Git setup", "Online Git", "Files and folders to install"]) await expect(page.getByText(text)).toHaveCount(0);
    await expect(page.getByText("Remove files")).toBeVisible();
    await openScene(page, scene("review-update"));
    await expect(page.locator("#screen-title")).toHaveText("Review the update");
    await expect(page.getByRole("button", { name: "Apply update", exact: true })).toBeVisible();
    await expect(page.locator(".footer-note")).toHaveText("The reviewed changes are ready to apply.");
  });

  test("an update with nothing to change says so", async ({ page }) => {
    await openScene(page, scene("review-nothing-to-do"));
    await expect(page.locator("#screen-title")).toHaveText("Your setup is up to date");
    await expect(page.getByRole("heading", { name: "Your setup is up to date" })).toBeVisible();
    await expect(page.locator("#screen-supporting")).toHaveText("Nothing changes in this review.");
    await expect(page.getByRole("heading", { name: "Nothing to apply" })).toBeVisible();
    await expect(page.getByText(/These files change/)).toHaveCount(0);
  });

  test("a Change parts page is titled for its task, not Update and repair", async ({ page }) => {
    await openScene(page, scene("update-parts"));
    await expect(page.locator("#screen-title")).toHaveText("Change parts");
    await expect(page.locator(".eyebrow")).toHaveText("Change parts");
  });

  test("Live testing shows one heading for the step", async ({ page }) => {
    await openScene(page, scene("live-default"));
    await expect(page.locator("#screen-title")).toHaveText("Live testing");
    await expect(page.locator(".live-testing-panel .panel-title")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Live testing" })).toHaveCount(1);
  });

  test("a Manage result states its counts once, hides an empty follow-up panel, and does not repeat the removal title", async ({ page }) => {
    await openScene(page, scene("ready-after-update"));
    await expect(page.getByText("Setup added 3 files and updated 12 files. 1 file stayed as it was.")).toHaveCount(1);
    await expect(page.getByText("The selected version is installed.")).toBeVisible();
    await expect(page.locator(".ready-follow-ups")).toBeHidden();
    await expect(page.locator("#screen-title")).toHaveText("Updated to v1.0.0");
    await openScene(page, scene("ready-after-removal"));
    await expect(page.locator("#screen-title")).toHaveText("Components removed");
    await expect(page.getByRole("heading", { name: "What changed" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Setup removed" })).toHaveCount(0);
  });

  test("a review that cannot be prepared puts Back first, keeps the primary last, and shows no bare dash counts", async ({ page }) => {
    await openScene(page, scene("clients-refused"));
    const labels = (await page.locator(".footer-actions button").allTextContents()).map((label) => label.trim());
    expect(labels[0]).toBe("Back");
    expect(labels[labels.length - 1]).toBe("Start installation");
    expect(labels).toContain("Prepare changes");
    await expect(page.locator(".metric-grid")).toHaveCount(0);
    await expect(page.locator(".metric strong", { hasText: "—" })).toHaveCount(0);
  });

  test("the coding clients step names itself once and keeps its code in view", async ({ page }) => {
    await page.goto("/?screenshot=environments", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#screen-title")).toHaveText("Coding clients");
    await expect(page.getByRole("heading", { name: "Coding environments" })).toHaveCount(0);
    await expect(page.locator(".panel.coding-clients .panel-title")).toHaveCount(0);
  });

  test("the Meshy key field sits with the 3D workflow, before the portrait settings", async ({ page }) => {
    await openScene(page, scene("update-parts-opened"));
    const key = await page.locator(".maintenance-key").boundingBox();
    const portrait = await page.getByText("Portrait provider", { exact: true }).boundingBox();
    const humanoid = await page.getByText("Humanoid motion library").boundingBox();
    expect(key!.y).toBeGreaterThan(humanoid!.y);
    expect(key!.y).toBeLessThan(portrait!.y);
  });

  test("installed parts do not flag installed things as warnings", async ({ page }) => {
    await openScene(page, scene("update-pick-installed-parts"));
    await expect(page.locator(".check-row .status-review")).toHaveCount(0);
    await expect(page.getByText("No plan loaded")).toHaveCount(0);
    await expect(page.getByText("Not evaluated")).toHaveCount(0);
  });

  test("a recorded client the new source lacks gets a notice", async ({ page }) => {
    await openScene(page, scene("update-parts-unavailable-client"));
    await expect(page.getByText(/Installed but not in this source version: Qoder/)).toBeVisible();
  });

  test("errors and notes use their own colours, not the default white border", async ({ page }) => {
    await openScene(page, scene("import-scan-failed"));
    const detail = page.locator(".scan-error");
    await expect(detail).toContainText("Choose an accessible project folder");
    await expect(detail.getByRole("button", { name: "Choose another folder" })).toBeVisible();
    const [red, green, blue] = (await detail.locator(".callout").evaluate((element) => getComputedStyle(element).borderTopColor)).match(/\d+/g)!.map(Number);
    expect(red, "the scan error detail has a red border, not the default white one").toBeGreaterThan(Math.max(green, blue));
    await expect(page.locator(".scan-percent")).toHaveCount(0);
    await expect(page.getByText("Stopped", { exact: true })).toHaveCount(0);
    await expect(page.locator("#screen-title")).toHaveText("The scan stopped");
    await expect(page.getByRole("heading", { name: "The scan stopped" })).toHaveCount(1);
    await expect(page.locator(".banner-heading", { hasText: "The scan stopped" })).toHaveCount(0);
  });

  test("the scan panel labels the mod, not the scan limits", async ({ page }) => {
    await openScene(page, scenes.find((scene) => scene.id === "import-scan-running")!);
    await expect(page.getByText("Existing mod", { exact: true })).toBeVisible();
    await expect(page.getByText("Scanned so far")).toBeVisible();
    await expect(page.getByText("Detected so far")).toHaveCount(0);
    await expect(page.getByText("bounded scan")).toHaveCount(0);
  });
});
