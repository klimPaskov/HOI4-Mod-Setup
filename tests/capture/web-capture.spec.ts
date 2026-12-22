import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { SCREEN_PARITY } from "../../src/ui/parity";
import type { ScreenId } from "../../src/types";
import { captureScenes } from "./capture-scenes";
import { accountScenes, openAccount, seedAccount, stubAccountServer } from "./account-scenes";
import { ALLOWED_FONT_SIZES, ALLOWED_FONT_WEIGHTS, CARD_SELECTOR, EXTRA_ALLOWED_COLORS, HEADING_SELECTOR, LOOSE_TEXT_EXEMPT, LOOSE_TEXT_SELECTOR, SCROLLER_SELECTOR, auditLayout } from "./layout-rules";

// The web edition (src/web), built into dist-web/, driven through its real
// steps with the same stand-ins the web tests use for GitHub and the setup
// assistant. Each state is captured at 1280x820 and at a phone width. Every
// state is paired with the desktop state it matches, so the contact sheet can
// show them side by side.
const out = resolve(process.env.HOI4_CAPTURE_DIR ?? "test-results/screens");
const parts = join(out, ".parts");
mkdirSync(parts, { recursive: true });
const COMMIT = "0b124ad9d3121fda5eb3cc5ff365f74a28db0f8f";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST" };
const VIEWPORTS = [
  { name: "", width: 1280, height: 820 },
  { name: "-narrow", width: 390, height: 844 },
];

async function mockServices(page: Page, assistant: "ok" | "limited"): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://api.github.com/**", async (route) => {
    const body = route.request().url().endsWith("/Agentic-HOI4-Modding") ? { default_branch: "main" } : { sha: COMMIT };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });
  });
  await page.route("https://api.anthropic.com/**", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    if (assistant === "limited") return route.fulfill({ status: 429, headers: CORS, body: "{}" });
    const body = JSON.parse(route.request().postData() ?? "{}") as { messages: Array<{ content: string }> };
    const prompt = body.messages[0].content;
    const inputSha256 = /input_sha256=([0-9a-f]{64})/.exec(prompt)![1];
    const input = JSON.parse(prompt.slice(prompt.indexOf("\ninput=") + "\ninput=".length)) as { mode: string; constraints: { requested_mod_name?: string; component_registry: { component_ids: string[] } } };
    const proposal = (key: string, value: unknown) => ({ key, value, confidence: 0.9, reason: "Fits the brief.", evidence_refs: [] });
    const analysis = {
      schema_version: "1.0.0", analysis_id: "web-capture", mode: input.mode, input_sha256: inputSha256,
      project_summary: "A Balkan alternate-history mod driven by events.",
      proposals: [
        proposal("display_name", input.constraints.requested_mod_name ?? "Iron Dawn"), proposal("project_id", "iron_dawn"), proposal("script_prefix", "ecm"), proposal("primary_namespace", "ecm"),
        proposal("project_description", "Balkan nations rise in 1936."), proposal("descriptor_tags", ["Events"]), proposal("folder_profile", ["events", "common", "localisation/english"]),
        proposal("agents_profile", "default"), proposal("localisation_convention", "english"), proposal("documentation_convention", "markdown"),
      ],
      component_recommendations: [], warnings: [],
    };
    await route.fulfill({ status: 200, contentType: "application/json", headers: CORS, body: JSON.stringify({ type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(analysis) }] }) });
  });
  return errors;
}

async function record(page: Page, number: string, id: string, pair: string, suffix: string, errors: string[], variant = ""): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  const file = `web-${number}-${id}${variant}${suffix}.png`;
  const layout = await page.evaluate(auditLayout, { scroller: SCROLLER_SELECTOR, card: CARD_SELECTOR, heading: HEADING_SELECTOR, loose: LOOSE_TEXT_SELECTOR, looseExempt: LOOSE_TEXT_EXEMPT, sizes: ALLOWED_FONT_SIZES, weights: ALLOWED_FONT_WEIGHTS, colors: EXTRA_ALLOWED_COLORS });
  await page.screenshot({ path: join(out, file) });
  const size = page.viewportSize();
  writeFileSync(join(parts, `web-${number}${variant}${suffix}.json`), JSON.stringify({ number: `web-${number}${variant}`, id: `web-${id}${variant}${suffix}`, scenario: "web", pair, file, skipped: null, edition: "web", width: size?.width, height: size?.height, title: await page.locator("h1, h2").first().innerText(), pageErrors: errors, layout }));
}

