import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// GitHub's REST API is answered locally so the run does not spend the shared
// anonymous rate limit; it resolves to the commit the checked-in candidate
// manifest fixture is pinned to. Source files still come from
// raw.githubusercontent.com and pass the core's SHA-256 check.
const COMMIT = "0b124ad9d3121fda5eb3cc5ff365f74a28db0f8f";
const GOLDEN_MOD = fileURLToPath(new URL("../../crates/hoi4-setup-core/tests/golden/event-chain-mod", import.meta.url));

async function prepare(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const hosts = new Set<string>();
  page.on("request", (request) => {
    const url = new URL(request.url());
    // The list of free models is the one thing asked of the relay with another assistant chosen: a plain GET that
    // carries nothing. Any other request to it counts as a contacted host.
    if (url.href === "https://assistant.hoi4factory.app/v1/models" && request.method() === "GET" && request.postData() === null) return;
    hosts.add(url.host);
  });
  await page.route("https://api.github.com/**", async (route) => {
    const url = route.request().url();
    const body = url.endsWith("/Agentic-HOI4-Modding") ? { default_branch: "main" } : { sha: COMMIT };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });
  });
  await fakeAssistant(page);
  // The relay's model list answers only the real site. An empty list is what a visitor gets while it is away.
  await page.route("https://assistant.hoi4factory.app/v1/models", (route) => route.fulfill({ status: 200, contentType: "application/json", headers: CORS, body: JSON.stringify({ object: "list", data: [] }) }));
  await page.goto("./");
  (page as Page & { hosts?: Set<string> }).hosts = hosts;
  return errors;
}

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST" };

/** Answer the setup assistant like Anthropic's Messages API: one valid
 * structured analysis for the exact input the core sent, which the
 * WebAssembly validator then checks as it would a real reply. */
async function fakeAssistant(page: Page): Promise<void> {
  await page.route("https://api.anthropic.com/**", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: CORS });
      return;
    }
    const body = JSON.parse(route.request().postData() ?? "{}") as { messages: Array<{ content: string }> };
    const prompt = body.messages[0].content;
    const inputSha256 = /input_sha256=([0-9a-f]{64})/.exec(prompt)![1];
    const input = JSON.parse(prompt.slice(prompt.indexOf("\ninput=") + "\ninput=".length)) as { mode: string; constraints: { requested_mod_name?: string; component_registry: { component_ids: string[] } } };
    const existing = input.mode === "existing_project_semantics";
    const name = input.constraints.requested_mod_name ?? (existing ? "Event Chain Mod" : "Iron Dawn");
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    const proposal = (key: string, value: unknown) => ({ key, value, confidence: 0.9, reason: "Fits the brief.", evidence_refs: [] });
    const analysis = {
      schema_version: "1.0.0",
      analysis_id: "web-fixture",
      mode: input.mode,
      input_sha256: inputSha256,
      project_summary: existing ? "An event chain mod with a crisis storyline." : "A Balkan alternate-history mod driven by events.",
      proposals: [
        proposal("display_name", name),
        proposal("project_id", id),
        proposal("script_prefix", "ecm"),
        proposal("primary_namespace", "ecm"),
        proposal("project_description", existing ? "A crisis told through linked events." : "Balkan nations rise in 1936."),
        proposal("descriptor_tags", ["Events"]),
        proposal("folder_profile", ["events", "common", "localisation/english"]),
        proposal("agents_profile", "default"),
        proposal("localisation_convention", "english"),
        proposal("documentation_convention", "markdown"),
      ],
      component_recommendations: input.constraints.component_registry.component_ids.includes("workflow.super_events")
        ? [{ component_id: "workflow.super_events", recommendation: "recommended", reason: "The mod tells its story through events." }]
        : [],
      warnings: [],
    };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: CORS,
      body: JSON.stringify({ type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(analysis) }] }),
    });
  });
}

/** Choose the Claude API route the tests mock. */
async function useClaude(page: Page): Promise<void> {
  if (!(await page.getByLabel("AI provider").isVisible())) await page.getByText("Use my own AI").click();
  await page.getByLabel("AI provider").selectOption("claude");
  await page.getByLabel("API key", { exact: true }).fill("sk-ant-test");
}

