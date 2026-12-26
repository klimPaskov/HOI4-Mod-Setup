import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { chromium, expect } from "@playwright/test";
import { assertWindowsInstallerRegistryIsClean, cleanupWindowsInstallerRegistry, resolveNativeSystemExecutable, resolveSystemPowerShellPath, uninstallKey, windowsRegistry } from "./windows_installer_registry.mjs";
import { assertAgentToolsProfiles, assertOriginals, assertProjectMcpServersWork,cleanAppEnvironment, cleanProcessEnvironment, downloadPublic, fileHash, githubJson, inside, inventoryDigest, requireHostedWindows, reviewedApplyLabel, actionTimings, createPhaseClock, sanitizeReport, setupPythonPath, snapshot, stageTimings, startPlannerFixture, stopOwnedSession, timingSummary, verifiedCandidate } from "./released_e2e_support.mjs";
import { configureHostedWebView } from "./released_e2e_windows.mjs";

requireHostedWindows();
const metadataToken = process.env.GITHUB_TOKEN;
for (const name of Object.keys(process.env)) {
  if (/TOKEN|SECRET|PASSWORD|CREDENTIAL|AUTHORIZATION|API.?KEY|^ACTIONS_|^ANTHROPIC_|^OPENAI_|^MESHY_|^CODEX_HOME$/i.test(name)) delete process.env[name];
}
const exec = promisify(execFile);
const repository = resolve(import.meta.dirname, "..");
const pins = JSON.parse(await readFile(join(repository, "tests/remote/released-app-pins.json"), "utf8"));
const candidateDirectory = process.env.HOI4_E2E_CANDIDATE_DIR;
const applicationKind = candidateDirectory ? "candidate" : "published";
if (candidateDirectory) {
  inside(repository, candidateDirectory);
  pins.app.version = JSON.parse(await readFile(join(repository, "package.json"), "utf8")).version;
  pins.app.commit = process.env.GITHUB_SHA;
}
let expectedSourceRevision = candidateDirectory ? pins.candidate.sourceRevision : pins.app.sourceRevision;
let sourceBranch = null;
// The kit's default branch moves while a scenario runs (a scenario takes about 25 minutes). A "latest" install
// must land on a commit that was the branch head at some time since the scenario started, which is the start
// commit or one of its descendants. The walk uses the reviewed single-commit route and follows first parents.
async function assertLatestSourceRevision(actual, label) {
  if (!candidateDirectory) return assert.equal(actual, expectedSourceRevision, label);
  const repository = "/repos/hoopsmc/Agentic-HOI4-Modding";
  const seen = new Set([expectedSourceRevision]);
  let sha = (await githubJson(`${repository}/commits/${encodeURIComponent(sourceBranch)}`, metadataToken)).sha;
  for (let hop = 0; hop < 60 && sha && !seen.has(sha); hop += 1) {
    seen.add(sha);
    sha = (await githubJson(`${repository}/commits/${sha}`, metadataToken)).parents?.[0]?.sha;
  }
  assert.ok(seen.has(actual), `${label}: ${actual} is not the head of the kit's default branch at any point since the scenario started at ${expectedSourceRevision}.`);
}
const scenario = process.argv[2];
assert.ok(["new", "kaiserreich", "recovery", "clients"].includes(scenario), "Unknown remote scenario.");
// The clients scenario creates a new mod like "new", then moves it to the
// pinned source revision that publishes the additional coding clients.
const fresh = scenario === "new" || scenario === "clients";
const clientSourceRevision = pins.clientPackages?.sourceRevision;
if (scenario === "clients") {
  assert.ok(candidateDirectory, "The clients scenario exercises a same-workflow candidate.");
  assert.match(clientSourceRevision ?? "", /^[0-9a-f]{40}$/, "Pin the source revision that publishes the client packages.");
}
const workRoot = await mkdtemp(join(process.env.RUNNER_TEMP, "hoi4-mod-setup-installer-e2e-"));
const installRoot = join(workRoot, "installed");
const profile = join(workRoot, "profile");
const mods = join(workRoot, "mods");
const output = resolve(repository, "test-results", `released-${scenario}`);
for (const path of [output, mods, ...["home", "config", "data", "temp", "blender"].map((part) => join(profile, part))]) await mkdir(path, { recursive: true });
const journalRoot = join(profile, "data", "HOI4 Mod Setup", "transactions");
const project = join(mods, fresh ? "remote_acceptance_mod" : "kaiserreich");
const result = { scenario, applicationKind, applicationVersion: pins.app.version, releaseSourceCommitFromPin: pins.app.commit, runner: process.env.RUNNER_OS,
  ai: "deterministic loopback HTTP fixture; real provider authentication and semantic quality are not tested",
  nativeIpc: `unmodified ${applicationKind} binary; no IPC mocks or application test hooks`, stages: [], screenshots: [], success: false };
