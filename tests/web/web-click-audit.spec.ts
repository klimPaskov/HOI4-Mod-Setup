// The web edition's click audit. Every screen and state is reached the way a
// newcomer reaches it, and every control on it is driven: each must change
// something visible, open something, start a request or a download, or say why
// it is off. A failure here is a dead control, a control a sticky bar covers,
// an unexplained disabled control, or a console error.
//
// Set AUDIT_OUT to a folder to also write a screenshot of every state and the
// per-control result rows (the audit report is built from them), and
// AUDIT_WIDTHS (default "1296,390") to choose the page widths.

import { expect, test } from "@playwright/test";
import type { Browser, BrowserContext, Page, TestInfo } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Audit, chooseFolder, readTree, readZip, stubNetwork, writeRows } from "./audit-kit";
import type { TreeFile } from "./audit-kit";

// Firefox's content process crashes ("Page crashed") when a getByLabel locator is resolved
// again after getByLabel(...).locator("option").evaluateAll(...) while the select sits
// inside a <section aria-labelledby>. It needs no product code: a six-line page with that
// markup does it in Playwright 1.65.1 with Firefox 1572 on Windows and in the Linux image.
// The provider select is therefore found by role, which does not crash.
const providerSelect = (page: Page) => page.getByRole("combobox", { name: "AI provider" });
/** The assistant's settings fold away on Home until Use my own AI is pressed. */
async function openAssistant(page: Page): Promise<void> {
  if (!(await providerSelect(page).isVisible())) await page.locator(".web-provider-choice > summary").click();
}

const GOLDEN_MOD = fileURLToPath(new URL("../../crates/hoi4-setup-core/tests/golden/event-chain-mod", import.meta.url));
const OUT = process.env.AUDIT_OUT;
const WIDTHS = (process.env.AUDIT_WIDTHS ?? "1296,390").split(",").map(Number);
const HEIGHT: Record<number, number> = { 1296: 859, 820: 1180, 390: 844 };

const ERROR_BAR = { scopes: [".web-status", ".web-network"] };
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const readyHeading = (page: Page) => page.getByRole("heading", { name: /^(Removal )?ZIP downloaded$/ });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const SLOW = { timeout: 180_000 };

async function begin(page: Page, context: BrowserContext, testInfo: TestInfo, scenario: string): Promise<Audit> {
  const net = await stubNetwork(context);
  const width = page.viewportSize()!.width;
  const audit = new Audit(page, net, testInfo.project.name, width, scenario, OUT);
  await page.goto("./");
  await expect(heading(page, "Start a mod project")).toBeVisible();
  return audit;
}

/** Click a flow button and record it. */
async function go(audit: Audit, state: string, name: string): Promise<void> {
  const target = button(audit.page, name);
  await expect(target, `${name} on ${state}`).toBeEnabled();
  await target.click({ timeout: 10_000 });
  audit.flow(state, name);
}

async function finish(audit: Audit, allowFailedRequests = false): Promise<void> {
  writeRows(OUT, audit);
  const bad = audit.rows.filter((row) => /^(DEAD|BLOCKED|ERROR|DISABLED-NO-REASON|LINK-LEAVES-APP|DIALOG-STUCK)/.test(row.outcome));
  expect(bad.map((row) => `${row.state}: ${row.kind} "${row.label}" ${row.outcome} ${row.detail ?? ""}`), "controls that fail the audit").toEqual([]);
  // WebKit prints a CSP line for the style element Playwright injects into each screenshot: not the page's own.
  const screenshotStyle = /Refused to apply a stylesheet because its hash/;
  expect((allowFailedRequests ? audit.expectedResourceFailures() : audit.problems).filter((problem) => !screenshotStyle.test(problem)), "page and console errors").toEqual([]);
}

/** The step list: how many steps there are, and which one is current. */
async function stepper(page: Page): Promise<{ count: number; current: string }> {
  // The pages of the active step unfold below it as rows of their own, so only the steps are counted.
  const items = page.locator(".phase-rail .phase-list > .phase-item");
  // Home is the start, not a step, so nothing is current there.
  const current = page.locator(".phase-rail .phase-list li[aria-current=step]");
  return { count: await items.count(), current: await current.count() ? (await current.textContent() ?? "").replace(/^[0-9✓]+/, "").replace(" (done)", "").trim() : "" };
}