/** The completion screen's green hero alone at 2x, the web pair of the desktop centrepiece scenes. */
async function recordHero(page: Page, suffix: string, variant = ""): Promise<void> {
  const hero = page.locator(".completion-hero").first();
  // The phone's sticky footer is page chrome, not part of the box: the box is shot without it.
  await page.evaluate(() => document.querySelectorAll<HTMLElement>(".web-bottom").forEach((element) => { element.style.visibility = "hidden"; }));
  await expect(hero).toBeVisible();
  const size = page.viewportSize()!;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: size.width, height: size.height, deviceScaleFactor: 2, mobile: false });
  await page.evaluate(() => document.fonts.ready);
  const file = `web-08b-done-hero${variant}${suffix}.png`;
  await hero.screenshot({ path: join(out, file) });
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  await page.evaluate(() => document.querySelectorAll<HTMLElement>(".web-bottom").forEach((element) => { element.style.visibility = ""; }));
  writeFileSync(join(parts, `web-08b${variant}${suffix}.json`), JSON.stringify({ number: `web-08b${variant}`, id: `web-done-hero${variant}${suffix}`, scenario: "web", pair: "centrepiece-open-in-normal", file, skipped: null, edition: "web", group: "Centrepiece", scale: 2, element: true, width: size.width, height: size.height, title: await hero.locator("h2").first().innerText(), pageErrors: [], layout: [] }));
}

/** The setup steps from the start to the last screen, with nothing recorded on the way. */
async function toDone(page: Page): Promise<void> {
  await page.goto("./");
  await page.getByRole("button", { name: /Create new mod/ }).click();
  await page.getByText("Use my own AI").click();
  await page.getByLabel("AI provider").selectOption("claude");
  await page.getByLabel("API key", { exact: true }).fill("sk-ant-capture");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Mod name").fill("Iron Dawn");
  await page.getByLabel("What the mod is about").fill("Balkan nations rise in 1936 through events and decisions.");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Project identity" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose what to install" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Download and review" }).click({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Review changes" })).toBeVisible({ timeout: 180_000 });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download ZIP" }).click();
  await download;
  await expect(page.getByRole("heading", { name: /ZIP downloaded$/, level: 1 })).toBeVisible();
}