const clock = createPhaseClock();
result.phases = clock.phases;
let app;
let browser;
let page;
let planner;
let executable;
let ownsRegistry = false;
let original = new Map();
let gitignoreText;
let failure;
let clearWebViewPolicy;

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const heading = () => page.locator("#screen-title");
async function waitUntil(check, milliseconds, label) {
  const deadline = Date.now() + milliseconds;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await pause(500);
  }
  throw new Error(`Timed out: ${label}`);
}
async function record(name) {
  result.stages.push({ name, at: new Date().toISOString(), heading: await heading().innerText() });
  await heading().scrollIntoViewIfNeeded();
  const file = `${String(result.stages.length).padStart(2, "0")}-${name.replace(/[^a-z0-9-]/gi, "-")}.png`;
  await page.screenshot({ path: join(output, file) });
  result.screenshots.push(file);
  console.log(`E2E ${scenario}: ${name}`);
}
const MANAGE_RESULT_TITLE = /^(Your mod is up to date|Updated to .+|Update complete|Repair complete|Reinstall complete|Components removed)$/;
async function next(name = "Next") { await page.getByRole("button", { name, exact: true }).click({ timeout: 180_000 }); }
// The first-run finish screen: "Setup complete" since 1.0.1, "Project ready" in earlier builds. Its hero is "Start building <name>" (earlier "<name> is ready").
const READY_TITLE = /^(Setup complete|Project ready)$/;
const READY_HERO = /^Start building .+$| is ready$/;
async function at(title) { await expect(heading()).toHaveText(title, { timeout: 180_000 }); }
async function freePort() {
  const server = createServer();
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const port = server.address().port;
  await new Promise((done) => server.close(done));
  return port;
}
async function launch(viewName) {
  const port = await freePort();
  const env = cleanAppEnvironment(profile, port, join(profile, viewName));
  assert.ok(!Object.keys(env).some((key) => /TOKEN|SECRET|PASSWORD|CREDENTIAL|^GH_|^GITHUB_|^ANTHROPIC_|^OPENAI_|^CODEX_HOME$/.test(key)));
  clearWebViewPolicy = await configureHostedWebView(env);
  app = spawn(executable, [], { cwd: workRoot, env, stdio: "ignore", windowsHide: true });
  await new Promise((done, reject) => { app.once("spawn", done); app.once("error", reject); });
  await waitUntil(async () => {
    if (app.exitCode !== null) throw new Error("Installed application exited before WebView2 was ready.");
    try { return (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) })).ok; } catch { return false; }
  }, 90_000, "published WebView2 CDP readiness");
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  page = await waitUntil(async () => browser.contexts().flatMap((context) => context.pages()).find((candidate) => /^https?:\/\/tauri\.localhost\/?/.test(candidate.url())), 30_000, "production Tauri page");
  page.setDefaultTimeout(30_000);
  page.on("pageerror", (error) => { result.pageErrors ??= []; if (result.pageErrors.length < 20) result.pageErrors.push(error.message.slice(0, 500)); });
  // Home since 1.0.5, the Project step before it.
  await at(/^(Start a mod project|Start your first mod|Your mods)$/);
}
async function stop() {
  await stopOwnedSession(async () => {
    if (app?.pid && app.exitCode === null && app.signalCode === null) {
      await exec(resolveNativeSystemExecutable("taskkill.exe"), ["/PID", String(app.pid), "/T", "/F"], { windowsHide: true, timeout: 20_000 });
      await waitUntil(() => app.exitCode !== null || app.signalCode !== null, 20_000, "owned app exit");
    }
  }, async () => { await browser?.close(); browser = undefined; page = undefined; },
  async () => { await clearWebViewPolicy?.(); clearWebViewPolicy = undefined; });
  app = undefined;
}
async function journals() {
  if (!existsSync(journalRoot)) return [];
  const values = [];
  for (const name of await readdir(journalRoot)) {
    if (!/^[a-f0-9-]{36}$/.test(name)) continue;
    try { values.push(JSON.parse(await readFile(join(journalRoot, name, "journal.json"), "utf8"))); } catch { /* A checkpoint may be replacing the JSON. */ }
  }
  return values.sort((a, b) => a.created_at.localeCompare(b.created_at));
}
async function completedTransaction(previousIds = []) {
  return waitUntil(async () => {
    const errors = await page.getByRole("alert").allTextContents();
    if (errors.some((text) => /could not|unavailable|failed|error|recovering the previous/i.test(text))) throw new Error(errors.join(" ").slice(0, 1500));
    const journal = (await journals()).findLast((item) => !previousIds.includes(item.transaction_id) && item.transaction_kind === "installation");
    if (journal?.state === "interrupted") throw new Error(`Installation interrupted: ${journal.error?.message ?? journal.last_checkpoint}`);
    return journal?.state === "completed" && journal;
  }, 20 * 60_000, "real installation completion");
}
// Since the 1.0 design the local provider's role is named "Setup assistant" on the Update page and in the
// review, while the provider choice still says "Local model". Older releases say "Local model" everywhere.
const ASSISTANT = "(?:Local model|Setup assistant)";
const REANALYSIS = new RegExp(`^Run ${ASSISTANT} reanalysis$`);
const CONFIRM_SUGGESTIONS = new RegExp(`^Confirm ${ASSISTANT} suggestions$`);
const SUGGESTIONS_CONFIRMED = new RegExp(`^${ASSISTANT} suggestions confirmed$`);
// The setup Ready screen offers "Manage installation". A Manage result (after an update, repair or removal)
// ends with "Back to overview" in the 1.0 design, which opens the same Update and repair overview.
async function openManage() {
  const manage = page.getByRole("button", { name: "Manage installation", exact: true });
  const back = page.getByRole("button", { name: "Back to overview", exact: true });
  await expect(manage.or(back).first()).toBeVisible({ timeout: 60_000 });
  await ((await manage.count()) ? manage : back).first().click();
}
async function approveSuggestions() {
  await page.getByRole("button", { name: CONFIRM_SUGGESTIONS }).click();
  await expect(page.getByText(SUGGESTIONS_CONFIRMED)).toBeVisible();
}
// which default image route the published kit manifest offered (set by commonSetup on a fresh install)
let imageRoute = "hoi4_imagegen";
async function commonSetup() {
  await at("Coding clients");
  if (await page.getByRole("radiogroup", { name: "Primary coding environment" }).count()) {
    await page.getByRole("radiogroup", { name: "Primary coding environment" }).getByRole("radio", { name: /^Claude Code/ }).check();
    await page.getByRole("checkbox", { name: /^Codex / }).check();
  } else {
    // Newer releases list every client once, with a Main client choice when more than one is ticked.
    const clients = page.getByRole("group", { name: "Coding clients" });
    await clients.getByRole("checkbox", { name: /^Claude Code/ }).check();
    // Since 1.0 a client Setup did not find on this computer is asked about once. The user keeps it.
    const codex = clients.getByRole("checkbox", { name: /^Codex\b/ });
    if (!await codex.isChecked()) {
      await codex.click({ force: true });
      const keep = page.getByRole("button", { name: "Use it anyway" });
      if (await keep.count()) await keep.click();
      if (!await codex.isChecked()) throw new Error("Codex stays unticked after Use it anyway");
    }
    await page.getByRole("combobox", { name: "Main client" }).selectOption("claude_code");
  }
  await record("coding-environments");
  // Image generation is its own step after the coding clients (0.9.x and 1.0). Early 1.0 candidates put it on the
  // coding environments page as an "Image generation" region; the run still drives those.
  if (!await page.getByRole("region", { name: "Image generation" }).count()) { await next(); await at("Image generation"); }
  // the default image route follows the published kit manifest: hoi4-imagegen once the kit offers it, GPTImage before
  const imagegenRadio = page.getByRole("checkbox", { name: /Install hoi4-imagegen/ });
  const gptimageRadio = page.getByRole("radio", { name: /^ChatGPT subscription \(GPTImage\)/ });
  // the radios are styled inputs that Playwright does not count as visible; attached is enough to tell the routes apart
  await expect(imagegenRadio.or(gptimageRadio).first()).toBeAttached({ timeout: 180_000 });
  imageRoute = (await imagegenRadio.count()) > 0 ? "hoi4_imagegen" : "gptimage";
  if (fresh) {
    await expect(imageRoute === "hoi4_imagegen" ? imagegenRadio : gptimageRadio).toBeChecked();
  } else {
    // hoi4-imagegen stays the provider; the user picks its fal backend. 1.0 shows the picture services open;
    // older builds fold them under "Use another backend" or "Use another picture service".
    const backendDisclosure = page.locator("summary").filter({ hasText: /^Use another (backend|picture service)/ });
    if (await backendDisclosure.count()) await backendDisclosure.first().click();
    // Since 1.0.5 several services can be ticked and one is the first choice. Before, one radio was chosen.
    const fal = /^fal(\.ai)?(\s|$)/;
    await page.getByRole("radio", { name: fal }).or(page.getByRole("checkbox", { name: fal })).check();
    const falFirst = page.getByRole("button", { name: /^Make fal(\.ai)? the first choice$/ });
    if (await falFirst.count()) await falFirst.click();
  }
  await record("image-provider"); await next();
  await at("Choose what to install");
  // The image route is always hoi4-imagegen now; a backend choice does not swap the component.
  const imagegenInstalled = imageRoute === "hoi4_imagegen" || fresh;
  // 1.0 lists the part rows directly. Early 1.0 candidates kept them behind a closed "Customize parts" disclosure.
  await page.evaluate(() => { document.querySelectorAll('details.component-customize').forEach((element) => { element.open = true; }); });
  await expect(page.getByRole("button", { name: /Image provider MCP adapter/ })).toHaveAttribute("aria-pressed", "false");
  const imageComponent = imageRoute === "hoi4_imagegen" ? /hoi4-imagegen image server/ : /GPTImage MCP source/;
  await expect(page.getByRole("button", { name: imageComponent })).toHaveAttribute("aria-pressed", imagegenInstalled ? "true" : "false");
  await record("selected-components"); await next();
  await at("Optional workflows");
  await expect(page.getByRole("switch", { name: /^HOI4 Live Tools/ })).toBeVisible();
  await next();
  // The integrations page appears as soon as a server or tool gets installed.
  await expect(heading()).toHaveText(/^(Integrations|Choose Git setup)$/);
  if (await heading().innerText() === "Integrations") { await record("integrations"); await next(); }
  await at("Choose Git setup");
  await page.getByRole("radio", { name: /^Skip Git setup/ }).check();
  await next();
  await waitForReview(false);
}
// `choices` maps a conflict path to the button that resolves it; any other
// conflict keeps the current file.
async function waitForReview(maintenance, choices = {}) {
  await clock.measure(maintenance ? "maintenance: resolve, download, verify and review" : "resolve, download, verify and review", () => waitUntil(async () => {
    const title = await heading().innerText();
    if (title === "Resolve file conflicts") {
      const done = page.getByRole("button", { name: maintenance ? "Apply" : "Review changes", exact: true });
      if (await done.isEnabled()) {
        if (!maintenance) await done.click();
        return maintenance;
      }
      const message = await page.locator(".conflict-actions p").first().innerText();
      const shown = await page.locator(".diff-grid").innerText();
      const choice = Object.entries(choices).find(([path]) => shown.includes(path))?.[1] ?? "Keep current";
      // Conflict choices are `.conflict-choice` buttons that report the chosen one with aria-pressed.
      const choiceButton = page.locator(".conflict-choice").filter({ hasText: new RegExp(`^${escapeRegExp(choice)}`) }).first();
      await choiceButton.click();
      await waitUntil(async () => await done.isEnabled() || await choiceButton.getAttribute("aria-pressed") === "true" || await page.locator(".conflict-actions p").first().innerText() !== message, 30_000, "conflict decision acknowledgement");
      return false;
    }
    const label = reviewedApplyLabel(title, maintenance);
    if (label) {
      const apply = page.getByRole("button", { name: label, exact: true });
      if (await apply.count() && await apply.isEnabled()) return true;
    }
    const errors = await page.getByRole("alert").allTextContents();
    if (errors.some((text) => /could not|unavailable|failed|error/i.test(text))) throw new Error(errors.join(" ").slice(0, 1500));
    return false;
  }, 15 * 60_000, "source preparation and reviewed conflicts"));
  await record(maintenance ? "maintenance-review" : "dry-run");
}
async function applyAndReady(maintenance = false) {
  const previousIds = (await journals()).map((item) => item.transaction_id);
  const title = await heading().innerText();
  const label = reviewedApplyLabel(title, maintenance);
  assert.ok(label, "Installation requires a recognized reviewed-plan screen.");
  await next(label);
  const journal = await clock.measure(maintenance ? "maintenance: apply (journal completed)" : "install: apply (journal completed)", () => completedTransaction(previousIds));
  assert.equal(journal.stages.length, 12);
  assert.ok(journal.stages.every((stage) => stage.status === "complete"));
  // Since 1.0.1 Setup goes on by itself after the install. An earlier release still waits for Continue.
  if (!maintenance) {
    const onward = page.getByRole("button", { name: "Continue", exact: true });
    const installing = async () => (await heading().innerText()) === "Installing components";
    await expect.poll(async () => !(await installing()) || (await onward.count() === 1 && await onward.isEnabled()), { timeout: 60_000 }).toBe(true);
    if (await installing()) await next("Continue");
  }
  await clock.measure(maintenance ? "maintenance: ready screen" : "install: ready screen", async () => {
    // A first run ends on "Setup complete" with "Start building <name>" ("Project ready" and "<name> is ready" before 1.0.1). A Manage run ends on its result: "Updated to X" or "Repair complete".
    if (maintenance) await expect(heading()).toHaveText(MANAGE_RESULT_TITLE, { timeout: 90_000 });
    else {
      await at(READY_TITLE);
      await expect(page.getByRole("heading", { name: READY_HERO })).toBeVisible({ timeout: 90_000 });
    }
  });
  const readiness = JSON.parse(await readFile(join(journalRoot, journal.transaction_id, "readiness-report.json"), "utf8"));
  assert.equal(readiness.core_ready, true);
  assert.ok(!readiness.checks.some((check) => check.blocking && check.status === "block"));
  result.transactions ??= [];
  result.transactions.push({ id: journal.transaction_id, state: journal.state, stages: journal.stages.map(({ id, status }) => ({ id, status })), stageTimings: stageTimings(journal), actionTimings: actionTimings(journal), coreReady: readiness.core_ready });
  await record(maintenance ? "repaired-ready" : "installed-ready");
  return { journal, readiness };
}