async function expectDisabledWithReason(page: Page, name: string, reason: RegExp): Promise<void> {
  const target = button(page, name);
  await expect(target).toBeDisabled();
  await expect(page.locator(".web-problem")).toHaveText(reason);
}

async function chooseClaude(page: Page): Promise<void> {
  await openAssistant(page);
  await providerSelect(page).selectOption("claude");
  await page.getByLabel("API key", { exact: true }).fill("sk-ant-test");
}

/** From the start screen to the Describe screen, filled in. */
async function describeFilled(audit: Audit, claude = true): Promise<void> {
  const { page } = audit;
  await page.getByRole("button", { name: /Create new mod/ }).click();
  if (claude) await chooseClaude(page);
  await go(audit, "start", "Continue");
  await expect(heading(page, "Describe the mod")).toBeVisible();
  await page.getByLabel("Mod name").fill("Iron Dawn");
  await page.getByLabel("What the mod is about").fill("Balkan nations rise in 1936 through events and decisions.");
}

/** Walk a new mod to the review with the defaults. */
async function toReview(audit: Audit): Promise<void> {
  const { page } = audit;
  await describeFilled(audit, false);
  await go(audit, "describe", "Continue");
  await expect(heading(page, "Project identity")).toBeVisible(SLOW);
  await go(audit, "details", "Continue");
  await expect(heading(page, "Choose what to install")).toBeVisible(SLOW);
  await go(audit, "components", "Continue");
  await expect(heading(page, "Choose integrations")).toBeVisible();
  await go(audit, "integrations", "Download and review");
  await expect(heading(page, "Review changes")).toBeVisible(SLOW);
}

