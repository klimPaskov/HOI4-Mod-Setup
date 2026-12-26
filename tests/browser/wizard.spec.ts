import { test, expect } from "@playwright/test";
import { DOCUMENTATION_SCENARIOS } from "../../src/documentation-scenarios";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";

// The Setup assistant card shows its provider select in the account and API-key modes.
async function openAssistant(page: Page) {
  if ((await page.getByLabel("AI provider").count()) === 0) await page.locator("button.setup-mode-tile").filter({ hasText: "API key" }).click();
}

const screenshotNames: Record<string, string> = {
  welcome: "01-welcome.jpg", description: "02-description.png", identity: "03-identity.png",
  components: "04-components.png", workflows: "05-integrations.png", mcp: "06-mcp-credentials.png",
  git: "07-git.png", ready: "08-ready.png", "dry-run": "09-dry-run.png",
  provider: "10-provider-selection.png", existing: "11-existing-project.png", maintenance: "12-maintenance.png",
  recovery: "14-recovery.png", environments: "15-coding-environments.png",
  "image-generation": "16-image-generation.png",
  "live-testing": "17-live-testing.png",
};

// Browser coverage uses synthetic, development-only state. Native commands,
// filesystem mutation and provider authentication are covered separately.
for (const scenario of DOCUMENTATION_SCENARIOS) {
  test(`${scenario} renders without runtime errors or horizontal overflow`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`/?screenshot=${scenario}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#screen-title")).toBeVisible();
    await expect(page.locator("#screen-title")).not.toBeEmpty();
    await page.screenshot({ path: testInfo.outputPath(`${scenario}.png`), fullPage: true });
    if (process.env.HOI4_UPDATE_SCREENSHOTS === "1") {
      await page.screenshot({ path: resolve("docs/screenshots", screenshotNames[scenario]), fullPage: false });
    }
    for (const width of [1280, 640]) {
      await page.setViewportSize({ width, height: 960 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await expect(page.locator("#screen-title")).toBeVisible();
    }
    expect(errors).toEqual([]);
  });
}

test("every setup uses an AI provider; there is no manual setup choice", async ({ page }) => {
  await page.goto("/?screenshot=welcome");
  await openAssistant(page);
  const providers = page.getByLabel("AI provider").locator("option");
  await expect(providers.first()).toBeAttached();
  await expect(page.getByLabel("AI provider").locator('option[value="none"]')).toHaveCount(0);
  await expect(providers.filter({ hasText: /no setup assistant/i })).toHaveCount(0);
});

test("existing-project management remains available while signed out", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Manage an existing project", exact: true }).click();
  await expect(page.getByLabel("Project folder", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Browse project folder", exact: true })).toBeEnabled();
});

test("the assistant card offers its three modes, and the free mode needs no choice", async ({ page }) => {
  await page.goto("/?screenshot=welcome");
  await expect(page.getByRole("group", { name: "Setup assistant mode" }).getByRole("button")).toHaveCount(3);
  const free = page.locator("button.setup-mode-tile").filter({ hasText: "Free model" });
  await free.click();
  await expect(free).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("AI provider")).toHaveCount(0);
  await expect(page.getByText("No account or key is needed. The free model is ready; it may be rate limited.")).toBeVisible();
  await page.getByText("How this works", { exact: true }).click();
  await expect(page.getByText(/Free models may keep what you send/)).toBeVisible();
  await page.locator("button.setup-mode-tile").filter({ hasText: "API key" }).click();
  await expect(page.getByLabel("AI provider")).toBeVisible();
});

test("Claude offers the verified catalog with Haiku 5.5 as its default model", async ({ page }) => {
  await page.goto("/?screenshot=welcome");
  await openAssistant(page);
  await page.getByLabel("AI provider").selectOption("claude_account");
  await page.locator("details.setup-provider-advanced > summary").click();
  await expect(page.getByRole("combobox", { name: "Model", exact: true })).toHaveValue("claude-haiku-5-5");
  await expect(page.getByRole("combobox", { name: "Model", exact: true }).locator("option")).toHaveCount(15);
  await page.getByRole("combobox", { name: "Model", exact: true }).selectOption("claude-sonnet-5-6");
  await expect(page.getByRole("combobox", { name: "Reasoning effort" })).toHaveValue("medium");
});

for (const [id, label, signIn] of [["gemini_account", "Gemini", "Sign in with Google"], ["grok_account", "Grok", "Sign in with xAI"]]) {
  test(`${label} account choice exposes sign-in without an API-key field`, async ({ page }) => {
    await page.goto("/?screenshot=welcome");
    await openAssistant(page);
    await page.getByLabel("AI provider").selectOption(id);
    await expect(page.getByRole("group", { name: `${label} account access` })).toBeVisible();
    await expect(page.getByRole("button", { name: signIn, exact: true })).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    await page.setViewportSize({ width: 640, height: 960 });
    await expect(page.getByRole("button", { name: signIn, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test("each coding client is listed once and any ticked client can be the main one", async ({ page }) => {
  await page.goto("/?screenshot=environments");
  const clients = page.getByRole("group", { name: "Coding clients" }).getByRole("checkbox");
  await expect(clients).toHaveCount(5);
  await expect(page.getByRole("group", { name: "Coding clients" }).getByRole("radio")).toHaveCount(0);
  for (let index = 0; index < 5; index += 1) await clients.nth(index).check();
  const main = page.getByRole("combobox", { name: "Main client" });
  await expect(main.locator("option")).toHaveCount(5);
  for (const value of await main.locator("option").evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))) {
    await main.selectOption(value);
    await expect(main).toHaveValue(value);
    await expect(clients).toHaveCount(5);
  }
  await clients.first().focus();
  await page.keyboard.press("Space");
  await expect(clients.first()).not.toBeChecked();
});

test("image-generation is its own step: one checkbox, with every picture service shown open", async ({ page }) => {
  await page.goto("/?screenshot=image-generation");
  await expect(page.getByRole("heading", { name: "Image generation" })).toBeVisible();
  const install = page.getByRole("checkbox", { name: /Install hoi4-imagegen/ });
  await expect(install).toBeChecked();
  const backends = page.getByRole("checkbox", { name: /ChatGPT sign-in|^OpenAI|^Gemini|^fal\.ai|^ComfyUI/ });
  // The picture service is this step's own choice: shown, with nothing to open first.
  await expect(page.locator("main details")).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Picture services" })).toBeVisible();
  await expect(backends).toHaveCount(5);
  for (const backend of await backends.all()) await expect(backend).toBeVisible();
  await expect(backends.first()).toBeChecked();
  await expect(page.getByText("Transparent images")).toBeVisible();
  await page.getByRole("checkbox", { name: /^OpenAI/ }).check();
  await expect(page.getByLabel("OpenAI API key")).toBeVisible();
  await expect(backends.first()).toBeChecked();
  await install.uncheck();
  await expect(backends).toHaveCount(0);
});

test("maintenance repair sends the changed image backend in its reviewed plan request", async ({ page }) => {
  await page.addInitScript(() => {
    const calls: Array<{ command: string; args: Record<string, unknown> }> = [];
    (window as unknown as Record<string, unknown>).__HOI4_TEST_COMMANDS__ = calls;
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
      invoke: async (command: string, args: Record<string, unknown>) => {
        calls.push({ command, args });
        if (command === "scan_project") return { scan_id: "maintenance-scan", project_root: args.root, findings: [], conflicts: [], partial: false, cancelled: false, limits_hit: [], completed_at: "2026-10-14T00:00:00Z" };
        if (command === "build_maintenance_plan") throw "captured by browser test";
        return null;
      },
    };
  });
  await page.goto("/?screenshot=maintenance");
  await page.getByRole("button", { name: /Add or remove parts/ }).click();
  const openAi = page.getByRole("checkbox", { name: /^OpenAI/ });
  await openAi.check();
  await expect(openAi).toBeChecked();

  await page.getByRole("button", { name: "Review changes" }).click();
  await expect(page.getByRole("alert")).toContainText("captured by browser test");

  const call = await page.evaluate(() =>
    (window as unknown as { __HOI4_TEST_COMMANDS__: Array<{ command: string; args: Record<string, unknown> }> })
      .__HOI4_TEST_COMMANDS__
      .find((entry) => entry.command === "build_maintenance_plan"),
  );
  expect(call?.args.mode).toBe("repair");
  const order = await page.evaluate(() => (window as unknown as { __HOI4_TEST_COMMANDS__: Array<{ command: string }> }).__HOI4_TEST_COMMANDS__.map((entry) => entry.command));
  expect(order.indexOf("scan_project")).toBeLessThan(order.indexOf("build_maintenance_plan"));
  expect(call?.args.imageGeneration).toMatchObject({
    primary_provider: "hoi4_imagegen",
    additional_providers: [],
    route_settings: { hoi4_imagegen: { backend: "chatgpt_login", also: "openai" } },
  });
});

test("pre-apply recovery presents details and safe choices", async ({ page }) => {
  await page.goto("/?screenshot=recovery");
  await expect(page.locator("#screen-title")).toBeVisible();
  // The plain sentence is visible without opening Details; the raw record stays under Show details, said once.
  const raw = page.getByText("Launcher descriptor path did not match the selected project root.", { exact: true });
  await expect(page.getByText("What stopped setup", { exact: true })).toBeVisible();
  await expect(page.locator(".recovery-cause")).toHaveText(/Setup stopped because the project folder no longer matches/);
  await expect(raw).toHaveCount(1);
  await page.getByText("Show details", { exact: true }).click();
  await expect(raw).toBeVisible();
  await expect(raw).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
});


test("live testing follows workflows and disabling it advances past it", async ({ page }) => {
  await page.goto("/?screenshot=workflows");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator("#screen-title")).toHaveText("Live testing");
  await page.getByRole("radio", { name: /^None/ }).check();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator("#screen-title")).not.toHaveText("Live testing");
});

test("the integrations review is skipped in both directions when nothing needs input", async ({ page }) => {
  await page.goto("/?screenshot=git");
  await expect(page.locator("#screen-title")).toHaveText("Choose Git setup");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.locator("#screen-title")).toHaveText("Optional workflows");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator("#screen-title")).toHaveText("Choose Git setup");
});

for (const platform of ["windows", "macos", "linux"] as const) {
test(`maintenance sends the changed live testing provider on ${platform}`, async ({ page }) => {
  await page.addInitScript((selectedPlatform) => Object.defineProperty(navigator, "userAgent", { get: () => selectedPlatform === "macos" ? "Macintosh Mac OS X" : selectedPlatform === "linux" ? "X11; Linux x86_64" : "Windows NT 10.0" }), platform);
  await page.addInitScript(() => {
    const calls: Array<{ command: string; args: Record<string, unknown> }> = [];
    (window as unknown as Record<string, unknown>).__HOI4_TEST_COMMANDS__ = calls;
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = { invoke: async (command: string, args: Record<string, unknown>) => { calls.push({ command, args }); if (command === "scan_project") return { scan_id: "maintenance-scan", project_root: args.root, findings: [], conflicts: [], partial: false, cancelled: false, limits_hit: [], completed_at: "2026-10-14T00:00:00Z" }; if (command === "build_maintenance_plan") throw "captured live testing request"; return null; } };
  });
  await page.goto("/?screenshot=maintenance");
  await page.getByRole("button", { name: /Add or remove parts/ }).click();
  const liveProviders = page.getByRole("radiogroup", { name: "Live testing provider" });
  await expect(liveProviders.getByRole("radio")).toHaveCount(2);
  if (platform === "windows") {
    await liveProviders.getByRole("radio", { name: /HOI4 Live Tools/ }).check();
  } else {
    // The source lists HOI4 Live Tools for Windows only.
    await expect(liveProviders.getByRole("radio", { name: /HOI4 Live Tools/ })).toBeDisabled();
  }
  await page.getByRole("button", { name: "Review changes" }).click();
  await expect(page.getByRole("alert")).toContainText("captured live testing request");
  const call = await page.evaluate(() => (window as unknown as { __HOI4_TEST_COMMANDS__: Array<{ command: string; args: Record<string, unknown> }> }).__HOI4_TEST_COMMANDS__.find((entry) => entry.command === "build_maintenance_plan"));
  expect(call?.args.liveTesting).toEqual({ provider: platform === "windows" ? "hoi4_live_tools" : "none" });
});
}

test("the live testing step offers HOI4 Live Tools and Off only", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (X11; Linux x86_64)" }));
  await page.goto("/?screenshot=live-testing");
  await expect(page.getByRole("radio")).toHaveCount(2);
  await expect(page.getByRole("radio", { name: /^None/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /HOI4 Live Tools/ })).toBeDisabled();
  await page.screenshot({ path: "artifacts/linux-live-testing.png" });
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeEnabled();
});

test("Windows can choose HOI4 Live Tools with the keyboard", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }));
  await page.goto("/?screenshot=live-testing");
  const liveTools = page.getByRole("radio", { name: /HOI4 Live Tools/ });
  await expect(liveTools).toBeEnabled();
  await expect(page.getByRole("radio", { name: /^None/ })).toBeChecked();
  await liveTools.focus();
  await page.keyboard.press("Space");
  await expect(liveTools).toBeChecked();
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeEnabled();
});

test("macOS disables HOI4 Live Tools when the source lists it for Windows only", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)" }));
  await page.goto("/?screenshot=live-testing");
  await expect(page.getByRole("radio", { name: /HOI4 Live Tools/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeEnabled();
});

test("the change review shows only the counts that apply", async ({ page }) => {
  await page.goto("/?screenshot=dry-run");
  // The fixture plan only creates files, which the plan summary already counts, so no tiles show.
  await expect(page.getByRole("heading", { name: "Plan summary" })).toBeVisible();
  await expect(page.locator(".metric-grid")).toHaveCount(0);
  await expect(page.getByText("10 files · 5 folders")).toBeVisible();
});

test("Ready offers one main action and a Close button", async ({ page }) => {
  await page.goto("/?screenshot=ready");
  await expect(page.locator(".button.primary")).toHaveCount(1);
  await expect(page.locator(".button.primary")).toHaveText(/^Open in \S.*$/);
  // The arrow that says "leaves this window" is an icon of the button, not a letter of its name.
  await expect(page.locator(".button.primary svg")).toHaveCount(1);
  await expect(page.locator(".button.primary svg")).toBeVisible();
  await expect(page.getByRole("button", { name: "Update and repair", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Close", exact: true })).toBeVisible();
});