// Coding clients published by the pinned source revision. Augment runs only on
// macOS and Linux, so this Windows run must not offer it.
const ADDED_CLIENTS = [
  ["gemini_cli", "Gemini CLI"], ["github_copilot", "GitHub Copilot (VS Code)"], ["antigravity", "Antigravity"],
  ["grok_build", "Grok Build"], ["kilo_code", "Kilo Code"], ["kiro", "Kiro"], ["qwen_code", "Qwen Code"],
  ["cline", "Cline"], ["devin_desktop", "Devin Desktop"], ["continue", "Continue"], ["aider", "Aider"],
];
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
async function readProjectJson(path) { return JSON.parse(await readFile(inside(project, join(project, path)), "utf8")); }
async function readLock() { return readProjectJson(".hoi4-mod-setup/install.lock.json"); }
async function openMaintenance(target, ref) {
  await openManage();
  await at("Update and repair");
  await showMaintenanceTask("Update everything");
  const version = page.getByRole("combobox", { name: "Target version", exact: true });
  await expect(version).toHaveValue("latest");
  if (target !== "latest") {
    await version.selectOption(target);
    await page.getByLabel("Commit", { exact: true }).fill(ref);
  }
}
// Since 1.0 Update and repair is a task picker. Open a task page when the build has one,
// so the same steps also drive older releases.
async function showMaintenanceTask(tile) {
  const back = page.getByRole("button", { name: /All tasks/ });
  if (await back.count()) await back.first().click();
  if (!tile) return;
  const task = page.getByRole("button", { name: new RegExp(`^${tile}`) });
  // Since the 1.0 design a Manage flow has no "All tasks" button: its footer Back returns to the Overview.
  for (let step = 0; step < 4 && !(await task.count()); step += 1) {
    const footerBack = page.locator(".footer-bar").getByRole("button", { name: "Back", exact: true });
    if (!(await footerBack.count()) || !(await footerBack.first().isEnabled())) break;
    await footerBack.first().click();
    await page.waitForTimeout(500);
  }
  if (await task.count()) await task.first().click();
}
async function reviewProject() {
  await showMaintenanceTask("Update everything");
  await page.getByRole("button", { name: "Scan the project", exact: true }).click();
  await page.getByRole("button", { name: REANALYSIS }).click({ timeout: 180_000 });
  await page.getByRole("button", { name: CONFIRM_SUGGESTIONS }).waitFor({ timeout: 180_000 });
  await approveSuggestions();
}
// Since the 1.0 design every client is a card with its own checkbox in the Coding clients group, and a Main
// client choice appears once more than one is ticked. Older releases put the extra clients in an
// "Additional environments" disclosure under a radio list. A card is found by its exact name, because the
// checkbox's accessible name runs on into the card's description.
function clientCheckbox(label) {
  const panel = page.locator(".maintenance-environment-panel");
  const inCard = panel.locator(".client-card")
    .filter({ has: page.locator("strong", { hasText: new RegExp(`^${escapeRegExp(label)}$`) }) })
    .getByRole("checkbox");
  const older = panel.getByRole("checkbox", { name: new RegExp(`^${escapeRegExp(label)}(?:\\s|$)`) });
  return inCard.or(older).first();
}
async function openAdditionalClients() {
  await showMaintenanceTask("Add or remove parts");
  await expect(page.locator(".maintenance-environment-panel")).toBeVisible({ timeout: 180_000 });
  const details = page.locator(".maintenance-environment-panel details");
  if (await details.count() && !await details.first().evaluate((element) => element.open)) await details.first().locator("summary").click();
}
async function clientPackagesFlow() {
  // 1. Move the Latest (format 5) install to the pinned format 6 source and
  // add every newly published client. A Kiro MCP file the user already had is
  // merged with the shared route instead of being replaced.
  const kiroMcp = ".kiro/settings/mcp.json";
  const kiroUser = { kept_setting: { value: 1 }, mcpServers: { user_server: { command: "user-tool" } } };
  await mkdir(join(project, ".kiro/settings"), { recursive: true });
  await writeFile(join(project, kiroMcp), JSON.stringify(kiroUser, null, 2));
  await openMaintenance("pinned_commit", clientSourceRevision);
  await reviewProject();
  await openAdditionalClients();
  await expect(clientCheckbox("Gemini CLI")).toBeVisible({ timeout: 180_000 });
  await expect(clientCheckbox("Augment")).toHaveCount(0);
  for (const [, label] of ADDED_CLIENTS) await clientCheckbox(label).check();
  await record("clients-selected");
  await page.getByRole("button", { name: /^Review changes/ }).click();
  await waitForReview(true, { [kiroMcp]: "Use new" });
  const { readiness: addedReadiness } = await applyAndReady(true);
  const added = await readLock();
  assert.equal(added.source.mode, "pinned_commit");
  assert.equal(added.source.revision, clientSourceRevision);
  assert.equal(added.primary_coding_environment, "claude_code");
  for (const [id] of ADDED_CLIENTS) assert.ok(added.additional_coding_environments.includes(id), `missing ${id}`);
  assert.ok(added.additional_coding_environments.includes("codex"));
  assert.equal(addedReadiness.checks.find((check) => check.id === "coding.environments").status, "pass");
  assert.equal(new Set(added.files.map((file) => `${file.external}:${file.path.toLowerCase()}`)).size, added.files.length);
  for (const path of [
    "GEMINI.md", ".gemini/agents/hoi4-repo-explorer.md", ".agents/agents/hoi4-repo-explorer.md", ".kilo/agents/hoi4-repo-explorer.md",
    ".kiro/agents/hoi4-repo-explorer.md", ".qwen/agents/hoi4-repo-explorer.md", ".devin/agents/hoi4-repo-explorer.md",
    ".grok/skills/hoi4-ai-strategies/SKILL.md", ".kiro/skills/hoi4-ai-strategies/SKILL.md", ".qwen/skills/hoi4-ai-strategies/SKILL.md",
    ".github/instructions/hoi4-mod-setup.instructions.md", ".clinerules/hoi4-mod-setup.md", ".continue/rules/hoi4-mod-setup.md", ".aider.conf.yml",
  ]) assert.ok(existsSync(join(project, path)), `missing ${path}`);
  assert.match(await readFile(join(project, "GEMINI.md"), "utf8"), /@\.\/AGENTS\.md/);
  // One shared .agents/skills copy serves Codex, Gemini CLI, Antigravity, Kilo Code, and Devin.
  const sharedSkill = added.files.filter((file) => !file.external && file.path === ".agents/skills/hoi4-ai-strategies/SKILL.md");
  assert.equal(sharedSkill.length, 1);
  // Every project MCP file registers the same verified, retargeted launch.
  const claudeRoute = (await readProjectJson(".mcp.json")).mcpServers.hoi4_agent_tools;
  assert.notEqual(claudeRoute.command, "hoi4-agent-tools.cmd", "Windows registrations must point at the reviewed user prefix.");
  for (const path of [".gemini/settings.json", ".agents/mcp_config.json", ".kiro/settings/mcp.json", ".qwen/settings.json"]) {
    const route = (await readProjectJson(path)).mcpServers.hoi4_agent_tools;
    assert.equal(route.command, claudeRoute.command, path);
    assert.deepEqual(route.args ?? [], claudeRoute.args ?? [], path);
  }
  // Clients whose project servers accept a working directory get the same
  // image routes as Claude Code; Kiro documents none and gets only the shared route.
  const imageRoutes = Object.keys((await readProjectJson(".mcp.json")).mcpServers).filter((id) => id.startsWith("hoi4_image_")).sort();
  for (const path of [".gemini/settings.json", ".agents/mcp_config.json", ".qwen/settings.json"]) {
    assert.deepEqual(Object.keys((await readProjectJson(path)).mcpServers).filter((id) => id.startsWith("hoi4_image_")).sort(), imageRoutes, path);
  }
  for (const id of imageRoutes) assert.equal((await readProjectJson(".vscode/mcp.json")).servers[id]?.cwd, "${workspaceFolder}", id);
  assert.ok(!Object.keys((await readProjectJson(kiroMcp)).mcpServers).some((id) => id.startsWith("hoi4_image_")), "Kiro receives no image route");
  result.clientImageRoutes = imageRoutes;
  const kiroMerged = await readProjectJson(kiroMcp);
  assert.deepEqual(kiroMerged.mcpServers.user_server, kiroUser.mcpServers.user_server, "the merge keeps the user's Kiro server");
  assert.deepEqual(kiroMerged.kept_setting, kiroUser.kept_setting);
  const kiroLocked = added.files.find((file) => !file.external && file.path === kiroMcp);
  assert.equal(kiroLocked?.ownership, "merged");
  assert.ok(!kiroLocked.installer_created, "a file the user had before setup is not installer-created");
  const vscode = (await readProjectJson(".vscode/mcp.json")).servers.hoi4_agent_tools;
  assert.equal(vscode.type, "stdio");
  assert.equal(vscode.command, claudeRoute.command);
  const kilo = (await readProjectJson(".kilo/kilo.json")).mcp.hoi4_agent_tools;
  assert.equal(kilo.type, "local");
  assert.deepEqual(kilo.command, [claudeRoute.command, ...(claudeRoute.args ?? [])]);
  const grok = await readFile(join(project, ".grok/config.toml"), "utf8");
  assert.match(grok, /\[mcp_servers\.hoi4_agent_tools\]/);
  assert.match(grok, /command = ["'][A-Za-z]:[\\/]/);
  for (const path of [".clinerules", ".continue/rules", ".aider.conf.yml"]) assert.ok(!(await readFile(join(project, path.endsWith(".yml") ? path : `${path}/hoi4-mod-setup.md`), "utf8")).includes("mcpServers"), path);
  result.clientPackages = { source: added.source, additional: added.additional_coding_environments, files: added.files.length };

  // 2. Deselect Kiro and GitHub Copilot after local edits: unchanged files are
  // removed, a modified agent and a user-extended MCP file are kept.
  const keptAgent = ".kiro/agents/hoi4-repo-explorer.md";
  const keptAgentText = `${await readFile(join(project, keptAgent), "utf8")}\nLocal note that must be kept.\n`;
  await writeFile(join(project, keptAgent), keptAgentText);
  const vscodeConfig = await readProjectJson(".vscode/mcp.json");
  vscodeConfig.servers.user_server = { type: "stdio", command: "user-tool" };
  await writeFile(join(project, ".vscode/mcp.json"), JSON.stringify(vscodeConfig, null, 2));
  await openMaintenance("pinned_commit", clientSourceRevision);
  await reviewProject();
  await openAdditionalClients();
  await clientCheckbox("Kiro").uncheck();
  await clientCheckbox("GitHub Copilot (VS Code)").uncheck();
  await record("clients-deselected");
  await page.getByRole("button", { name: /^Review changes/ }).click();
  await waitForReview(true);
  await applyAndReady(true);
  const reduced = await readLock();
  assert.ok(!reduced.additional_coding_environments.includes("kiro"));
  assert.ok(!reduced.additional_coding_environments.includes("github_copilot"));
  assert.equal(await readFile(join(project, keptAgent), "utf8"), keptAgentText);
  // The user kept an edited Kiro agent, so the package's sync still maintains .kiro/agents and may
  // regenerate the unchanged agents on disk; Setup no longer manages any of them.
  assert.ok(!reduced.files.some((file) => !file.external && file.path.startsWith(".kiro/agents/")), "no Kiro agent stays managed");
  assert.ok(!existsSync(join(project, ".github/instructions/hoi4-mod-setup.instructions.md")));
  assert.equal((await readProjectJson(".vscode/mcp.json")).servers.user_server.command, "user-tool");
  assert.ok(!reduced.files.some((file) => !file.external && file.path.startsWith(".kiro/skills/")));
  // The unchanged, merged Kiro MCP file loses only the shared route, leaves the
  // lock, and its component is retired.
  assert.deepEqual(await readProjectJson(kiroMcp), kiroUser, "the deselected Kiro MCP file loses only the shared route");
  assert.ok(!reduced.files.some((file) => !file.external && file.path === kiroMcp), "the Kiro MCP file stays managed");
  assert.ok(!reduced.components.some((component) => component.id === kiroLocked.component_id), "the Kiro MCP component stays locked");
  // Kept edits of a deselected client leave management instead of holding
  // readiness in review.
  for (const path of [keptAgent, ".vscode/mcp.json"]) {
    assert.ok(!reduced.files.some((file) => !file.external && file.path === path), `${path} stays managed`);
    assert.ok(!(reduced.local_modifications ?? []).some((item) => item.path === path), `${path} stays a local modification`);
  }
  assert.ok(existsSync(join(project, ".qwen/skills/hoi4-ai-strategies/SKILL.md")), "other clients keep their packages");
  result.clientDeselection = { removed: ["kiro", "github_copilot"], keptModified: [keptAgent, ".vscode/mcp.json"], routeRemoved: [kiroMcp] };

  // 3. Repair restores a deleted new-client projection at the pinned revision.
  const repaired = reduced.files.find((file) => !file.external && file.path === ".gemini/agents/hoi4-repo-explorer.md");
  assert.ok(repaired);
  await rm(join(project, repaired.path));
  await openManage();
  await at("Update and repair");
  await showMaintenanceTask();
  await page.getByRole("button", { name: /^Repair installation/ }).click();
  await waitForReview(true); await applyAndReady(true);
  assert.equal(await fileHash(join(project, repaired.path)), repaired.installed_sha256);
  assert.deepEqual((await readLock()).source, reduced.source);

  // 4. A format 5 source cannot keep the new clients (the kit's latest is format 6 now, so pin the
  // last format 5 revision), so it refuses before planning any removal and the project stays unchanged.
  const before = await readLock();
  await openMaintenance("pinned_commit", pins.candidate.sourceRevision);
  await reviewProject();
  // Since 1.0 the coding clients live on the "Add or remove parts" task, which also has Review changes.
  await showMaintenanceTask("Add or remove parts");
  await expect(page.getByText(/Installed but not in this source version:/)).toBeVisible({ timeout: 180_000 });
  await record("clients-unavailable-in-latest");
  await page.getByRole("button", { name: /^Review changes/ }).click();
  // The update screen shows a planning refusal as its supporting text.
  await expect(page.getByText(/not included in this setup version|cannot be installed from this setup version/i).first()).toBeVisible({ timeout: 300_000 });
  await record("clients-refused-on-latest");
  assert.deepEqual(await readLock(), before);
  result.clientsRefusedOnOlderSource = true;
  await next("Back");
  // Since 1.0 Back from a Manage task returns to the Manage overview, "Update and repair".
  await at(/^(Setup complete|Project ready|Update and repair)$/);
}

try {
  if (candidateDirectory) {
    const sourceRepository = await githubJson("/repos/hoopsmc/Agentic-HOI4-Modding", metadataToken);
    const sourceCommit = await githubJson(`/repos/hoopsmc/Agentic-HOI4-Modding/commits/${encodeURIComponent(sourceRepository.default_branch)}`, metadataToken);
    expectedSourceRevision = sourceCommit.sha;
    result.latestSourceAtStart = expectedSourceRevision;
    sourceBranch = sourceRepository.default_branch;
  }
  const installer = join(workRoot, "installer.exe");
  if (candidateDirectory) {
    const candidate = await verifiedCandidate(candidateDirectory, pins.app.version, pins.app.commit);
    await copyFile(candidate.installer, installer);
    assert.equal(await fileHash(installer), candidate.sha256);
    result.installer = { origin: "same-workflow native build", sha256: candidate.sha256, size: candidate.size, sourceRevision: candidate.sourceRevision };
    result.signing = "Candidate artifact; not signed release evidence.";
  } else {
  result.installer = await downloadPublic(pins.app.url, installer, 32 * 1024 * 1024, pins.app.sha256);
  assert.equal(result.installer.size, pins.app.size);
  await exec(resolveSystemPowerShellPath(), ["-NoProfile", "-NonInteractive", "-Command", "$ErrorActionPreference='Stop'; Import-Module ($PSHOME + '\\Modules\\Microsoft.PowerShell.Security\\Microsoft.PowerShell.Security.psd1'); $s=Get-AuthenticodeSignature -LiteralPath $env:HOI4_E2E_INSTALLER; if (-not $s.SignerCertificate -or $s.SignerCertificate.GetNameInfo([Security.Cryptography.X509Certificates.X509NameType]::SimpleName,$false) -ne 'ChaosX' -or $s.Status -eq 'HashMismatch') { throw 'Published installer signature mismatch' }"], { env: { ...process.env, HOI4_E2E_INSTALLER: installer }, windowsHide: true, timeout: 30_000 });
  }
  await assertWindowsInstallerRegistryIsClean(); ownsRegistry = true;
  await exec(installer, ["/S", `/D=${installRoot}`], { windowsHide: true, timeout: 120_000 });
  executable = join(installRoot, "hoi4-mod-setup.exe");
  assert.ok(existsSync(executable));
  result.executableSha256 = await fileHash(executable);

  if (!fresh) {
    const version = scenario === "recovery" ? "1.6.4" : "1.7";
    const pin = pins.kaiserreich.versions[version];
    const commit = await githubJson(`/repos/${pins.kaiserreich.repository}/git/commits/${pin.commit}`, metadataToken);
    assert.equal(commit.sha, pin.commit);
    const tree = await githubJson(`/repos/${pins.kaiserreich.repository}/git/trees/${commit.tree.sha}?recursive=1`, metadataToken);
    assert.equal(tree.sha, commit.tree.sha); assert.equal(tree.truncated, false);
    const treePath = join(workRoot, "tree.json"); await writeFile(treePath, JSON.stringify(tree));
    const archive = join(workRoot, "kaiserreich.zip");
    const downloaded = await downloadPublic(`https://codeload.github.com/${pins.kaiserreich.repository}/zip/${pin.commit}`, archive, 1536 * 1024 * 1024);
    const python = await setupPythonPath(process.env.pythonLocation, process.env.RUNNER_TOOL_CACHE);
    const extracted = await exec(python, ["-I", "-S", join(repository, "scripts/extract_mod_fixture.py"), archive, project, treePath], {
      cwd: workRoot, env: { ...cleanProcessEnvironment(profile), GITHUB_ACTIONS: "true", RUNNER_ENVIRONMENT: "github-hosted" },
      windowsHide: true, timeout: 15 * 60_000, maxBuffer: 64 * 1024,
    });
    const descriptor = (await readFile(join(project, "descriptor.mod"), "utf8")).replaceAll("\r\n", "\n");
    assert.equal(createHash("sha256").update(descriptor).digest("hex"), pin.descriptor_sha256);
    assert.equal(await fileHash(join(project, "README.md")), pin.readme_sha256);
    result.mod = { version, commit: pin.commit, archive: downloaded, inventory: JSON.parse(extracted.stdout) };
    original = await snapshot(project);
    gitignoreText = existsSync(join(project, ".gitignore")) ? await readFile(join(project, ".gitignore"), "utf8") : undefined;
    result.originalDigest = inventoryDigest(original);
  }

  planner = await startPlannerFixture({ malformedFirst: scenario === "new", projectName: fresh ? "Remote Acceptance Mod" : "Kaiserreich" });
  await launch("webview-initial"); await record("welcome");
  await page.getByRole("button", { name: fresh ? /^(Create new mod|New mod)/ : /^(Import existing mod|Import a mod)/ }).click();
  // Newer releases keep the free assistant's settings behind a closed disclosure.
  const apiKeyTile = page.getByRole("button", { name: "API key", exact: true });
  if (await apiKeyTile.count()) await apiKeyTile.click();
  else {
    const assistant = page.locator("details.provider-choice");
    if (await assistant.count() && !(await assistant.evaluate((element) => element.open))) await page.locator("details.provider-choice > summary").click();
  }
  await page.getByRole("combobox", { name: "AI provider", exact: true }).selectOption("local");
  await page.getByLabel("Model", { exact: true }).fill("e2e-planner");
  await page.getByLabel("Local model address", { exact: true }).fill(planner.endpoint);
  await page.getByRole("button", { name: /^(Connect|Check) Local model$/ }).click();
  await next("Continue");
  if (fresh) {
    await at("Describe the mod");
    await page.getByLabel("Mod name", { exact: true }).fill("Remote Acceptance Mod");
    await page.getByLabel("Mod description", { exact: true }).fill("An alternative-history mod focused on diplomacy in Europe.");
    await next(); await at("Project identity");
    // Since 1.0 the identity step is a summary card: the fields sit behind "Edit details",
    // and its primary, "Next", confirms the suggestions and moves on in one click.
    const oneClickIdentity = await page.getByText("Edit details", { exact: true }).count() > 0;
    if (oneClickIdentity) await page.getByText("Edit details", { exact: true }).click();
    await page.getByLabel("Project folder", { exact: true }).fill(project);
    await page.getByText("Launcher file location", { exact: true }).click();
    await page.getByLabel("Launcher descriptor path", { exact: true }).fill(join(mods, "remote_acceptance_mod.mod"));
    if (!oneClickIdentity) await approveSuggestions();
    assert.ok(!existsSync(project));
    assert.ok(!existsSync(join(mods, "remote_acceptance_mod.mod")));
    if (scenario === "new") {
      assert.equal(planner.requests.length, 2, "One malformed proposal should receive exactly one corrective request.");
      assert.equal(planner.requests[1].correction, true);
    }
    await record("confirmed-identity"); await next("Next");
  } else {
    await at(/^(Project identity|Choose the mod folder)$/); await page.getByLabel("Project folder", { exact: true }).fill(project);
    await next(); await at(/^Scan(ning project| complete| incomplete)$/); await next(); await at("Confirm scan findings");
    await assertOriginals(project, original, { exact: true });
    await next(new RegExp(`^Review with ${ASSISTANT}$`));
    await approveSuggestions();
    if (candidateDirectory) {
      const profile = planner.requests.at(-1)?.projectProfile;
      assert.ok(profile?.filesIndexed > 1000, "Kaiserreich must have a real project inventory, not just setup files.");
      assert.ok(profile.samplesRead > 10 && profile.samplesRead <= 256);
      assert.ok(profile.categories.includes("common/national_focus"));
      assert.ok(profile.categories.includes("events/root"));
      assert.ok(profile.namespaceCount > 0, "Approved provider input must contain sampled namespaces.");
      assert.ok(profile.languageCount > 0, "Approved provider input must contain actual localisation headers.");
      assert.ok(profile.documentationCount > 0);
      result.projectProfile = profile;
    }
    await assertOriginals(project, original, { exact: true });
    await record("confirmed-read-only-scan"); await next();
  }
  await commonSetup();
  if (fresh) assert.ok(!existsSync(project));
  else await assertOriginals(project, original, { exact: true });

  if (scenario === "recovery") {
    await next("Start installation");
    const interrupted = await waitUntil(async () => {
      const journal = (await journals()).findLast((item) => item.recovery?.project_apply_started && item.state !== "completed");
      return journal?.operations?.some((operation) => operation.status === "verified" && operation.action !== "skip") && journal;
    }, 15 * 60_000, "an observed live apply checkpoint");
    await stop();
    result.interruption = { transactionId: interrupted.transaction_id, observedState: interrupted.state };
    assert.ok(!existsSync(join(project, ".hoi4-mod-setup/install.lock.json")));
    await planner.close(); planner = undefined;
    await launch("webview-recovery");
    // Since 1.0.5 the Project step, with this card, is behind Home's New mod.
    await page.getByRole("button", { name: /^(Create new mod|New mod)/ }).click();
    await page.getByRole("button", { name: "Manage an existing project", exact: true }).click();
    await page.getByLabel("Project folder", { exact: true }).fill(project);
    await at("Installation was interrupted"); await record("recovery-without-provider");
    await page.getByRole("button", { name: "Undo changes", exact: true }).click();
    await waitUntil(async () => (await journals()).some((journal) => journal.transaction_id === interrupted.transaction_id && journal.state === "rolled_back"), 10 * 60_000, "real rollback completion");
    result.preservation = await assertOriginals(project, original, { exact: true });
    await record("rollback-complete");
  } else {
    const { readiness } = await applyAndReady();
    const lock = JSON.parse(await readFile(join(project, ".hoi4-mod-setup/install.lock.json"), "utf8"));
    assert.equal(lock.ai_provider, "local");
    await assertLatestSourceRevision(lock.source.revision, "first install");
    if (candidateDirectory) assert.equal(lock.source.mode, "latest");
    assert.equal(lock.codex_analysis.account_identity_persisted, false);
    assert.equal(lock.primary_coding_environment, "claude_code");
    assert.ok(lock.additional_coding_environments.includes("codex"));
    assert.ok(existsSync(join(project, "CLAUDE.md")) && existsSync(join(project, "AGENTS.md")));
    assert.ok(existsSync(join(project, ".codex/config.toml")) && existsSync(join(project, ".mcp.json")));
    if (lock.source.mode === "latest") await assertAgentToolsProfiles(project);
    // The first-run checks a user would do by hand: every .mcp.json server connects, and a first mod index works.
    if (fresh && lock.source.mode === "latest") result.mcpServers = await clock.measure("MCP servers connect and mod index", () => assertProjectMcpServersWork(project));
    result.installed = { files: lock.files.length, source: lock.source, primary: lock.primary_coding_environment, additional: lock.additional_coding_environments, image: lock.image_generation.primary_provider };
    if (fresh) {
      const descriptor = await readFile(join(project, "descriptor.mod"), "utf8");
      const launcher = await readFile(join(mods, "remote_acceptance_mod.mod"), "utf8");
      assert.match(descriptor, /picture="thumbnail\.png"/);
      assert.doesNotMatch(descriptor + launcher, /^(script_prefix|namespace)\s*=/m);
      const encodedPath = launcher.match(/^path=(".*")$/m)?.[1];
      assert.ok(encodedPath);
      assert.equal(resolve(JSON.parse(encodedPath)).toLowerCase(), resolve(project).toLowerCase());
      const png = await readFile(join(project, "thumbnail.png"));
      const dimensions = await page.evaluate(async (base64) => { const image = new Image(); image.src = `data:image/png;base64,${base64}`; await image.decode(); return [image.naturalWidth, image.naturalHeight]; }, png.toString("base64"));
      assert.deepEqual(dimensions, [600, 600]);
      assert.equal(readiness.checks.find((check) => check.id === "launcher.registration").status, "pass");
      assert.equal(lock.image_generation.primary_provider, imageRoute);
      assert.ok(imageRoute === "hoi4_imagegen" ? lock.image_generation.installed_release_tree_sha256 : lock.image_generation.installed_package_tree_sha256);
    } else {
      result.preservation = await assertOriginals(project, original, { gitignoreText });
      assert.equal(readiness.checks.find((check) => check.id === "launcher.registration").status, "not_selected");
      assert.equal(lock.image_generation.primary_provider, "hoi4_imagegen");
      assert.equal(lock.image_generation.route_settings.hoi4_imagegen.backend, "fal");
      assert.ok(lock.image_generation.installed_release_tree_sha256);
      // The chosen backend reaches the project's hoi4-imagegen settings.
      assert.match(await readFile(join(project, ".hoi4-imagegen", "config.toml"), "utf8"), /provider\s*=\s*"fal"/);
    }
    if (scenario === "clients") await clientPackagesFlow();
    const repairFile = scenario === "clients" ? undefined : lock.files.find((file) => !file.external && !file.preserved_local && file.path.startsWith(".agents/skills/") && file.path.endsWith("/SKILL.md"));
    if (scenario !== "clients") {
    assert.ok(repairFile);
    const repairPath = inside(project, join(project, repairFile.path));
    await rm(repairPath);
    await openManage();
    await at("Update and repair");
    await showMaintenanceTask();
    await page.getByRole("button", { name: /^Repair installation/ }).click();
    await waitForReview(true); await applyAndReady(true);
    assert.equal(await fileHash(repairPath), repairFile.installed_sha256);
    const repairedLock = JSON.parse(await readFile(join(project, ".hoi4-mod-setup/install.lock.json"), "utf8"));
    assert.deepEqual(repairedLock.source, lock.source);
    const repairedFile = repairedLock.files.find((file) => !file.external && file.path === repairFile.path);
    assert.equal(repairedFile.source_revision, repairFile.source_revision);
    assert.equal(repairedFile.source_sha256, repairFile.source_sha256);
    assert.equal(new Set(repairedLock.files.map((file) => `${file.external}:${file.path.toLowerCase()}`)).size, repairedLock.files.length);
    result.repaired = { files: repairedLock.files.length, instructionRecords: {} };
    for (const path of ["CLAUDE.md", "AGENTS.md"]) {
      const records = repairedLock.files.filter((file) => !file.external && file.path === path);
      assert.equal(records.length, 1);
      assert.equal(records[0].ownership, lock.files.find((file) => !file.external && file.path === path).ownership);
      assert.equal(await fileHash(inside(project, join(project, path))), records[0].installed_sha256);
      result.repaired.instructionRecords[path] = records.length;
    }
    if (scenario !== "new") await assertOriginals(project, original, { gitignoreText });
    if (candidateDirectory) {
      // Exercise a real pin and then explicitly leave it through the native UI.
      for (const target of scenario === "new" ? ["pinned_commit", "latest"] : ["latest"]) {
        await openManage();
        await at("Update and repair");
        await showMaintenanceTask("Update everything");
        const version = page.getByRole("combobox", { name: "Target version", exact: true });
        await expect(version).toHaveValue("latest");
        await version.selectOption(target);
        if (target === "pinned_commit") await page.getByLabel("Commit", { exact: true }).fill(expectedSourceRevision);
        await record(`update-${target}-target`);
        await showMaintenanceTask("Update everything");
        await page.getByRole("button", { name: "Scan the project", exact: true }).click();
        await page.getByRole("button", { name: REANALYSIS }).click({ timeout: 180_000 });
        await page.getByRole("button", { name: CONFIRM_SUGGESTIONS }).waitFor({ timeout: 180_000 });
        await approveSuggestions();
        await page.getByRole("button", { name: /^Review changes/ }).click();
        await waitForReview(true);
        const { journal: updateJournal, readiness: updateReadiness } = await applyAndReady(true);
        const updated = JSON.parse(await readFile(join(project, ".hoi4-mod-setup/install.lock.json"), "utf8"));
        assert.equal(updated.source.mode, target);
        if (target === "latest") await assertLatestSourceRevision(updated.source.revision, "update to latest");
        else assert.equal(updated.source.revision, expectedSourceRevision);
        assert.equal(updated.source.requested_ref ?? null, target === "pinned_commit" ? expectedSourceRevision : null);
        assert.equal(updated.source.release ?? null, null);
        assert.equal(updated.source.repository, "hoopsmc/Agentic-HOI4-Modding");
        assert.equal(updated.source.manifest_origin, "remote");
        assert.equal(updated.codex_analysis.source_revision, updated.source.revision);
        assert.equal(updated.codex_analysis.source_manifest_sha256, updated.source.manifest_sha256);
        const sourcePath = join(workRoot, `verified-${target}.json`);
        await downloadPublic(`https://raw.githubusercontent.com/hoopsmc/Agentic-HOI4-Modding/${updated.source.revision}/hoi4-mod-setup.manifest.json`, sourcePath, 4 * 1024 * 1024, updated.source.manifest_sha256);
        const manifest = JSON.parse(await readFile(sourcePath, "utf8"));
        const health = manifest.components.find((component) => component.id === "mcp.hoi4_agent_tools").validation.find((rule) => rule.parameters?.package_version);
        const mcp = updated.components.find((component) => component.id === "mcp.hoi4_agent_tools");
        assert.equal(mcp.version, health.parameters.package_version);
        assert.equal(mcp.state, "installed");
        assert.equal(mcp.validation, "pass");
        assert.equal(updateReadiness.checks.find((check) => check.id === "mcp.hoi4").status, "pass");
        assert.equal(new Set(updated.files.map((file) => `${file.external}:${file.path.toLowerCase()}`)).size, updated.files.length);
        if (scenario !== "new") await assertOriginals(project, original, { gitignoreText });
        result.updates ??= [];
        result.updates.push({ target, source: updated.source, mcpVersion: mcp.version, mcpHealth: "pass", transactionId: updateJournal.transaction_id });
        if (target === "pinned_commit") {
          const pinnedFile = updated.files.find((file) => !file.external && file.path === repairFile.path);
          await rm(repairPath);
          await openManage();
          await at("Update and repair");
          await showMaintenanceTask();
          await page.getByRole("button", { name: /^Repair installation/ }).click();
          await waitForReview(true); await applyAndReady(true);
          const pinnedRepair = JSON.parse(await readFile(join(project, ".hoi4-mod-setup/install.lock.json"), "utf8"));
          assert.deepEqual(pinnedRepair.source, updated.source);
          assert.equal(await fileHash(repairPath), pinnedFile.installed_sha256);
          result.pinnedRepair = { source: pinnedRepair.source, restoredFile: pinnedFile.path };
        }
      }
    }
    }
    // There is no Finish step: Ready keeps its hero and Close, and a Manage run ends on its result.
    // The clients flow ends with Back from a refused Manage task, which since 1.0 lands on the
    // Manage overview, "Update and repair" (checked at the end of clientPackagesFlow).
    const finalTitles = `Setup complete|Project ready|${MANAGE_RESULT_TITLE.source.slice(1, -1)}${scenario === "clients" ? "|Update and repair" : ""}`;
    await expect(heading()).toHaveText(new RegExp(`^(${finalTitles})$`)); await record("finished");
  }
  assert.ok(!result.pageErrors?.length, "The native renderer reported an uncaught error.");
  result.plannerRequests = planner?.requests ?? [];
  assert.equal(await fileHash(executable), result.executableSha256, "The app changed during version-specific testing.");
  result.success = true;
} catch (error) {
  failure = error;
  result.error = String(error.message).replace(/(?:sk-|gh[pousr]_)[A-Za-z0-9_-]+/g, "[REDACTED]").slice(0, 2000);
  if (page) { try { await record("failure"); } catch { /* Keep the primary failure. */ } }
  // Name the checks that blocked, so a red Ready screen is diagnosable from the artifact.
  try {
    const latest = (await journals()).at(-1);
    if (latest) {
      const report = JSON.parse(await readFile(join(journalRoot, latest.transaction_id, "readiness-report.json"), "utf8"));
      result.failureReadiness = report.checks.filter((check) => check.status === "block" || check.status === "fail").map((check) => ({ id: check.id, status: check.status, message: String(check.message ?? "").slice(0, 300), evidence: JSON.stringify(check.evidence ?? []).slice(0, 600) }));
    }
  } catch { /* The journal may not hold a report yet. */ }
  // Keep the interrupted transaction itself (stage, recovery and error fields), so an intermittent
  // transaction error such as "Access is denied" can be located from the artifact alone.
  try {
    const latest = (await journals()).at(-1);
    if (latest) result.failureJournal = JSON.stringify({ state: latest.state, error: latest.error, last_checkpoint: latest.last_checkpoint, recovery: latest.recovery, post_install_stage: latest.stages?.[9], journal: latest }, (key, value) => (Array.isArray(value) && value.length > 40 ? [...value.slice(0, 40), `(${value.length - 40} more)`] : value)).replace(/(?:sk-|gh[pousr]_)[A-Za-z0-9_-]+/g, "[REDACTED]").slice(0, 8000);
  } catch { /* The journal may be unreadable. */ }
  // The Ready screen re-evaluates readiness from the project on disk; ask the app the same question.
  try {
    const live = await page.evaluate(async (root) => {
      const invoke = window.__TAURI_INTERNALS__?.invoke;
      if (!invoke) return null;
      return invoke("evaluate_readiness", { input: { project_root: root, project_id: root.split(/[\/]/).pop(), workflow_3d_state: "not_selected", notes: [] } });
    }, project);
    if (live?.checks) result.failureLiveReadiness = live.checks.filter((check) => check.status === "block" || check.status === "warn").map((check) => ({ id: check.id, status: check.status, blocking: check.blocking, message: String(check.message ?? "").slice(0, 300), evidence: JSON.stringify(check.evidence ?? []).slice(0, 800) }));
  } catch (error) { result.failureLiveReadiness = `unavailable: ${String(error?.message ?? error).slice(0, 200)}`; }
} finally {
  try { await stop(); } catch (error) { failure ??= error; result.cleanupError = "Owned app shutdown failed."; }
  await planner?.close().catch(() => {});
  if (ownsRegistry) {
    try {
      const uninstaller = (await readdir(installRoot)).find((name) => /^uninstall.*\.exe$/i.test(name));
      if (uninstaller) {
        await exec(join(installRoot, uninstaller), ["/S"], { windowsHide: true, timeout: 120_000 });
        await waitUntil(() => !existsSync(executable), 60_000, "NSIS application removal");
        await waitUntil(async () => !await windowsRegistry.keyExists(uninstallKey), 60_000, "NSIS uninstall registration removal");
      }
      await cleanupWindowsInstallerRegistry({ workRoot, installRoot, tempRoot: process.env.RUNNER_TEMP });
    } catch (error) { failure ??= error; result.cleanupError = `Owned installer cleanup failed: ${String(error.message).slice(0, 1500)}`; }
  }
  result.success &&= !failure;
  Object.assign(result, sanitizeReport(result, [metadataToken]));
  await writeFile(join(output, "result.json"), JSON.stringify(result, null, 2) + "\n");
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, timingSummary(result)).catch(() => {});
  inside(process.env.RUNNER_TEMP, workRoot);
  await rm(workRoot, { recursive: true, force: true });
}
if (failure) throw new Error(result.error ?? result.cleanupError ?? "Remote E2E failed.");
console.log(`${applicationKind} ${pins.app.version} ${scenario} E2E passed.`);