// ZIP of a finished setup, made once per engine and reused as "an existing mod
// with a setup" by the maintenance scenario.
const installed = new Map<string, TreeFile[]>();
async function installedMod(browser: Browser, width: number, name: string, baseURL: string): Promise<TreeFile[]> {
  const key = `${name}`;
  const cached = installed.get(key);
  if (cached) return cached;
  const context = await browser.newContext({ baseURL, viewport: { width: 1296, height: 859 }, acceptDownloads: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  const audit = new Audit(page, await stubNetwork(context), name, width, "make-installed", undefined);
  await page.goto("./");
  await toReview(audit);
  const download = page.waitForEvent("download");
  await button(page, "Download ZIP").click();
  const path = await (await download).path();
  const files = readZip(readFileSync(path));
  await context.close();
  // The ZIP holds the mod's folder and a launcher file beside it.
  const folder = files.filter((file) => file.path.startsWith("iron_dawn/")).map((file) => ({ path: file.path.slice("iron_dawn/".length), data: file.data }));
  installed.set(key, folder);
  return folder;
}

for (const width of WIDTHS) {
  test.describe(`web audit at ${width}px`, () => {
    test.use({ viewport: { width, height: HEIGHT[width] ?? 900 }, acceptDownloads: true, reducedMotion: "reduce" });
    test.describe.configure({ timeout: 600_000 });

    test("a new mod, every screen and control", async ({ page, context }, testInfo) => {
      const a = await begin(page, context, testInfo, "new-mod");
      await a.shot("start-empty");
      await expectDisabledWithReason(page, "Continue", /Choose a new mod or an existing mod folder/);
      expect.soft(await stepper(page), "the step list").toEqual({ count: 5, current: "" });
      await page.getByRole("button", { name: /Create new mod/ }).click();
      await expect(page.getByRole("button", { name: /Create new mod/ })).toHaveAttribute("aria-pressed", "true");
      await a.shot("start-new-free");
      await a.controls("start");
      // Every assistant has its own fields; each is driven in turn.
      await openAssistant(page);
      const providers = await providerSelect(page).locator("option").evaluateAll((items) => items.map((item) => (item as HTMLOptionElement).value));
      for (const provider of providers.slice(1)) {
        // The audit pass folds the assistant settings again, so each assistant opens them first.
        await openAssistant(page);
        await providerSelect(page).selectOption(provider);
        await a.shot(`start-${provider}`);
        await a.controls(`start-${provider}`);
      }
      await openAssistant(page);
      await providerSelect(page).selectOption(providers[0]);
      // The audit pass also pressed Import existing mod, so the scenario chooses a new mod again.
      await page.getByRole("button", { name: /Create new mod/ }).click();
      await expect(page.getByRole("button", { name: /Create new mod/ })).toHaveAttribute("aria-pressed", "true");

      await go(a, "start", "Continue");
      await expect(heading(page, "Describe the mod")).toBeVisible();
      await expectDisabledWithReason(page, "Continue", /Enter the mod name/);
      expect.soft(await stepper(page), "the step list").toEqual({ count: 5, current: "Project" });
      await a.shot("describe-empty");
      await a.controls("describe-empty");
      await page.getByLabel("Mod name").fill("Iron Dawn");
      await expectDisabledWithReason(page, "Continue", /Describe the mod in a sentence or two/);
      await page.getByLabel("What the mod is about").fill("Balkan nations rise in 1936 through events and decisions.");
      await a.shot("describe-filled");
      await a.controls("describe-filled");

      await go(a, "describe", "Continue");
      await expect(heading(page, "Project identity")).toBeVisible(SLOW);
      expect.soft(await stepper(page), "the step list").toEqual({ count: 5, current: "Project" });
      await expect(page.getByLabel(/Mod ID/)).toHaveValue("iron_dawn");
      await a.shot("details");
      await a.controls("details");

      // Back keeps what was typed; Continue comes forward again.
      await go(a, "details", "Back");
      await expect(heading(page, "Describe the mod")).toBeVisible();
      await expect(page.getByLabel("Mod name")).toHaveValue("Iron Dawn");
      await expect(page.getByLabel("What the mod is about")).toHaveValue(/Balkan nations/);
      await go(a, "describe", "Continue");
      await expect(heading(page, "Project identity")).toBeVisible(SLOW);
      await go(a, "details", "Continue");
      await expect(heading(page, "Choose what to install")).toBeVisible(SLOW);
      expect.soft(await stepper(page), "the step list").toEqual({ count: 5, current: "Components" });
      await a.shot("components");
      await a.controls("components");

      await go(a, "components", "Continue");
      await expect(heading(page, "Choose integrations")).toBeVisible();
      expect.soft(await stepper(page), "the step list").toEqual({ count: 5, current: "Workflows" });
      await a.shot("integrations");
      await a.controls("integrations");

      // The download is held so the progress bar can be seen midway.
      let release!: () => void;
      a.net.hold = new Promise<void>((resolve) => { release = resolve; });
      await go(a, "integrations", "Download and review");
      await expect(page.locator(".web-progress span")).toContainText(/\(\d+ of \d+\)/);
      const progress = await page.locator(".web-progress progress").evaluate((element) => ({ max: (element as HTMLProgressElement).max, value: (element as HTMLProgressElement).value, determinate: (element as HTMLProgressElement).position >= 0 }));
      await a.shot("downloading");
      expect.soft(progress.determinate, `the download bar knows how far it is (${progress.value} of ${progress.max})`).toBe(true);
      a.net.hold = null;
      release();
      await expect(heading(page, "Review changes")).toBeVisible(SLOW);
      expect.soft(await stepper(page), "the step list").toEqual({ count: 5, current: "Install" });
      await a.shot("review");
      await a.controls("review");

      const download = page.waitForEvent("download");
      await go(a, "review", "Download ZIP");
      await download;
      await expect(readyHeading(page)).toBeVisible(SLOW);
      expect.soft(await stepper(page), "the step list").toEqual({ count: 5, current: "Ready" });
      await a.shot("done");
      await a.controls("done");
      await go(a, "done", "Back to review");
      await expect(heading(page, "Review changes")).toBeVisible();
      await a.shot("review-again");
      const again = page.waitForEvent("download");
      await go(a, "review", "Download ZIP");
      await again;
      await expect(readyHeading(page)).toBeVisible(SLOW);
      await go(a, "done", "Prepare another mod");
      await expect(heading(page, "Start a mod project")).toBeVisible();
      await expect(page.getByRole("button", { name: /Create new mod/ })).toHaveAttribute("aria-pressed", "false");
      await a.shot("start-again");
      const hosts = [...a.net.hosts].filter((host) => !host.startsWith("127.0.0.1")).sort();
      expect(hosts).toEqual(expect.arrayContaining(["api.github.com", "raw.githubusercontent.com"]));
      await finish(a);
    });

    test("components: nothing optional chosen still gives a ZIP", async ({ page, context }, testInfo) => {
      const a = await begin(page, context, testInfo, "no-components");
      await describeFilled(a, false);
      await go(a, "describe", "Continue");
      await expect(heading(page, "Project identity")).toBeVisible(SLOW);
      await go(a, "details", "Continue");
      await expect(heading(page, "Choose what to install")).toBeVisible(SLOW);
      for (const box of await page.locator(".web-shell label.check-row input[type=checkbox]:checked:not(:disabled)").all()) await box.uncheck();
      await a.shot("components-none");
      await expect(button(page, "Continue")).toBeEnabled();
      await go(a, "components", "Continue");
      await expect(heading(page, "Choose integrations")).toBeVisible();
      for (const name of ["Off"]) for (const radio of await page.getByRole("radio", { name, exact: true }).all()) await radio.check();
      await a.shot("integrations-off");
      await go(a, "integrations", "Download and review");
      await expect(heading(page, "Review changes")).toBeVisible(SLOW);
      await a.shot("review-minimal");
      const download = page.waitForEvent("download");
      await go(a, "review", "Download ZIP");
      await download;
      await expect(readyHeading(page)).toBeVisible(SLOW);
      await finish(a);
    });

    test("errors: GitHub rate limit offers a way forward", async ({ page, context }, testInfo) => {
      const a = await begin(page, context, testInfo, "error-rate-limit");
      a.net.github = "rate-limit";
      await describeFilled(a);
      await go(a, "describe", "Continue");
      await expect(page.getByRole("alert").first()).toContainText("GitHub has stopped answering");
      await a.shot("error-rate-limit");
      await expect(button(page, "Try again")).toBeVisible();
      await expect(button(page, "Copy details")).toBeVisible();
      await a.controls("error-rate-limit", ERROR_BAR);
      // The details can be copied or, where the browser refuses, selected.
      // The sweep above pressed it once: where the browser allows copying it now reads "Copied".
      await page.getByRole("button", { name: /^(Copy details|Copied)$/ }).click({ timeout: 10_000 });
      a.flow("error-rate-limit", "Copy details");
      a.net.github = "ok";
      await go(a, "error-rate-limit", "Try again");
      await expect(heading(page, "Project identity")).toBeVisible(SLOW);
      await expect(page.getByRole("alert")).toHaveCount(0);
      await finish(a, true);
    });

    test("errors: a refused key offers another assistant or typing the details", async ({ page, context }, testInfo) => {
      const a = await begin(page, context, testInfo, "error-bad-key");
      a.net.assistant = "bad-key";
      await describeFilled(a);
      await go(a, "describe", "Continue");
      await expect(page.getByRole("alert").first()).toContainText("did not accept the API key");
      await a.shot("error-bad-key");
      for (const name of ["Try again", "Choose another assistant", "Fill in myself", "Copy details"]) await expect(button(page, name), name).toBeVisible();
      await a.controls("error-bad-key", ERROR_BAR);
      await go(a, "error-bad-key", "Choose another assistant");
      await expect(heading(page, "Start a mod project")).toBeVisible();
      await expect(page.getByRole("alert")).toHaveCount(0);
      await expect(providerSelect(page)).toHaveValue("claude");
      await go(a, "start", "Continue");
      await expect(heading(page, "Describe the mod")).toBeVisible();
      await expect(page.getByLabel("Mod name")).toHaveValue("Iron Dawn");
      await go(a, "describe", "Continue");
      await expect(page.getByRole("alert").first()).toBeVisible(SLOW);
      await go(a, "error-bad-key", "Fill in myself");
      await expect(heading(page, "Fill in the details")).toBeVisible();
      await expect(page.getByLabel(/Mod ID/)).toHaveValue("iron_dawn");
      await a.shot("fill-in-myself");
      expect.soft(await stepper(page), "the step list").toEqual({ count: 5, current: "Project" });
      await a.controls("fill-in-myself");
      await finish(a, true);
    });

    for (const failure of [
      { name: "busy", set: (a: Audit) => { a.net.assistant = "rate-limit"; }, text: /usage is limited right now/ },
      { name: "garbage", set: (a: Audit) => { a.net.assistant = "garbage"; }, text: /reply was not usable|did not match the required format/ },
      { name: "unreachable", set: (a: Audit) => { a.net.assistant = "down"; }, text: /could not be reached/ },
      { name: "github-unreachable", set: (a: Audit) => { a.net.github = "down"; }, text: /GitHub could not be reached/ },
      { name: "github-error", set: (a: Audit) => { a.net.github = "error"; }, text: /GitHub had a problem answering \(status 500\)/ },
    ] as const) {
      test(`errors: assistant or GitHub ${failure.name}, then recovery`, async ({ page, context }, testInfo) => {
        const a = await begin(page, context, testInfo, `error-${failure.name}`);
        failure.set(a);
        await describeFilled(a);
        await go(a, "describe", "Continue");
        await expect(page.getByRole("alert").first()).toContainText(failure.text, SLOW);
        await a.shot(`error-${failure.name}`);
        await expect(button(page, "Try again")).toBeVisible();
        await a.controls(`error-${failure.name}`, ERROR_BAR);
        a.net.assistant = "ok";
        a.net.github = "ok";
        await go(a, "error", "Try again");
        await expect(heading(page, "Project identity")).toBeVisible(SLOW);
        await finish(a, true);
      });
    }

    test("errors: the free assistant is busy, then unreachable", async ({ page, context }, testInfo) => {
      const a = await begin(page, context, testInfo, "error-free");
      a.net.assistant = "rate-limit";
      await describeFilled(a, false);
      await go(a, "describe", "Continue");
      await expect(page.getByRole("alert").first()).toContainText(/free assistant is busy/, SLOW);
      await a.shot("error-free-busy");
      await a.controls("error-free-busy", ERROR_BAR);
      a.net.assistant = "down";
      await go(a, "error", "Try again");
      await expect(page.getByRole("alert").first()).toContainText(/free assistant could not be reached/, SLOW);
      await a.shot("error-free-unreachable");
      a.net.assistant = "ok";
      await go(a, "error-free-unreachable", "Try again");
      await expect(heading(page, "Project identity")).toBeVisible(SLOW);
      await finish(a, true);
    });

    test("errors: the source files cannot be downloaded", async ({ page, context }, testInfo) => {
      const a = await begin(page, context, testInfo, "error-download");
      await describeFilled(a, false);
      await go(a, "describe", "Continue");
      await expect(heading(page, "Project identity")).toBeVisible(SLOW);
      await go(a, "details", "Continue");
      await expect(heading(page, "Choose what to install")).toBeVisible(SLOW);
      await go(a, "components", "Continue");
      await expect(heading(page, "Choose integrations")).toBeVisible();
      a.net.raw = "missing";
      await go(a, "integrations", "Download and review");
      await expect(page.getByRole("alert").first()).toBeVisible(SLOW);
      await a.shot("error-download");
      await expect(button(page, "Try again")).toBeVisible();
      a.net.raw = "ok";
      await go(a, "error-download", "Try again");
      await expect(heading(page, "Review changes")).toBeVisible(SLOW);
      await finish(a, true);
    });

    test("reload and leaving mid-flow", async ({ page, context }, testInfo) => {
      const a = await begin(page, context, testInfo, "reload");
      const prevented = () => page.evaluate(() => { const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; });
      expect(await prevented(), "nothing to lose yet").toBe(false);
      await describeFilled(a, false);
      expect(await prevented(), "typed work is guarded").toBe(true);
      await a.shot("describe-before-reload");
      await page.reload();
      await expect(heading(page, "Start a mod project")).toBeVisible();
      await expect(page.getByRole("button", { name: /Create new mod/ })).toHaveAttribute("aria-pressed", "false");
      expect(await prevented()).toBe(false);
      await a.shot("start-after-reload");
      await finish(a);
    });

    test("an existing mod folder: scan, findings, context, review", async ({ page, context }, testInfo) => {
      const a = await begin(page, context, testInfo, "existing-mod");
      await chooseFolder(page, "event-chain-mod", readTree(GOLDEN_MOD));
      await expect(heading(page, "event-chain-mod")).toBeVisible(SLOW);
      await a.shot("scanned");
      await a.controls("scanned", { skip: /Create new mod/ });
      await go(a, "scanned", "Continue");
      await expect(heading(page, "Project identity")).toBeVisible(SLOW);
      expect.soft((await stepper(page)).count).toBe(6);
      await a.shot("details");
      await a.controls("details");
      await go(a, "details", "Continue");
      await expect(heading(page, "Choose what to install")).toBeVisible(SLOW);
      await a.shot("components");
      await go(a, "components", "Continue");
      await expect(heading(page, "Choose integrations")).toBeVisible();
      await go(a, "integrations", "Download and review");
      await expect(heading(page, "Review changes")).toBeVisible(SLOW);
      await a.shot("review");
      await a.controls("review");
      const download = page.waitForEvent("download");
      await go(a, "review", "Download ZIP");
      await download;
      await expect(readyHeading(page)).toBeVisible(SLOW);
      await a.shot("done");
      await a.controls("done");
      await finish(a);
    });

    test("a folder with no descriptor, and one with a setup to maintain", async ({ page, context, browser }, testInfo) => {
      const a = await begin(page, context, testInfo, "maintenance");
      await chooseFolder(page, "just-text", [{ path: "notes.txt", data: Buffer.from("hello") }]);
      await expect(heading(page, "just-text")).toBeVisible(SLOW);
      await expect(page.getByText(/no descriptor\.mod at its top level/)).toBeVisible();
      await a.shot("no-descriptor");
      await a.controls("no-descriptor");

      const files = await installedMod(browser, a.width, testInfo.project.name, String(testInfo.project.use.baseURL));
      const open = async () => {
        await page.goto("./");
        await expect(heading(page, "Start a mod project")).toBeVisible();
        await chooseFolder(page, "iron_dawn", files);
        await expect(heading(page, "Existing setup found")).toBeVisible(SLOW);
      };
      await open();
      await a.shot("setup-found");
      await a.controls("setup-found");
      for (const [label, expected, count] of [["Update", "Choose what to install", 4], ["Repair", "Review changes", 3], ["Change clients or workflows", "Choose what to install", 4], ["Remove the setup", "Review changes", 3]] as const) {
        await open();
        await page.getByRole("radio", { name: new RegExp(`^${label}`) }).check();
        await a.shot(`choice-${label.split(" ")[0].toLowerCase()}`);
        await go(a, "setup-found", "Continue");
        await expect(heading(page, expected)).toBeVisible(SLOW);
        expect.soft((await stepper(page)).count, `${label} steps`).toBe(count);
        if (expected === "Review changes") await a.shot(`review-${label.split(" ")[0].toLowerCase()}`);
        else {
          await a.shot(`components-${label.split(" ")[0].toLowerCase()}`);
          await a.controls(`components-${label.split(" ")[0].toLowerCase()}`);
          await go(a, "components", "Continue");
          await expect(heading(page, "Choose integrations")).toBeVisible();
          await go(a, "integrations", "Download and review");
          await expect(heading(page, "Review changes")).toBeVisible(SLOW);
          await a.shot(`review-${label.split(" ")[0].toLowerCase()}`);
        }
        await a.controls(`review-${label.split(" ")[0].toLowerCase()}`);
        const download = page.waitForEvent("download");
        await go(a, "review", "Download ZIP");
        await download;
        await expect(readyHeading(page)).toBeVisible(SLOW);
        await a.shot(`done-${label.split(" ")[0].toLowerCase()}`);
        await a.controls(`done-${label.split(" ")[0].toLowerCase()}`);
      }
      await finish(a);
    });
  });
}
