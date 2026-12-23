import { test, expect, type Page } from "@playwright/test";

// Regression checks from the 1.0.0 audit of the install flow (Welcome to
// Ready). Each test names the fault it guards. States no scene shows are
// reached by patching the fixture state before it renders (src/main.tsx).
async function openScene(page: Page, scene: string, patch?: string) {
  if (patch) await page.addInitScript(`window.__HOI4_FIXTURE_PATCH__ = ${patch};`);
  await page.goto(`/?screenshot=${scene}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#screen-title")).toBeVisible();
}

const CONFLICTS = `(f) => ({ screen: "conflict", plan: { ...f.plan, conflicts: [{ id: "c1", path: "CLAUDE.md", options: ["keep", "replace", "merge", "rename", "skip"], selected: null }] } })`;

test("Git: the remote fields sit under the push choice and a missing URL says why Next is off", async ({ page }) => {
  await openScene(page, "git", `(f) => ({ gitOnlineAction: "none", gitRemoteUrl: "" })`);
  await expect(page.getByText("Remote settings", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Remote URL")).toHaveCount(0);
  await page.getByRole("radio", { name: /Push to an existing remote/ }).check();
  await expect(page.getByLabel("Remote URL")).toBeVisible();
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await expect(page.locator(".footer-note")).toContainText("Enter the remote name and URL");
  await page.getByLabel("Remote URL").fill("https://github.com/owner/repo.git");
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeEnabled();
  await expect(page.locator(".footer-note")).not.toContainText("Enter the remote");
});

test("API keys stay hidden until Show is chosen, and the field says what to paste", async ({ page }) => {
  await openScene(page, "welcome");
  await page.locator("button.setup-mode-tile").filter({ hasText: "API key" }).click();
  await page.getByLabel("AI provider").selectOption("claude");
  const key = page.getByLabel(/API key$/).first();
  await expect(key).toHaveAttribute("type", "password");
  await expect(key).toHaveAttribute("placeholder", /Paste your key/);
  await key.fill("sk-test-value");
  await page.getByRole("button", { name: "Show key" }).click();
  await expect(key).toHaveAttribute("type", "text");
  await expect(page.getByRole("button", { name: "Hide key" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Hide key" }).click();
  await expect(key).toHaveAttribute("type", "password");
});

test("the image backend key field offers Show beside Store", async ({ page }) => {
  await openScene(page, "image-generation");
  await page.getByRole("radio", { name: /^OpenAI/ }).check();
  const key = page.getByLabel("OpenAI API key");
  await expect(key).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show key" }).click();
  await expect(key).toHaveAttribute("type", "text");
});

test("Resolve file conflicts: the disabled Review changes button says what to do", async ({ page }) => {
  await openScene(page, "dry-run", CONFLICTS);
  await expect(page.locator("#screen-title")).toHaveText("Resolve file conflicts");
  await expect(page.getByRole("button", { name: "Review changes", exact: true })).toBeDisabled();
  await expect(page.locator(".footer-note")).toContainText("Choose what to do with each changed file");
});

test("the heading label above each title is the sidebar step it belongs to", async ({ page }) => {
  // Home is the start, not a step: its eyebrow names the app and no step is active.
  await openScene(page, "welcome");
  await expect(page.locator(".screen-heading .eyebrow")).toHaveText("HOI4 Agentic Setup");
  await expect(page.locator(".phase-item.active")).toHaveCount(0);
  for (const [scene, label] of [["workflows", "Workflows"], ["dry-run", "Install"], ["ready", "Ready"], ["git", "Git"], ["components", "Components"], ["image-generation", "Components"]]) {
    await openScene(page, scene);
    await expect(page.locator(".screen-heading .eyebrow")).toHaveText(label);
    await expect(page.locator(".phase-item.active")).toContainText(label);
  }
});

test("the sidebar link names the project, not the app a second time", async ({ page }) => {
  await openScene(page, "welcome");
  await expect(page.locator(".brand-name")).toHaveText("HOI4 Agentic Setup");
  await expect(page.locator(".rail-repo")).toContainText("Project on GitHub");
  await expect(page.locator(".rail-repo")).not.toContainText("HOI4 Agentic Setup");
});

test("the free assistant is ready, so Continue and the first Next are not blocked", async ({ page }) => {
  await openScene(page, "welcome");
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeEnabled();
  // Continue sits in the fixed footer, as on every step, with one short line beside it.
  await expect(page.locator(".footer-note")).toHaveText("Choose Continue to begin.");
  await expect(page.locator(".footer-bar").getByRole("button", { name: "Continue", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Manage an existing project" })).toHaveClass(/button/);
  await openScene(page, "components");
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeEnabled();
});

test("the free-model privacy note is readable (13px, not dim grey)", async ({ page }) => {
  await openScene(page, "welcome");
  const note = page.getByText(/Free models may keep what you send/);
  expect(await note.evaluate((element) => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(13);
});

test("Describe the mod: empty fields say what to type, and the box leaves room for the text below it", async ({ page }) => {
  await openScene(page, "description", `(f) => ({ description: "", identity: { ...f.identity, displayName: "" } })`);
  await expect(page.getByLabel("Mod name")).toHaveAttribute("placeholder", /Atlantis Rising/);
  await expect(page.getByLabel("Mod description")).toHaveAttribute("placeholder", /few sentences/);
  const box = await page.getByLabel("Mod description").boundingBox();
  expect(box!.height).toBeLessThan(200);
});

test("Project identity: a path problem is inset in the card, says why the button is off, and the summary uses the editor's words", async ({ page }) => {
  await openScene(page, "identity", `(f) => ({ projectPathStatus: "collision", projectPathMessage: "A folder named atlantis_rising already exists here." })`);
  const callout = page.locator(".identity-summary > p.callout");
  await expect(callout).toBeVisible();
  const [panelBox, calloutBox] = await Promise.all([page.locator(".identity-summary").boundingBox(), callout.boundingBox()]);
  expect(calloutBox!.x - panelBox!.x).toBeGreaterThanOrEqual(14);
  expect(panelBox!.x + panelBox!.width - (calloutBox!.x + calloutBox!.width)).toBeGreaterThanOrEqual(14);
  await expect(page.locator(".footer-note")).toContainText("Choose another location or name");
  const facts = page.locator(".identity-summary-facts");
  await expect(facts.getByText("Project ID", { exact: true })).toBeVisible();
  await expect(facts.getByText("Descriptor tags", { exact: true })).toBeVisible();
  // The prefix and the namespace are the same value here, so it is said once.
  await expect(facts.locator("div").filter({ hasText: "Script prefix and namespace" }).locator("dd")).toHaveText("atr");
});

test("Edit details: no repeated confidence figures, a roomy description box, and the advanced fields use the full width", async ({ page }) => {
  await openScene(page, "identity");
  await page.locator("details.identity-edit > summary").click();
  await expect(page.getByText(/% confidence/)).toHaveCount(0);
  await expect(page.getByText("Review required")).toHaveCount(0);
  const description = page.locator("textarea.proposal-editor");
  expect((await description.boundingBox())!.height).toBeGreaterThanOrEqual(90);
  const summary = page.locator("summary", { hasText: "Advanced project metadata" });
  const panel = summary.locator("xpath=ancestor::section[contains(@class,'form-panel')][1]");
  expect((await summary.boundingBox())!.width).toBeGreaterThan((await panel.boundingBox())!.width * 0.6);
});

test("Image generation: its own step, the picture services shown open with no meaningless initials", async ({ page }) => {
  await openScene(page, "image-generation");
  await expect(page.locator("#screen-title")).toHaveText("Image generation");
  await expect(page.locator("main details")).toHaveCount(0);
  await expect(page.locator(".image-backend-mark")).toHaveCount(0);
  const services = page.getByRole("radiogroup", { name: "Picture service" }).getByRole("radio");
  await expect(services).toHaveCount(5);
  for (const service of await services.all()) await expect(service).toBeVisible();
  // The coding clients page no longer carries the picture choice.
  await openScene(page, "environments");
  await expect(page.getByRole("checkbox", { name: /Install hoi4-imagegen/ })).toHaveCount(0);
  await expect(page.getByRole("radiogroup", { name: "Picture service" })).toHaveCount(0);
});

test("Shared disclosure arrow: one chevron on every fold-out that turns when open", async ({ page }) => {
  await openScene(page, "identity");
  const summary = page.locator("details.identity-edit > summary");
  // The one shared disclosure arrow (src/styles.css): the chevron of the icon family, a mask on ::before in the text color, that turns when open.
  const arrow = () => summary.evaluate((element) => {
    const style = getComputedStyle(element, "::before");
    return { content: style.content, width: style.width, height: style.height, mask: style.maskImage || style.webkitMaskImage, painted: style.backgroundColor === getComputedStyle(element).color, transform: style.transform };
  });
  const closed = await arrow();
  expect(closed.content).toBe('""');
  expect(closed.width).toBe("20px");
  expect(closed.height).toBe("20px");
  expect(closed.mask).toMatch(/^url\("data:image\/svg\+xml/);
  expect(closed.painted).toBe(true);
  expect(closed.transform).toBe("none");
  await summary.click();
  const opened = await arrow();
  // A quarter turn: the arrow points down.
  const turn = opened.transform.match(/^matrix\(([^)]+)\)$/)![1].split(",").map(Number);
  expect(Math.round(Math.atan2(turn[1], turn[0]) * 180 / Math.PI)).toBe(90);
});

test("Optional workflows: portrait providers are described in plain words", async ({ page }) => {
  await openScene(page, "workflows");
  await expect(page.getByText("Runs on this computer with your own ComfyUI and models")).toBeVisible();
  await expect(page.getByText(/Comfy Cloud|Comfy's cloud/)).toHaveCount(0);
  await expect(page.getByText(/provider-owned|loopback/)).toHaveCount(0);
});

test("Git: the approval tag is information, not a warning", async ({ page }) => {
  await openScene(page, "git");
  const tag = page.locator(".online-git-choices .status", { hasText: "Asks you first" });
  await expect(tag).toHaveClass(/status-info/);
});

test("Review changes: one kind of status per row, no label that repeats the title, and a missing Node.js stops Start", async ({ page }) => {
  await openScene(page, "dry-run");
  await expect(page.locator(".screen-heading .status")).toHaveCount(0);
  expect(await page.locator(".change-row .status").count()).toBeGreaterThanOrEqual(3);
  await expect(page.getByRole("button", { name: "Start installation" })).toBeEnabled();
  await openScene(page, "dry-run", `(f) => ({ setupRequirements: { planId: f.plan.plan_id, items: [{ id: "node.hoi4_agent_tools", label: "Node.js for HOI4 Agent Tools", status: "missing", detail: "Node.js is not installed." }] } })`);
  await expect(page.getByRole("button", { name: "Start installation" })).toBeDisabled();
  await expect(page.locator(".footer-note")).toContainText("go Back and turn off HOI4 Agent Tools");
});

const INSTALLING = `(f) => { const ids = ["preflight","repository source resolution","selective download","checksum verification","dry-run review","backup","staging","validation","apply","post-install checks","readiness report","rollback record"]; return { screen: "install", installProgress: 0, transaction: { schema_version: "1.0.0", transaction_id: "t1", transaction_kind: "installation", project_id: "atlantis_rising", project_root: f.identity.projectRoot, state: "applying", created_at: new Date(Date.now() - 90000).toISOString(), updated_at: new Date().toISOString(), last_checkpoint: "apply", stages: ids.map((id, i) => ({ id, status: i < 10 ? "complete" : i === 10 ? "active" : "pending" })), operations: [], recovery: { resume_allowed: true, rollback_allowed: false, discard_staging_allowed: true, project_apply_started: true, recommended_action: "resume" } } }; }`;

test("Installing: the running step is scrolled into view above the footer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  await openScene(page, "dry-run", INSTALLING);
  const active = page.locator(".timeline-row.active");
  await expect(active).toBeVisible();
  await expect.poll(async () => {
    const [row, footer] = await Promise.all([active.boundingBox(), page.locator(".footer-bar").boundingBox()]);
    return row!.y + row!.height <= footer!.y + 1;
  }).toBe(true);
});

test("Ready: distinct headings, no repeated \"ready\", and Close, not Finish", async ({ page }) => {
  await openScene(page, "ready");
  await expect(page.getByRole("heading", { name: "Setup complete" })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: /^Start building / })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: /\bready\b/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Close", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Finish" })).toHaveCount(0);
  await expect(page.getByText("Congratulations")).toHaveCount(0);
});

test("Components: the parts list is the step, visible without opening anything", async ({ page }) => {
  await openScene(page, "components");
  const list = page.getByRole("region", { name: "Parts" });
  await expect(list).toBeVisible();
  await expect(list.getByText(/^\d+ of \d+ parts selected$/)).toBeVisible();
  const rows = list.locator("button.component-row");
  expect(await rows.count()).toBeGreaterThanOrEqual(5);
  for (const row of await rows.all()) {
    await expect(row).toBeVisible();
    expect(await row.evaluate((element) => element.closest("details") === null)).toBe(true);
  }
  // A part the setup recommends says so on its own row; no run-on summary line, no second box.
  await expect(list.locator("button.component-row", { hasText: "Recommended" }).first()).toBeVisible();
  await expect(page.getByText("Customize parts")).toHaveCount(0);
  await expect(page.getByText("Setup assistant recommendations")).toHaveCount(0);
  await expect(page.locator(".component-summary-list")).toHaveCount(0);
});

test("Optional workflows: the report choices share the workflows column and switch rows", async ({ page }) => {
  await openScene(page, "workflows");
  const cards = page.locator(".workflows-step > .panel");
  await expect(cards).toHaveCount(2);
  const [workflowsCard, reportsCard] = await Promise.all([cards.nth(0).boundingBox(), cards.nth(1).boundingBox()]);
  // Same column: the same left edge and width as the workflows card.
  expect(Math.abs(reportsCard!.x - workflowsCard!.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(reportsCard!.width - workflowsCard!.width)).toBeLessThanOrEqual(1);
  const workflowSwitch = await page.locator(".workflows-step .toggle-row .toggle").first().boundingBox();
  for (const name of ["Report tool faults", "Help improve these tools"]) {
    const box = page.getByRole("checkbox", { name });
    await expect(box).toBeChecked();
    const control = (await box.boundingBox())!;
    const title = (await page.locator(".consent-row strong", { hasText: name }).boundingBox())!;
    // The switch sits on the right like the workflow switches, level with its title.
    expect(Math.abs(control.x + control.width - (workflowSwitch!.x + workflowSwitch!.width))).toBeLessThanOrEqual(3);
    expect(Math.abs(control.y + control.height / 2 - (title.y + title.height / 2))).toBeLessThanOrEqual(6);
  }
  // Every workflow switch stays on its row's first line, to the right of the text, however long the text is.
  for (const row of await page.locator(".workflows-step .toggle-row").all()) {
    const [rowBox, copy, toggle] = await Promise.all([row.boundingBox(), row.locator(".toggle-copy").boundingBox(), row.locator(".toggle").boundingBox()]);
    expect(toggle!.x).toBeGreaterThan(copy!.x + copy!.width - 1);
    expect(toggle!.y - rowBox!.y).toBeLessThan(40);
  }
  // The privacy paragraph is short lines, not one block.
  expect(await page.locator(".usage-paragraph .usage-line").count()).toBeGreaterThanOrEqual(4);
});

test("Git: the branch and first-commit fields show without a fold-out", async ({ page }) => {
  await openScene(page, "git");
  await expect(page.getByLabel("Default branch")).toBeVisible();
  await expect(page.getByLabel("Initial commit")).toBeVisible();
  await expect(page.getByText("Branch and first commit")).toHaveCount(0);
});

test("Settings, About: a link styled as a button is the same height as the buttons beside it", async ({ page }) => {
  // Settings, About has both kinds beside each other: links out and a button that opens the licences.
  await openScene(page, "welcome");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "About", exact: true }).or(page.getByRole("tab", { name: "About", exact: true })).click();
  const heights = await page.evaluate(() => ({
    link: document.querySelector(".setting-row a.button, a.button")!.getBoundingClientRect().height,
    buttons: Array.from(document.querySelector("a.button")!.closest("section, .settings-content, main, body")!.querySelectorAll("button.button")).map((button) => button.getBoundingClientRect().height),
  }));
  expect(heights.link).toBeGreaterThan(0);
  for (const height of heights.buttons) expect(Math.abs(height - heights.link)).toBeLessThanOrEqual(0.5);
});

test("Git: a radio in a two-line choice sits on the first line of its label", async ({ page }) => {
  await openScene(page, "git");
  const offsets = await page.evaluate(() => Array.from(document.querySelectorAll(".radio-row")).map((row) => {
    const input = row.querySelector("input[type=radio]")!.getBoundingClientRect();
    const first = row.querySelector("strong")!.getBoundingClientRect();
    return Math.abs((input.top + input.height / 2) - (first.top + first.height / 2));
  }));
  expect(offsets.length).toBeGreaterThan(0);
  // 2px: the line box height of the label follows the platform font's metrics (measured 0 on Windows, 1.5 on the Linux CI font).
  for (const offset of offsets) expect(offset).toBeLessThanOrEqual(2);
});

test("Empty review state: the button row keeps the panel inset instead of touching the border", async ({ page }) => {
  await page.addInitScript(`window.__HOI4_FIXTURE_SCAN__ = { complete: true, findings: [] };`);
  await openScene(page, "existing", `(f) => ({ recoveryEntry: false, screen: "findings", codexAnalysis: null, codexAnalysisRecord: null })`);
  const panel = page.locator(".panel.empty-state");
  const [panelBox, buttonBox] = await Promise.all([panel.boundingBox(), panel.locator(".button-row button").boundingBox()]);
  expect(buttonBox!.x - panelBox!.x).toBeGreaterThanOrEqual(17);
});

test("Components: the source note uses the same inset as the panel title", async ({ page }) => {
  await openScene(page, "components");
  const [titleX, sourceX] = await page.evaluate(() => {
    const title = document.querySelector(".panel .panel-title")!;
    const source = document.querySelector(".panel > p.component-source")!;
    const textX = (element: Element) => element.getBoundingClientRect().left + parseFloat(getComputedStyle(element).paddingLeft);
    return [textX(title), textX(source)];
  });
  expect(Math.abs(sourceX - titleX)).toBeLessThanOrEqual(1);
});

test("Resolve conflicts: choice cards keep one height when they wrap", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 });
  await openScene(page, "dry-run", CONFLICTS);
  const heights = await page.evaluate(() => Array.from(document.querySelectorAll(".conflict-choice")).map((choice) => Math.round(choice.getBoundingClientRect().height * 10) / 10));
  expect(heights.length).toBeGreaterThan(1);
  for (const height of heights) expect(Math.abs(height - heights[0])).toBeLessThanOrEqual(0.5);
});
