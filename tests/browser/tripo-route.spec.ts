import { test, expect, type Page } from "@playwright/test";

// The Tripo route sub-step under the 3D toggle, the sign-in block on the
// Ready screen, and the route choice in Update and repair. The fixture
// build has no desktop bridge, so the Ready and Update tests answer the
// Tripo check from a fake bridge with recorded list results.
// Set HOI4_TRIPO_CAPTURES to a folder to also write full-page captures.
const CAPTURES = process.env.HOI4_TRIPO_CAPTURES;

async function capture(page: Page, name: string) {
  if (!CAPTURES) return;
  await page.setViewportSize({ width: 1280, height: 820 });
  const extra = await page.evaluate(() => {
    const scroll = document.querySelector(".content-scroll");
    return scroll ? scroll.scrollHeight - scroll.clientHeight : 0;
  });
  await page.setViewportSize({ width: 1280, height: 820 + Math.max(0, extra) });
  await page.screenshot({ path: `${CAPTURES}/${name}`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 820 });
}

async function openScene(page: Page, scene: string, patch: string) {
  await page.addInitScript(`window.__HOI4_FIXTURE_PATCH__ = ${patch};`);
  await page.goto(`/?screenshot=${scene}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#screen-title")).toBeVisible();
}

// A fake desktop bridge whose Tripo check answers from a queue.
async function fakeBridge(page: Page, answers: unknown[]) {
  await page.addInitScript((queue) => {
    const pending = [...queue];
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
      invoke: async (command: string) => {
        if (command === "tripo_mcp_check") return pending.shift() ?? null;
        if (command === "tripo_mcp_status") return ["claude_code", "codex"];
        return null;
      },
    };
  }, answers);
}

const reachable = { reachable: true, detail: "Tripo's server answered and asks for sign-in, as expected." };
const beforeSignIn = {
  reachability: reachable,
  clients: [
    { clientId: "claude_code", state: "needs_authentication", detail: "Not signed in to Tripo yet. Do this, then press Check again:" },
    { clientId: "codex", state: "needs_authentication", detail: "Not signed in to Tripo yet. Do this, then press Check again:" },
    { clientId: "cursor", state: "manual", detail: "Setup cannot ask this client. Sign in with the line above, then tick I signed in." },
  ],
};
const afterSignIn = {
  reachability: reachable,
  clients: [
    { clientId: "claude_code", state: "connected", detail: "Connected." },
    { clientId: "codex", state: "connected", detail: "Connected." },
    { clientId: "cursor", state: "manual", detail: "Setup cannot ask this client. Sign in with the line above, then tick I signed in." },
  ],
};
const clients = `primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: ["codex", "cursor"]`;
// The fixture is the published kit manifest. These tests are about the MCP route, so they use a kit that ships it.
const kitWithRoute = `manifestPreview: f.manifestPreview && { ...f.manifestPreview, components: f.manifestPreview.components.map((c) => c.id === "workflow.3d" ? { ...c, expected_files: [...c.expected_files, { path: ".tools/3d_pipeline/tripo/mcp_fetch.py" }] } : c) }`;

test("the Tripo MCP route is the default and says to sign in after the install", async ({ page }) => {
  await openScene(page, "workflows", `(f) => ({ meshSelected: true, ${clients}, tripoRoute: undefined, ${kitWithRoute} })`);
  const group = page.getByRole("group", { name: "How the agent reaches Tripo" });
  await expect(group).toBeVisible();
  await expect(group.getByRole("radio", { name: /Tripo MCP \(recommended\)/ })).toBeChecked();
  await expect(group.getByRole("radio", { name: /Tripo website/ })).not.toBeChecked();
  await expect(group.getByText("https://msapi.tripo3d.ai/mcp", { exact: true })).toBeVisible();
  await expect(group).toContainText("Measured on 5 December 2026, the Tripo MCP charged about two thirds of Tripo's listed prices.");
  const signIn = group.getByRole("list", { name: "Sign in to Tripo" });
  await expect(signIn.locator("li[data-client]")).toHaveCount(3);
  await expect(signIn.locator('li[data-client="claude_code"] .tripo-sign-in-line')).toHaveText("After the install, sign in to Tripo: open a terminal in the mod folder and run claude mcp login tripo. Your browser opens. Approve, then press Check on the last screen.");
  await expect(signIn.locator('li[data-client="codex"] code')).toHaveText("codex mcp login tripo");
  await expect(signIn).not.toContainText("Now sign in");
  // No Check before the install: there is no entry to sign in to yet.
  await expect(group.getByRole("button", { name: "Check" })).toHaveCount(0);
  // The technical notes stay folded until the user opens Details.
  const claudeDetails = signIn.locator('li[data-client="claude_code"] details');
  await expect(claudeDetails.getByText("Personal Tripo accounts only. Team accounts are not supported yet.")).toBeHidden();
  await capture(page, "new-workflows-full.png");
  await claudeDetails.locator("summary").click();
  await expect(claudeDetails.getByText("Personal Tripo accounts only. Team accounts are not supported yet.")).toBeVisible();
  await expect(claudeDetails).toContainText("Pending approval");

  await group.getByRole("radio", { name: /Tripo website/ }).check();
  await expect(group.getByRole("radio", { name: /Tripo website/ })).toBeChecked();
  await expect(group).toContainText("Setup writes no Tripo MCP entry");
  await expect(group).toContainText("Claude in Chrome, the Chrome extension that lets the agent use your browser. Before your first 3D task, sign in to tripo3d.ai in Chrome. Nothing else to set up here.");
  await expect(group.getByRole("list", { name: "Sign in to Tripo" })).toHaveCount(0);
  await capture(page, "new-workflows-website.png");
});

test("a client that cannot use the Tripo MCP falls to the website route with the reason", async ({ page }) => {
  await openScene(page, "workflows", `(f) => ({ meshSelected: true, primaryCodingEnvironment: "aider", additionalCodingEnvironments: [], ${kitWithRoute} })`);
  const group = page.getByRole("group", { name: "How the agent reaches Tripo" });
  await expect(group.getByRole("radio", { name: /Tripo MCP/ })).toBeDisabled();
  await expect(group.getByRole("radio", { name: /Tripo website/ })).toBeChecked();
  await expect(group.getByRole("list", { name: "Clients on the website route" })).toContainText("has no remote MCP sign-in");
});

test("the Ready screen signs in now: Check says not signed in yet, then Connected", async ({ page }) => {
  await fakeBridge(page, [beforeSignIn, afterSignIn]);
  // The 3D workflow is installed, so its readiness row passes.
  await openScene(page, "ready", `(f) => ({ meshSelected: true, selectedComponents: [...f.selectedComponents, "workflow.3d"], ${clients}, ${kitWithRoute}, readiness: { ...f.readiness, checks: f.readiness.checks.map((check) => check.id === "workflow.3d" ? { ...check, status: "pass", message: "Ready" } : check) } })`);
  // Tripo has its own readiness row, apart from the image sign-in.
  const block = page.getByRole("group", { name: "Tripo sign-in" });
  await expect(block).toBeVisible();
  await expect(block.locator(".check-row")).toContainText("Tripo sign-in");
  await expect(block.locator(".check-row")).toContainText("Sign-in needed");
  await expect(block).not.toContainText("ChatGPT");
  // Each line starts with the verb, and no line repeats a title.
  await expect(block.getByText(/sign in to Tripo:/i)).toHaveCount(0);
  const claude = block.locator('li[data-client="claude_code"]');
  // The Linux fixture shows the Open project terminal button, so the
  // terminal clients point at it.
  const terminalButton = await page.getByRole("button", { name: /Open project terminal/ }).count();
  await expect(claude.locator(".tripo-sign-in-line")).toHaveText(terminalButton
    ? "Press Open project terminal at the top of this screen, then paste: claude mcp login tripo. Your browser opens. Approve, then press Check."
    : "Open a terminal in the mod folder and run claude mcp login tripo. Your browser opens. Approve, then press Check.");
  await expect(block.locator('li[data-client="cursor"] .tripo-sign-in-line')).toHaveText(/^Open Cursor Settings/);
  // Only the client Setup cannot ask has a checkbox, and it has its own badge.
  await expect(block.getByRole("checkbox")).toHaveCount(1);
  const cursor = block.locator('li[data-client="cursor"]');
  await expect(cursor.getByRole("checkbox")).toHaveCount(1);
  await expect(cursor.locator(".tripo-client-head")).toContainText("You confirm this one");
  await expect(block.getByRole("button", { name: "Check" })).toHaveCount(1);
  await block.getByRole("button", { name: "Check" }).click();
  await expect(claude.locator(".tripo-client-head")).toContainText("Not signed in yet");
  await expect(block.getByRole("status")).toHaveText("Tripo's server can be reached. This does not mean you are signed in yet.");
  // The instruction is not printed again.
  await expect(claude.locator(".tripo-sign-in-line")).toHaveCount(1);
  await expect(claude).not.toContainText("Do this, then press Check again");
  await capture(page, "new-ready-tripo.png");
  await block.getByRole("button", { name: "Check" }).click();
  await expect(claude.locator(".tripo-client-head")).toContainText("Connected");
  await expect(claude).not.toContainText("Not signed in yet");
  await expect(claude).toContainText("Tripo is ready for Claude Code.");
  // The instruction folds into Details once connected.
  await expect(claude.locator(".tripo-sign-in-line")).toBeHidden();
  await expect(block.locator('li[data-client="codex"] .tripo-client-head')).toContainText("Connected");
  await expect(block.locator(".check-row")).toContainText("Connected");
  await expect(block.getByRole("status")).toHaveCount(0);
  await cursor.getByRole("checkbox").check();
  await expect(cursor.locator(".tripo-client-head")).toContainText("Confirmed");
  await capture(page, "new-ready-connected.png");
});

test("Update and repair shows the installed route and lets the user switch it", async ({ page }) => {
  await fakeBridge(page, [beforeSignIn]);
  await openScene(page, "maintenance", `(f) => ({ installedWorkflow3dState: "ready", meshSelected: true, ${clients}, ${kitWithRoute} })`);
  await page.getByRole("button", { name: /Add or remove parts/ }).click();
  const group = page.getByRole("group", { name: "How the agent reaches Tripo" });
  await expect(group).toBeVisible();
  await expect(group.getByRole("radio", { name: /Tripo MCP \(recommended\)/ })).toBeChecked();
  await expect(group.locator('li[data-client="claude_code"] .tripo-sign-in-line')).toHaveText(/^Open a terminal in the mod folder/);
  // Only the ticked clients are listed.
  await expect(group.locator("li[data-client]")).toHaveCount(3);
  await expect(group.locator('li[data-client="cursor"] .tripo-client-head')).toContainText("You confirm this one");
  await group.getByRole("button", { name: "Check" }).click();
  // The same per-client badges as on the Ready screen.
  await expect(group.locator('li[data-client="claude_code"] .tripo-client-head')).toContainText("Not signed in yet");
  await expect(group.locator('li[data-client="codex"] .tripo-client-head')).toContainText("Not signed in yet");
  await capture(page, "new-update-3d.png");
  await group.getByRole("radio", { name: /Tripo website/ }).check();
  await expect(group).toContainText("Update removes the tripo entry Setup added.");
  await expect(group).toContainText("Before your first 3D task, sign in to tripo3d.ai in Chrome. Nothing else to set up here.");
});

test("a kit without the Tripo MCP route gets the website route with a note", async ({ page }) => {
  await openScene(page, "workflows", `(f) => ({ meshSelected: true, ${clients}, tripoRoute: undefined, manifestPreview: f.manifestPreview && { ...f.manifestPreview, components: f.manifestPreview.components.map((c) => c.id === "workflow.3d" ? { ...c, expected_files: c.expected_files.filter((file) => file.path !== ".tools/3d_pipeline/tripo/mcp_fetch.py") } : c) } })`);
  const group = page.getByRole("group", { name: "How the agent reaches Tripo" });
  await expect(group.getByRole("radio", { name: /Tripo MCP/ })).toBeDisabled();
  await expect(group.getByRole("radio", { name: /Tripo website/ })).toBeChecked();
  await expect(group).toContainText("This version of the kit has only the website route.");
});