/** Choose the assistant, then describe a new mod and let it fill the rest. */
async function newModDetails(page: Page): Promise<void> {
  await page.getByRole("button", { name: /Create new mod/ }).click();
  await useClaude(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Mod name").fill("Iron Dawn");
  await page.getByLabel("What the mod is about").fill("Balkan nations rise in 1936 through events and decisions.");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Project identity" })).toBeVisible({ timeout: 60_000 });
}

test("the page loads under its Content Security Policy", async ({ page }) => {
  const errors = await prepare(page);
  await expect(page.getByRole("heading", { name: "Start a mod project" })).toBeVisible();
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
  expect(csp).toContain("default-src 'none'");
  expect(errors).toEqual([]);
});

test("the assistant fills a new mod and it reaches the component choice with the WebAssembly core", async ({ page }) => {
  const errors = await prepare(page);
  await newModDetails(page);
  await expect(page.getByLabel(/Mod ID/)).toHaveValue("iron_dawn");
  await expect(page.getByLabel(/Event namespace/)).toHaveValue("ecm");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose what to install" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("group", { name: "Coding clients" }).getByRole("checkbox", { checked: true }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("a new mod downloads verified files and produces a ZIP", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "The full download runs once; the other engines cover the core above.");
  const errors = await prepare(page);
  await newModDetails(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose what to install" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Continue" }).click();
  // Format 6 sources offer image, portrait, and live-testing integrations.
  await expect(page.getByRole("heading", { name: "Choose integrations" })).toBeVisible();
  // The pinned source predates hoi4-imagegen, so there is nothing to install and the art stays manual.
  await expect(page.getByText(/no image generator to install/)).toBeVisible();
  await page.getByRole("button", { name: "Download and review" }).click({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Review changes" })).toBeVisible({ timeout: 180_000 });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download ZIP" }).click();
  const file = await (await download).path();
  const zip = readFileSync(file);
  expect(zip.subarray(0, 4).toString("binary")).toBe("PK\u0003\u0004");
  for (const name of ["iron_dawn.mod", "iron_dawn/descriptor.mod", "iron_dawn/thumbnail.png", "iron_dawn/.hoi4-mod-setup/install.lock.json", "iron_dawn/.hoi4-mod-setup/state.json", "iron_dawn/AGENTS.md"]) {
    expect(zip.includes(Buffer.from(name)), name).toBe(true);
  }
  await expect(page.getByRole("heading", { name: /ZIP downloaded$/, level: 1 })).toBeVisible();
  // The ready hero: the mod's name, what the ZIP holds, Download ZIP as the primary action with its file and size.
  await expect(page.getByRole("heading", { name: "Iron Dawn is ready" })).toBeVisible();
  await expect(page.getByText(/The ZIP holds the mod folder/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Download ZIP" })).toHaveClass(/primary/);
  await expect(page.getByText(/^iron_dawn\.zip · \d/)).toBeVisible();
  await expect(page.getByText(/Next: unzip it and open it in Claude Code\./)).toBeVisible();
  // The test browser asks for reduced motion, so the celebration stays off.
  await expect(page.getByTestId("confetti")).toHaveCount(0);
  // The checks the desktop's Ready screen shows, computed by the core, under the shared Readiness details.
  await page.getByText("Readiness details").click();
  await expect(page.getByText("descriptor.mod names the mod for the launcher.")).toBeVisible();
  const hosts = (page as Page & { hosts?: Set<string> }).hosts!;
  const external = [...hosts].filter((host) => !host.startsWith("127.0.0.1"));
  expect(new Set(external)).toEqual(new Set(["api.github.com", "raw.githubusercontent.com", "api.anthropic.com"]));
  expect(errors).toEqual([]);
});

test("checkboxes sit beside their labels, and the ZIP page gives the Linux steps", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "The full download runs once; the other engines cover the core above.");
  const errors = await prepare(page);
  await newModDetails(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose what to install" })).toBeVisible({ timeout: 60_000 });
  // Every checkbox sits right beside its label.
  const rows = await page.locator("label.check-row:has(> input + span)").evaluateAll((labels) => labels.map((label) => {
    const box = label.querySelector("input")!.getBoundingClientRect();
    const text = label.querySelector("input + span")!.getBoundingClientRect();
    return { gap: text.left - box.right, below: text.top >= box.bottom };
  }));
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.below).toBe(false);
    expect(row.gap).toBeLessThan(24);
  }
  await page.getByLabel("Your computer").selectOption("linux");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Download and review" }).click({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Review changes" })).toBeVisible({ timeout: 180_000 });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download ZIP" }).click();
  await download;
  // The done screen names the full folder of this mod, so match its Linux base.
  await expect(page.getByText(/^~\/\.local\/share\/Paradox Interactive\/Hearts of Iron IV\/mod\/\S+$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy mod folder" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("filling in by hand is offered only after the assistant fails", async ({ page }) => {
  const errors = await prepare(page);
  // The newest route wins: the assistant is now rate limited.
  let asked = 0;
  await page.route("https://api.anthropic.com/**", async (route) => {
    const preflight = route.request().method() === "OPTIONS";
    if (!preflight) asked += 1;
    await route.fulfill({ status: preflight ? 204 : 429, headers: CORS, body: preflight ? "" : "{}" });
  });
  const byHand = page.getByRole("button", { name: "Fill in myself" });
  await page.getByRole("button", { name: /Create new mod/ }).click();
  await useClaude(page);
  await expect(byHand).toHaveCount(0);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Mod name").fill("Iron Dawn");
  await page.getByLabel("What the mod is about").fill("Balkan nations rise in 1936.");
  await expect(byHand).toHaveCount(0);
  await page.getByRole("button", { name: "Continue" }).click();
  await byHand.click({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Fill in the details" })).toBeVisible();
  await expect(page.getByLabel(/Mod ID/)).toHaveValue("iron_dawn");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose what to install" })).toBeVisible({ timeout: 60_000 });
  expect(asked).toBe(1);
  // The browser itself logs the refused request.
  expect(errors.filter((error) => !error.includes("429"))).toEqual([]);
});

test("an existing mod folder is scanned in the browser", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Folder upload with webkitdirectory is a Chromium-only Playwright feature.");
  const errors = await prepare(page);
  await page.getByRole("button", { name: /Import existing mod/ }).click();
  await page.locator("input[type=file]").first().setInputFiles(GOLDEN_MOD);
  await expect(page.getByRole("heading", { name: "event-chain-mod" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("ecm_crisis").first()).toBeVisible();
  await useClaude(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Project identity" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByLabel(/Mod name/)).toHaveValue("Event Chain Mod");
  expect(errors).toEqual([]);
});

test("the setup can start from the keyboard and moves focus to each new step", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "WebKit skips buttons when tabbing unless the platform setting is on.");
  const errors = await prepare(page);
  const newMod = page.getByRole("button", { name: /Create new mod/ });
  for (let presses = 0; presses < 12 && !(await newMod.evaluate((element) => element === document.activeElement)); presses += 1) {
    await page.keyboard.press("Tab");
  }
  await expect(newMod).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(newMod).toHaveAttribute("aria-pressed", "true");
  await useClaude(page);
  await page.getByRole("button", { name: "Continue" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Describe the mod" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.type("Iron Dawn");
  await expect(page.getByLabel("Mod name")).toHaveValue("Iron Dawn");
  expect(errors).toEqual([]);
});

test("the start screen fits a phone: no empty gap under the heading and no sideways scroll", async ({ page }) => {
  const errors = await prepare(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "Start a mod project" })).toBeVisible();
  const layout = await page.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    return { sentenceBottom: box(".web-sentence").bottom, headingBottom: box(".screen-heading").bottom, cardTop: box(".choice-card").top, scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth };
  });
  // The sentence stays inside the heading block and the first card follows it closely; a tall empty band under the text would push the card far down.
  expect(layout.sentenceBottom).toBeLessThanOrEqual(layout.headingBottom + 1);
  expect(layout.cardTop - layout.sentenceBottom).toBeLessThan(60);
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
  expect(errors).toEqual([]);
});