/** The last screen follows the visitor's system, so it is captured as Windows and macOS see it too. */
const SYSTEMS = [
  { name: "windows", agent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", platform: "Windows" },
  { name: "macos", agent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", platform: "macOS" },
];

for (const viewport of VIEWPORTS) {
  for (const system of SYSTEMS) {
    test.describe(`web edition ${viewport.width}x${viewport.height} on ${system.platform}`, () => {
      test.use({ viewport: { width: viewport.width, height: viewport.height }, userAgent: system.agent });
      test(`the last screen on ${system.platform}`, async ({ page }) => {
        const errors = await mockServices(page, "ok");
        await page.addInitScript((platform) => { Object.defineProperty(navigator, "userAgentData", { get: () => ({ platform }) }); }, system.platform);
        await toDone(page);
        await record(page, "08", "done", "ready", viewport.name, errors, `-${system.name}`);
        await recordHero(page, viewport.name, `-${system.name}`);
        expect(errors).toEqual([]);
      });
    });
  }
}

for (const viewport of VIEWPORTS) {
  test.describe(`web edition ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("the Help page", async ({ page }) => {
      const errors = await mockServices(page, "ok");
      await page.goto("./");
      await expect(page.getByRole("heading", { name: "Start a mod project" })).toBeVisible();
      await page.getByRole("button", { name: "Help" }).first().click();
      await expect(page.getByRole("dialog", { name: "Help" })).toBeVisible();
      await record(page, "h01", "help-page", "help-page", viewport.name, errors);
      expect(errors).toEqual([]);
    });

    test("the setup steps", async ({ page }) => {
      const errors = await mockServices(page, "ok");
      await page.goto("./");
      await expect(page.getByRole("heading", { name: "Start a mod project" })).toBeVisible();
      await record(page, "01", "start", "home-welcome", viewport.name, errors);
      await page.getByRole("button", { name: /Create new mod/ }).click();
      // The assistant settings fold behind Use my own AI, as on the desktop Home.
      await page.getByText("Use my own AI").click();
      await page.getByLabel("AI provider").selectOption("claude");
      await page.getByLabel("API key", { exact: true }).fill("sk-ant-capture");
      await record(page, "02", "assistant-own-key", "provider-choice-own", viewport.name, errors);
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByLabel("Mod name").fill("Iron Dawn");
      await page.getByLabel("What the mod is about").fill("Balkan nations rise in 1936 through events and decisions.");
      await record(page, "03", "describe", "step-description", viewport.name, errors);
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("heading", { name: "Project identity" })).toBeVisible({ timeout: 60_000 });
      await record(page, "04", "details", "step-identity", viewport.name, errors);
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("heading", { name: "Choose what to install" })).toBeVisible({ timeout: 60_000 });
      await record(page, "05", "components", "step-components", viewport.name, errors);
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("heading", { name: "Choose integrations" })).toBeVisible();
      await record(page, "06", "integrations", "step-image-generation-section", viewport.name, errors);
      await page.getByRole("button", { name: "Download and review" }).click({ timeout: 60_000 });
      await expect(page.getByRole("heading", { name: "Review changes" })).toBeVisible({ timeout: 180_000 });
      await record(page, "07", "review", "step-dry-run", viewport.name, errors);
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download ZIP" }).click();
      await download;
      await expect(page.getByRole("heading", { name: /ZIP downloaded$/, level: 1 })).toBeVisible();
      await record(page, "08", "done", "ready", viewport.name, errors);
      await recordHero(page, viewport.name);
      expect(errors).toEqual([]);
    });

    test("the assistant is rate limited", async ({ page }) => {
      const errors = await mockServices(page, "limited");
      await page.goto("./");
      await page.getByRole("button", { name: /Create new mod/ }).click();
      // The assistant settings fold behind Use my own AI, as on the desktop Home.
      await page.getByText("Use my own AI").click();
      await page.getByLabel("AI provider").selectOption("claude");
      await page.getByLabel("API key", { exact: true }).fill("sk-ant-capture");
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByLabel("Mod name").fill("Iron Dawn");
      await page.getByLabel("What the mod is about").fill("Balkan nations rise in 1936.");
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("button", { name: "Fill in myself" })).toBeVisible({ timeout: 60_000 });
      await record(page, "09", "assistant-limited", "error-free-model-daily-limit", viewport.name, errors);
    });

    // The account dialog (D-403) over the start screen, paired with the same desktop scene.
    accountScenes.forEach((scene, index) => {
      // This computer and This mod are the desktop app's own sections.
      if (scene.desktopOnly) return;
      test(scene.id, async ({ page }) => {
        const errors = await mockServices(page, "ok");
        await stubAccountServer(page, scene.kind);
        await page.goto("./");
        await seedAccount(page, scene.kind);
        await expect(page.getByRole("heading", { name: "Start a mod project" })).toBeVisible();
        await openAccount(page, { ...scene, expect: scene.webExpect ?? scene.expect });
        await record(page, `a${String(index + 1).padStart(2, "0")}`, scene.id, scene.id, viewport.name, errors);
        expect(errors).toEqual([]);
      });
    });

    // The two account mails link back to the page with a token: the password reset opens with it filled in,
    // and the confirmation link confirms the address and says so. The page then drops the query.
    test("account-reset-from-link", async ({ page }) => {
      const errors = await mockServices(page, "ok");
      await stubAccountServer(page, "signed-out");
      await page.goto("./?reset_token=Xq7vN2kLp9RtYb4WmZc8HsJd3FgA6eUo1iKn5TrVwQy");
      const dialog = page.getByRole("dialog", { name: "Account" });
      await expect(dialog.getByRole("heading", { name: "Choose a new password" })).toBeVisible({ timeout: 15_000 });
      expect(new URL(page.url()).search).toBe("");
      // a40 and up: the scene list above holds a01 to a27, so these two keep numbers of their own.
      await record(page, "a40", "account-reset-from-link", "account-forgot-password", viewport.name, errors);
      expect(errors).toEqual([]);
    });

    test("account-email-confirmed", async ({ page }) => {
      const errors = await mockServices(page, "ok");
      await stubAccountServer(page, "signed-out");
      let token = "";
      await page.route("https://api.hoi4factory.app/api/v1/auth/verify-email", async (route) => {
        if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST" } });
        token = (route.request().postDataJSON() as { token: string }).token;
        return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } });
      });
      await page.goto("./?verify_token=capture-verify-token");
      await expect(page.getByText("Email confirmed")).toBeVisible({ timeout: 15_000 });
      expect(token).toBe("capture-verify-token");
      expect(new URL(page.url()).search).toBe("");
      await record(page, "a41", "account-email-confirmed", "account-sign-in", viewport.name, errors);
      expect(errors).toEqual([]);
    });
  });
}

test("states the web edition cannot have", async () => {
  const screenOf = (scene: (typeof captureScenes)[number]): ScreenId => {
    const patched = (scene.patch as { screen?: ScreenId } | undefined)?.screen;
    if (patched) return patched;
    const byScenario: Record<string, ScreenId> = { maintenance: "update", existing: "identity" };
    return byScenario[scene.scenario] ?? (scene.scenario as ScreenId);
  };
  captureScenes.forEach((scene, index) => {
    if (scene.skip) return;
    const parity = SCREEN_PARITY[screenOf(scene)];
    const reason = scene.backend ? "Starting a coding client or comparing files runs a program or reads files on the computer, which a browser cannot." : parity && "desktopOnly" in parity ? parity.desktopOnly : undefined;
    if (!reason) return;
    writeFileSync(join(parts, `web-x${String(index + 1).padStart(2, "0")}.json`), JSON.stringify({ number: `web-x${String(index + 1).padStart(2, "0")}`, id: `web-${scene.id}`, scenario: "web", pair: scene.id, file: null, skipped: `Desktop only: ${reason}`, edition: "web" }));
  });
});
