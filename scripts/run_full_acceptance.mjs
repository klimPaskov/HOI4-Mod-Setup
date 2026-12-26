import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { appendFile, copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { delimiter, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { assertAgentToolsProfiles, assertOriginals, assertProjectMcpServersWork, cleanAppEnvironment, createPhaseClock, fileHash, inside, inventoryDigest,
  requireDisposableLinux, requireHostedWindows, reviewedApplyLabel, sanitizeReport, snapshot, startPlannerFixture, stopOwnedSession, timingSummary, verifiedCandidate } from "./released_e2e_support.mjs";
import { WebDriverSession, freePort } from "./linux_webdriver.mjs";
import { cloneKit, pinOf } from "./kit_pin.mjs";

// The full 1.0.0 acceptance: scenarios beyond the per-push candidate acceptance, on a disposable GitHub-hosted
// Windows or Ubuntu runner. Each run installs the same-workflow candidate (NSIS on Windows, the .deb with apt on
// Linux), drives the unmodified production UI (WebView2 over CDP, or WebKitGTK through WebKitWebDriver) with one
// shared scenario script, and checks every step by its result on disk, in Git, in the app's journals, or by starting
// the registered MCP servers. Planning uses the loopback model fixture, so provider sign-in is not covered here.
const platform = process.platform === "win32" ? "windows" : "linux";
if (platform === "windows") requireHostedWindows(); else requireDisposableLinux();
for (const name of Object.keys(process.env)) {
  if (/TOKEN|SECRET|PASSWORD|CREDENTIAL|AUTHORIZATION|API.?KEY|^ACTIONS_|^ANTHROPIC_|^OPENAI_|^MESHY_|^CODEX_HOME$/i.test(name)) delete process.env[name];
}
const exec = promisify(execFile);
const SCENARIOS = {
  "git-new": "Create with Git initialised, update an unchanged project, rerun over it, remove components, uninstall",
  "git-existing": "Import a mod with its own repository and an uncommitted edit, preserve it, refuse Initialize",
  paths: "Create in folders with spaces and non-ASCII names, Codex primary plus Cursor, OpenCode and Qoder",
  node: "Unsupported or missing Node.js is refused before any change, then setup with a supported Node.js",
  "no-git": "Initialize Git with no Git installed",
  "clean-pc": "No Git, no Python and no Node.js: Setup installs them itself, then every tool of the mod starts",
  offline: "No network for the app",
  locked: "A managed file held open while Remove components deletes it, then Undo",
  workflows: "Super Events, portraits, 3D and live testing selected together",
  "game-parts": "Windows: the parts beside the game itself, installed, switched, removed, and never over another tool's file",
  "live-tools": "Windows: a kit whose Live Tools install fails is reported on the last page, and Update everything installs them",
  keyboard: "The main path of a new mod with the keyboard only, with the focus state of every Tab stop recorded (D3)",
  "update-last": "Make a mod with the last release, install the candidate over it, update the mod, and start its tools",
  upgrade: "Install the previous release, make a mod, install the candidate over it, update the same mod (B4 before publishing)",
  repeat: "Install a new mod, repair it twice and update it once: the second run changes nothing (B7)",
  "customized-update": "A new mod the user made their own (learned notes, own skill, edited skills, own instructions), updated to an older kit and back, compared before and after",
  "customized-import": "The same on an imported mod with its own repository",
  "one-click": "Start action on the Ready and Update and repair screens with stand-in clients on PATH: detected as found, refused as unverified, nothing run or committed, command permissions switch kept per mod",
  gemini: "Gemini CLI as the main client: the official npm package stand-in on PATH is started in a terminal with the Gemini flags and the mod as its working folder, the switch changes the flags, and a gemini of another origin gets the command to run by hand",
  python: "No Python, a Python 3.8 and a supported Python: the review row, the non-blocking development tools warning and the MCP check",
  "stale-tools": "An older hoi4-agent-tools under the user prefix before the install: Setup leaves the pinned version and the MCP server answers",
};
const scenario = process.argv[2];
assert.ok(Object.hasOwn(SCENARIOS, scenario), `Unknown scenario. Use one of: ${Object.keys(SCENARIOS).join(", ")}`);
assert.ok(!(scenario === "locked" && platform !== "windows"), "The locked-file scenario uses Windows sharing modes.");
const repository = resolve(import.meta.dirname, "..");
const candidateDirectory = process.env.HOI4_E2E_CANDIDATE_DIR;
// The kit's pin test: live-tools and update-last see this commit as the kit's main, on the published installer.
const KIT_REF = process.env.HOI4_E2E_KIT_REF ?? "";
const publishedSha256 = process.env.HOI4_E2E_PUBLISHED_SHA256 ?? "";
assert.ok(candidateDirectory, "Set HOI4_E2E_CANDIDATE_DIR to the same-workflow candidate build.");
inside(repository, candidateDirectory);
const version = JSON.parse(await readFile(join(repository, "package.json"), "utf8")).version;
const revision = process.env.HOI4_E2E_CANDIDATE_REVISION ?? process.env.GITHUB_SHA;
const workRoot = await mkdtemp(join(process.env.RUNNER_TEMP ?? "/tmp", "hoi4-mod-setup-installer-e2e-"));
const profile = join(workRoot, "profile");
const modsName = scenario === "paths" ? "Mods Ünï тест" : "mods";
const mods = join(workRoot, modsName);
const output = resolve(repository, "test-results", `full-${platform}-${scenario}`);
for (const path of [output, mods, ...["home", "config", "data", "cache", "state", "temp", "blender"].map((part) => join(profile, part))]) await mkdir(path, { recursive: true });
const result = { scenario, description: SCENARIOS[scenario], platform, applicationVersion: version, sourceRevision: revision,
  ai: "deterministic loopback HTTP fixture; real provider authentication and semantic quality are not tested",
  nativeIpc: "unmodified candidate installed with its own installer; no IPC mocks or application test hooks", stages: [], steps: [], screenshots: [], success: false };
const clock = createPhaseClock();
result.phases = clock.phases;
let session;
let planner;
let executable;
let failure;
let stopApp = async () => {};
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const heading = async () => (await session.heading()) ?? "";

// A step is a checked claim with its evidence, so result.json reads as the test record.
// HARNESS: the app shows a question the test did not answer, or the test waited for words the screen does not have.
// PRODUCT: an assertion about what the app did. A harness class is a test fault until the screen proves otherwise.
async function classifyFailure(error) {
  const message = String(error?.message ?? error);
  if (!session) return "HARNESS (no app session)";
  const title = await heading().catch(() => "");
  const open = await session.run("return Boolean(document.querySelector('[role=dialog], [role=alertdialog], dialog[open]'));").catch(() => false);
  if (/^Timed out: /.test(message) && (open || title === "Resolve file conflicts")) return `HARNESS (unanswered question on "${title}")`;
  if (/^Timed out: text /.test(message)) return `HARNESS (expected wording not on "${title}")`;
  if (/^Timed out: /.test(message)) return `HARNESS OR PRODUCT (waited on "${title}")`;
  return "PRODUCT";
}
function softAssert(condition, message) { if (!condition) { (result.faults ??= []).push(message); console.log(`E2E ${platform} ${scenario}: FAULT ${message}`); } }
function step(name, evidence = {}) { result.steps.push({ name, at: new Date().toISOString(), ...evidence }); console.log(`E2E ${platform} ${scenario}: ${name}`); }
async function record(name) {
  result.stages.push({ name, at: new Date().toISOString(), heading: await heading() });
  const file = `${String(result.stages.length).padStart(2, "0")}-${name.replace(/[^a-z0-9-]/gi, "-")}.png`;
  if (await session.screenshot(join(output, file))) result.screenshots.push(file);
}
// The identity step is a summary card; its primary action reads "Next" like every other step.
async function next(name = "Next") {
  await session.click("button", name, { timeout: 180_000 });
}
// The first-run finish screen: "Setup complete" since 1.0.1, "Project ready" in earlier builds. Its hero is "Start building <name>" (earlier "<name> is ready").
const READY_TITLE = /^(Setup complete|Project ready)$/;
const READY_HERO = /^Start building .+$| is ready$/;
async function at(title, timeout = 180_000) { await session.waitUntil(async () => title instanceof RegExp ? title.test(await heading() ?? "") : (await heading()) === title, timeout, `screen "${title}" (now "${await heading()}")`); }
async function errorsShown() { return (await session.alerts()).filter((text) => /could not|unavailable|failed|error|stopped|already has|go back to|was refused/i.test(text)); }
async function footerText() { return session.run("return document.querySelector('.footer-note, footer')?.innerText ?? '';"); }

// ---------------------------------------------------------------- app install and launch
async function journalRoot() {
  async function search(directory, depth) {
    if (depth > 3 || !existsSync(directory)) return undefined;
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const path = join(directory, entry.name);
      if (entry.name === "transactions") return path;
      const deeper = await search(path, depth + 1);
      if (deeper) return deeper;
    }
    return undefined;
  }
  return search(join(profile, "data"), 0);
}
async function journals() {
  const root = await journalRoot();
  if (!root) return [];
  const values = [];
  for (const name of await readdir(root)) {
    if (!/^[a-f0-9-]{36}$/.test(name)) continue;
    try { values.push(JSON.parse(await readFile(join(root, name, "journal.json"), "utf8"))); } catch { /* A checkpoint may be replacing the JSON. */ }
  }
  return values.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

function pathWithout(names, path = process.env.PATH ?? "") {
  return path.split(delimiter).filter((entry) => entry && !names.some((name) => existsSync(join(entry, name)))).join(delimiter);
}
function linuxBaseEnvironment() {
  const keep = ["PATH", "DISPLAY", "XAUTHORITY", "DBUS_SESSION_BUS_ADDRESS", "XDG_RUNTIME_DIR", "LANG", "LC_ALL", "WEBKIT_DISABLE_DMABUF_RENDERER", "WEBKIT_DISABLE_COMPOSITING_MODE", "GDK_BACKEND", "LIBGL_ALWAYS_SOFTWARE", "NO_AT_BRIDGE"];
  const env = Object.fromEntries(keep.filter((name) => process.env[name] !== undefined).map((name) => [name, process.env[name]]));
  env.PATH = `/usr/bin:${env.PATH ?? ""}`;
  return { ...env, HOME: join(profile, "home"), XDG_CONFIG_HOME: join(profile, "config"), XDG_DATA_HOME: join(profile, "data"), XDG_CACHE_HOME: join(profile, "cache"),
    XDG_STATE_HOME: join(profile, "state"), TMPDIR: join(profile, "temp"), HOI4_MOD_SETUP_E2E: "1", TAURI_WEBVIEW_AUTOMATION: "true" };
}
// Environment changes a scenario makes for the app process (a PATH without a tool, a dead proxy).
let appOverrides = {};
function setEnv(env, name, value) {
  for (const key of Object.keys(env)) if (key.toUpperCase() === name.toUpperCase()) delete env[key];
  if (value !== undefined) env[name] = value;
}

async function launchWindows() {
  const { chromium } = await import("@playwright/test");
  const { configureHostedWebView } = await import("./released_e2e_windows.mjs");
  const { PlaywrightSession } = await import("./acceptance_windows_session.mjs");
  const port = await freePort();
  const env = cleanAppEnvironment(profile, port, join(profile, `webview-${result.stages.length}`));
  for (const [name, value] of Object.entries(appOverrides)) setEnv(env, name, value);
  const clearPolicy = await configureHostedWebView(env);
  const app = spawn(executable, [], { cwd: workRoot, env, stdio: "ignore", windowsHide: true });
  await new Promise((done, reject) => { app.once("spawn", done); app.once("error", reject); });
  let browser;
  const waitUntil = async (check, ms, label) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await check(); if (v) return v; await pause(500); } throw new Error(`Timed out: ${label}`); };
  await waitUntil(async () => {
    if (app.exitCode !== null) throw new Error("The installed app exited before WebView2 was ready.");
    try { return (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) })).ok; } catch { return false; }
  }, 90_000, "WebView2 CDP readiness");
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = await waitUntil(async () => browser.contexts().flatMap((context) => context.pages()).find((candidate) => /^https?:\/\/tauri\.localhost\/?/.test(candidate.url())), 30_000, "production Tauri page");
  page.on("pageerror", (error) => { (result.pageErrors ??= []).length < 20 && result.pageErrors.push(error.message.slice(0, 500)); });
  stopApp = async () => {
    await stopOwnedSession(async () => {
      if (app.exitCode === null && app.signalCode === null) {
        const { resolveNativeSystemExecutable } = await import("./windows_installer_registry.mjs");
        await exec(resolveNativeSystemExecutable("taskkill.exe"), ["/PID", String(app.pid), "/T", "/F"], { windowsHide: true, timeout: 20_000 }).catch(() => {});
        await waitUntil(() => app.exitCode !== null || app.signalCode !== null, 20_000, "owned app exit");
      }
    }, async () => { await browser?.close(); }, async () => { await clearPolicy(); });
    stopApp = async () => {};
  };
  return new PlaywrightSession(page);
}
async function launchLinux() {
  const env = linuxBaseEnvironment();
  for (const [name, value] of Object.entries(appOverrides)) setEnv(env, name, value);
  const started = await WebDriverSession.start({ binary: executable, env, cwd: workRoot });
  stopApp = async () => { await started.close().catch(() => {}); stopApp = async () => {}; await pause(1000); };
  return started;
}
// A picture every 90 seconds while a scenario runs, so a slow or stuck screen can be looked at afterwards.
let tickTimer;
let tickCount = 0;
function startTicks() {
  if (tickTimer || process.env.E2E_TICKS === "0") return;
  tickTimer = setInterval(async () => {
    if (!session || tickCount >= 60) return;
    tickCount += 1;
    try { await session.screenshot(join(output, `tick-${String(tickCount).padStart(2, "0")}.png`)); result.ticks = [...(result.ticks ?? []), { n: tickCount, at: new Date().toISOString(), heading: await heading() }].slice(-60); } catch { /* best effort */ }
  }, 90_000);
  tickTimer.unref();
}
async function launch() {
  startTicks();
  await stopApp();
  session = await clock.measure("launch to first screen", async () => {
    const started = platform === "windows" ? await launchWindows() : await launchLinux();
    await started.waitUntil(async () => (await started.heading()) === "Start a mod project", 90_000, "first screen");
    return started;
  });
  await record("welcome");
}

async function withInstalledApp(body) {
  if (platform === "windows") {
    const { assertWindowsInstallerRegistryIsClean, cleanupWindowsInstallerRegistry, uninstallKey, windowsRegistry } = await import("./windows_installer_registry.mjs");
    const published = join(candidateDirectory, "HOI4-Mod-Setup-windows-x64-setup.exe");
    const candidate = publishedSha256 ? { installer: published, sha256: publishedSha256, size: statSync(published).size } : await verifiedCandidate(candidateDirectory, version, revision);
    const installer = join(workRoot, "installer.exe");
    await copyFile(candidate.installer, installer);
    assert.equal(await fileHash(installer), candidate.sha256);
    result.installer = { sha256: candidate.sha256, size: candidate.size };
    const installRoot = join(workRoot, "installed");
    await assertWindowsInstallerRegistryIsClean();
    let bodyFailure;
    try {
      await exec(installer, ["/S", `/D=${installRoot}`], { windowsHide: true, timeout: 120_000 });
      executable = join(installRoot, "hoi4-mod-setup.exe");
      assert.ok(existsSync(executable));
      result.executableSha256 = await fileHash(executable);
      await body();
    } catch (error) { bodyFailure = error; }
    try {
      await stopApp();
      const uninstaller = existsSync(installRoot) ? (await readdir(installRoot)).find((name) => /^uninstall.*\.exe$/i.test(name)) : undefined;
      if (uninstaller) {
        await exec(join(installRoot, uninstaller), ["/S"], { windowsHide: true, timeout: 120_000 });
        for (let i = 0; i < 120 && existsSync(executable); i += 1) await pause(500);
        for (let i = 0; i < 120 && await windowsRegistry.keyExists(uninstallKey); i += 1) await pause(500);
        assert.ok(!existsSync(executable), "the uninstaller left the app");
        assert.ok(!await windowsRegistry.keyExists(uninstallKey), "the uninstaller left its registration");
      }
      await cleanupWindowsInstallerRegistry({ workRoot, installRoot, tempRoot: process.env.RUNNER_TEMP });
      result.uninstalled = true;
    } catch (error) { bodyFailure ??= error; result.cleanupError = String(error.message).slice(0, 800); }
    if (bodyFailure) throw bodyFailure;
  } else {
    const { withLinuxDebInstallation } = await import("./linux_installer_registry.mjs");
    const candidate = await verifiedCandidate(candidateDirectory, version, revision, { platform: "Linux", bundle: "appimage,deb", installer: /^packages\/deb\/[^/]+\.deb$/i });
    result.installer = { sha256: candidate.sha256, size: candidate.size };
    await withLinuxDebInstallation(candidate.installer, async (binary) => {
      executable = binary;
      result.executableSha256 = await fileHash(executable);
      try { await body(); } finally { await stopApp(); }
    }, { useApt: true });
    result.uninstalled = true;
  }
}

// ---------------------------------------------------------------- wizard steps
async function connectLocal() {
  // Newer releases keep the free assistant's settings behind a closed disclosure.
  // The Setup assistant card shows the provider select outside the free mode.
  await session.run("const d = document.querySelector('details.provider-choice'); if (d) d.open = true; const tile = [...document.querySelectorAll('button.setup-mode-tile')].find((b) => b.textContent.includes('API key')); if (tile) tile.click();");
  await session.selectOption("AI provider", "local");
  await session.fill("Model", "e2e-planner");
  await session.fill("Local model address", planner.endpoint);
  await session.click("button", /^(Connect|Check) Local model$/);
  await next("Continue");
}
async function approveSuggestions() {
  await session.click("button", "Confirm Local model suggestions", { timeout: 180_000 });
  await session.textVisible("Local model suggestions confirmed");
}
async function createNew({ name, project, launcher }) {
  currentProject = project;
  await session.click("button", /^Create new mod/);
  await connectLocal();
  await at("Describe the mod");
  await session.fill("Mod name", name);
  await session.fill("Mod description", "An alternative-history mod focused on diplomacy in Europe.");
  await clock.measure("planning with the loopback model", async () => { await next(); await at("Project identity"); });
  // Since 1.0 the identity fields sit behind "Edit details", and "Next" confirms the suggestions in one click.
  const oneClick = /Edit details/.test(await session.text());
  if (oneClick) await session.clickText("Edit details");
  await session.fill("Project folder", project);
  await session.clickText("Launcher file location");
  await session.fill("Launcher descriptor path", launcher);
  if (!oneClick) await approveSuggestions();
  await record("identity");
}
async function importExisting(project, { expectExisting = false } = {}) {
  currentProject = project;
  await session.click("button", /^Import existing mod/);
  await connectLocal();
  await session.waitUntil(async () => ["Project identity", "Choose the mod folder"].includes(await heading()), 60_000, "mod folder screen");
  await session.fill("Project folder", project);
  await next();
  await session.waitUntil(async () => /^(Scan(ning project| complete| incomplete)|Confirm scan findings)$/.test(await heading() ?? ""), 120_000, "scan");
  if (/^Scan(ning project| complete| incomplete)$/.test(await heading() ?? "")) { await session.waitUntil(() => session.isEnabled("button", "Next"), 300_000, "scan done"); await next(); }
  await at("Confirm scan findings");
  await record("findings");
  if (expectExisting) return;
  await next("Review with Local model");
  await approveSuggestions();
  await next();
}
async function chooseEnvironments(primary, additional = []) {
  // "Coding environments" is the 0.9.8 name of this screen (upgrade scenario).
  await at(/^Coding (clients|environments)$/);
  // Since 1.0 every client is one checkbox in the "Coding clients" group, with a Main client choice when several are ticked.
  const scope = '[aria-label="Coding clients"]';
  if (await session.has("radio", new RegExp(`^${primary}(\\s|$)`))) {
    // Before 1.0 (upgrade scenario): a Primary radio group, then Additional checkboxes.
    await session.check("radio", new RegExp(`^${primary}(\\s|$)`));
    for (const label of additional) await session.check("checkbox", new RegExp(`^${label}(\\s|$)`));
  } else {
    for (const label of [primary, ...additional]) {
      const name = new RegExp(`^${label}(\\s|$)`);
      // Since 1.0.1 the less used clients are behind "Show N more clients".
      if (!await session.has("checkbox", name, scope) && await session.has("button", /^Show \d+ more clients?$/)) await session.click("button", /^Show \d+ more clients?$/);
      if (await session.isChecked("checkbox", name, { scope })) continue;
      await session.run("arguments[0].click();", await session.element("checkbox", name, { scope }));
      // Since 1.0 a client Setup did not find on this computer is asked about once. The user keeps it.
      if (await session.has("button", "Use it anyway")) {
        (result.missingClientQuestions ??= []).push(label);
        await session.click("button", "Use it anyway");
      }
      assert.equal(await session.isChecked("checkbox", name, { scope }), true, `${label} did not stay ticked`);
    }
    // Claude Code stays ticked as the default Main client, so a first client other than Claude Code must be made Main too.
    if (additional.length || await session.has("combobox", "Main client")) await session.selectOption("Main client", CLIENT_IDS[primary] ?? primary);
  }
  await record("environments");
  // Image generation is its own step after the coding clients. Early 1.0 candidates put it on the same page,
  // so the run moves on only when this page has no image checkbox.
  if (!await session.has("checkbox", /Install hoi4-imagegen/)) await next();
}
const CLIENT_IDS = { "Claude Code": "claude_code", Codex: "codex", Cursor: "cursor", OpenCode: "opencode", Qoder: "qoder", "Gemini CLI": "gemini_cli" };
async function chooseImage(install = true) {
  if (await heading() !== "Coding clients") await at("Image generation");
  await session.check("checkbox", /Install hoi4-imagegen/, install, { timeout: 180_000 });
  await next();
  await at("Choose what to install");
  await record("components"); await next();
}
async function chooseWorkflows(switches = [], live) {
  await at("Optional workflows");
  for (const name of switches) await session.check("switch", new RegExp(`^${name}`));
  await record("workflows"); await next();
  for (let guard = 0; guard < 6; guard += 1) {
    await session.waitUntil(async () => /^(Live testing|3D models? workflow|MCP and credentials|Choose Git setup)$/.test(await heading()), 60_000, "screen after workflows");
    const title = await heading();
    if (title === "Choose Git setup") return;
    if (title === "Live testing") {
      await session.check("radio", live ?? /^None /);
      if (live && /Clausewitz/.test(String(live))) await session.check("checkbox", /^I confirm a compatible Linux game/);
      await record("live-testing"); await next();
    } else if (/^3D models? workflow$/.test(title)) { await record("mesh"); await session.click("button", "Configure later"); }
    else { await record("integrations"); await next(); }
  }
}
// Every fresh install with Git initialised and an initial commit must leave a clean tree, whatever agents were chosen.
let gitCommitExpected = false;
let previousReleaseRunning = false;
let currentProject;
async function chooseGit(mode, { initialCommit = true } = {}) {
  gitCommitExpected = mode === "initialize" && initialCommit;
  await at("Choose Git setup");
  const label = { initialize: /^Initialize a Git repository/, preserve: /^Preserve the existing repository/, skip: /^Skip Git setup/ }[mode];
  await session.check("radio", label);
  // Since 1.0.1 the branch and the first commit are asked only for a new repository. They never applied to an existing one.
  if (mode === "initialize") await session.selectOption("Initial commit", initialCommit ? "after-validation" : "none");
  await record(`git-${mode}`); await next();
}
// Wait for the reviewed plan. Returns "ready" with the apply button enabled, or the refusal text shown instead.
async function waitForReview(maintenance, { conflicts = "fail" } = {}) {
  let refusal;
  let unexpectedConflict;
  await clock.measure(maintenance ? "maintenance: resolve, download, verify and review" : "resolve, download, verify and review", () => session.waitUntil(async () => {
    const title = await heading();
    if (title === "Resolve file conflicts") {
      if (conflicts === "fail") { unexpectedConflict = (await session.text()).slice(0, 1200); return true; }
      return "conflict";
    }
    const label = reviewedApplyLabel(title, maintenance);
    if (label && await session.isEnabled("button", label)) return true;
    const errors = await errorsShown();
    if (errors.length) { refusal = errors.join(" "); return true; }
    const note = await footerText();
    if (/nothing was changed|could not be|unavailable/i.test(note) && !/preparing/i.test(note)) { refusal = note; return true; }
    if (/\bis missing\b.*Check again/i.test(note) && await session.isEnabled("button", "Check again").catch(() => false)) { refusal = `blocked: ${note}`; return true; }
    // Since 1.0 the footer names the blocking tool: "Install Node.js for HOI4 Agent Tools to continue, or go Back ...".
    if (/^Install .+ to continue/i.test(note.trim()) && await session.isEnabled("button", "Check again").catch(() => false)) { refusal = `blocked: ${note}`; return true; }
    return false;
  }, 15 * 60_000, "reviewed plan"));
  await record(maintenance ? "maintenance-review" : "dry-run");
  if (unexpectedConflict) throw new Error(`Unexpected conflicts: ${unexpectedConflict}`);
  return refusal;
}
async function completedJournal(previousIds, kind = "installation") {
  return session.waitUntil(async () => {
    const journal = (await journals()).findLast((item) => !previousIds.includes(item.transaction_id) && item.transaction_kind === kind);
    if (journal?.state === "interrupted") throw new Error(`Transaction interrupted: ${journal.error?.message ?? journal.last_checkpoint}`);
    if (journal?.state === "completed") return journal;
    const errors = await errorsShown();
    if (errors.length && !journal) throw new Error(errors.join(" ").slice(0, 1500));
    return false;
  }, 20 * 60_000, "transaction completion");
}
// The rows under Readiness details on the Ready screen, opened if needed, or "" when the screen has none.
async function readinessDetails() {
  const opened = await session.run(`
    const details = [...document.querySelectorAll("details")].find((item) => item.querySelector("summary")?.innerText.trim() === "Readiness details");
    if (!details) return false;
    details.open = true;
    return true;`);
  if (!opened) return "";
  return session.waitUntil(() => session.run(`
    const details = [...document.querySelectorAll("details")].find((item) => item.querySelector("summary")?.innerText.trim() === "Readiness details");
    // The checks open on five rows; expand them all, then read label and status of every row.
    const more = details?.querySelector(".expandable-list-toggle");
    if (more && more.getAttribute("aria-expanded") !== "true") more.click();
    const rows = [...(details?.querySelectorAll("[data-check-id]") ?? [])].map((row) => [row.dataset.checkLabel, row.dataset.checkStatus].filter(Boolean).join(" | "));
    return rows.length ? rows.join("\\n") : false;`), 60_000, "Readiness details rows");
}
// `needsReview`: the install completes, but the Ready screen must say the mod needs review (a tools install left
// for Repair). Its core readiness in the transaction report is still checked.
async function applyAndReady(maintenance = false, { needsReview = false, title = READY_TITLE } = {}) {
  const previousIds = (await journals()).map((item) => item.transaction_id);
  const label = reviewedApplyLabel(await heading(), maintenance);
  assert.ok(label, `No reviewed-plan action on "${await heading()}"`);
  await next(label);
  const journal = await clock.measure(maintenance ? "maintenance: apply" : "install: apply", () => completedJournal(previousIds));
  assert.equal(journal.stages.length, 12);
  assert.ok(journal.stages.every((stage) => stage.status === "complete"));
  // Since 1.0.1 Setup goes on by itself after the install. An earlier release still waits for Continue.
  // Before that the kit's own command prepares its Python packages, which took 75 seconds on a slow Windows machine.
  if (!maintenance) {
    await session.waitUntil(async () => (await heading()) !== "Installing components" || await session.isEnabled("button", "Continue").catch(() => false), 300_000, "the install screen to finish");
    if ((await heading()) === "Installing components") await next("Continue");
  }
  // A first run ends on "Setup complete"; a Manage run ends on its result ("Updated to X", "Repair complete").
  if (maintenance) await at(/^(Your mod is up to date|Updated to .+|Update complete|Repair complete|Reinstall complete|Components removed)$/);
  else await at(title);
  await session.waitUntil(async () => maintenance ? true : (needsReview ? /\bneeds review\b/ : /\bis ready\b|\bStart building\b/).test(await session.text()), 120_000, needsReview ? "needs review heading" : "ready heading")
    .catch(async (error) => {
      // An unexpected "needs review": open Readiness details and keep what they say, so the failure names its cause.
      const details = await readinessDetails().catch((detailError) => `HARNESS: Readiness details could not be read: ${detailError.message}`);
      if (details) result.readinessDetails = details;
      throw new Error(`${error.message}${details ? `; Readiness details: ${details.slice(0, 1500)}` : ""}`);
    });
  const readiness = JSON.parse(await readFile(join(await journalRoot(), journal.transaction_id, "readiness-report.json"), "utf8"));
  result.readinessChecks = readiness.checks.map((check) => ({ id: check.id, status: check.status, blocking: check.blocking, message: String(check.message ?? "").slice(0, 200) }));
  assert.equal(readiness.core_ready, true, `core readiness: ${JSON.stringify(result.readinessChecks.filter((check) => check.status !== "pass"))}`);
  await record(maintenance ? "maintenance-ready" : "installed-ready");
  if (!maintenance && gitCommitExpected && currentProject && !previousReleaseRunning) {
    const dirty = (await git(currentProject, ["status", "--porcelain", "--untracked-files=all"])).trim().split("\n").filter(Boolean);
    if (dirty.length) (result.dirtyAfterInstall ??= []).push({ count: dirty.length, first: dirty.slice(0, 20) });
    softAssert(dirty.length === 0, `a fresh install with Git left ${dirty.length} files outside the first commit, first ${dirty.slice(0, 3).join(", ")}`);
  }
  return { journal, readiness };
}
async function dataSnapshot(root) {
  const { lstat, readlink } = await import("node:fs/promises");
  const files = new Map();
  async function walk(directory, depth) {
    if (depth > 40 || files.size > 200_000) throw new Error("HARNESS: app data inventory exceeded its bound.");
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      const key = path.slice(root.length + 1).replaceAll("\\", "/");
      const meta = await lstat(path);
      if (meta.isSymbolicLink()) files.set(key, { link: await readlink(path) });
      else if (meta.isDirectory()) await walk(path, depth + 1);
      else if (meta.isFile()) files.set(key, { size: meta.size });
    }
  }
  if (existsSync(root)) await walk(root, 0);
  return files;
}
async function readJson(path) { return JSON.parse(await readFile(path, "utf8")); }
// A managed file the user has not touched must still have the hash the lock recorded for it. A mismatch right after an
// install makes the next update treat the file as the user's own edit.
async function lockDrift(project) {
  const lock = await lockOf(project);
  const drift = [];
  for (const file of lock.files) {
    if (file.external || file.preserved_local) continue;
    const path = join(project, file.path);
    if (!existsSync(path)) { drift.push({ path: file.path, installed: file.installed_sha256, actual: "missing" }); continue; }
    const actual = await fileHash(path);
    if (actual !== file.installed_sha256) drift.push({ path: file.path, installed: file.installed_sha256.slice(0, 12), actual: actual.slice(0, 12) });
  }
  return drift;
}
async function lockOf(project) { return readJson(join(project, ".hoi4-mod-setup/install.lock.json")); }
// clean-pc reads the repository with the Git that Setup installed: its installer may replace the runner's own copy.
let installedGit;
async function git(cwd, args, options = {}) {
  const { stdout } = await exec(installedGit && existsSync(installedGit) ? installedGit : "git", ["-c", "core.autocrlf=false", "-c", "core.quotepath=false", ...args], { cwd, timeout: 60_000, maxBuffer: 16 * 1024 * 1024, ...options });
  return stdout;
}
async function openMaintenance() {
  await session.click("button", "Manage installation");
  await at("Update and repair");
}
// Since 1.0 Update and repair opens a task picker. Open one task page by its tile name.
async function maintenanceTask(tile) {
  if (await session.has("button", /All tasks/)) await session.click("button", /All tasks/);
  await session.click("button", new RegExp(`^${tile}`));
}
async function reanalyse() {
  await session.click("button", "Scan the project");
  await session.click("button", "Run Local model reanalysis", { timeout: 180_000 });
  await approveSuggestions();
}
async function assertMcpWorks(project, env) {
  await assertAgentToolsProfiles(project);
  result.mcpServers = await clock.measure("MCP servers connect and mod index", () => assertProjectMcpServersWork(project, env ? { env } : {}));
  step("every .mcp.json server answered initialize and tools/list, and the Agent Tools mod index returned content", { servers: result.mcpServers });
}
function assertLauncherPoints(launcherText, project) {
  const encoded = launcherText.match(/^path=(".*")$/m)?.[1];
  assert.ok(encoded, "launcher has no path line");
  const actual = resolve(JSON.parse(encoded));
  assert.equal(platform === "windows" ? actual.toLowerCase() : actual, platform === "windows" ? resolve(project).toLowerCase() : resolve(project));
}
// B7: running an operation twice changes nothing the second time.
function diffInventories(before, after) {
  const changes = [];
  for (const [path, value] of after) {
    const old = before.get(path);
    if (!old) changes.push(`added ${path}`);
    else if (old.sha256 !== value.sha256) changes.push(`changed ${path}`);
  }
  for (const path of before.keys()) if (!after.has(path)) changes.push(`removed ${path}`);
  return changes;
}
// The lock names the time and transaction of each run. Everything else in it must stay identical.
function stableLock(value) {
  if (Array.isArray(value)) return value.filter((item) => !(typeof item === "string" && /^transactions\/.*rollback-record\.json$/.test(item))).map(stableLock);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([key]) => !/(^|_)(at|time|timestamp|transaction_id|created|updated)$|_at$|^transaction|^reason$/i.test(key)).map(([key, item]) => [key, stableLock(item)]));
  return value;
}
async function projectState(project) {
  const files = await snapshot(project);
  const lock = JSON.parse(await readFile(join(project, ".hoi4-mod-setup/install.lock.json"), "utf8"));
  files.delete(".hoi4-mod-setup/install.lock.json");
  const config = {};
  for (const name of [".mcp.json", ".codex/config.toml"]) config[name] = existsSync(join(project, name)) ? await readFile(join(project, name), "utf8") : null;
  const texts = new Map();
  for (const [path, meta] of files) {
    if (meta.size <= 65_536 && /(^|\/)\.[^/]+$|\.(md|toml|json|txt|yml|yaml)$/.test(path)) texts.set(path, await readFile(join(project, path), "utf8"));
  }
  return { files, lock: JSON.stringify(stableLock(lock), null, 1), config, texts };
}
function lineDiff(before = "", after = "") {
  const a = before.split("\n"), b = after.split("\n");
  const out = [];
  for (let i = 0; i < Math.max(a.length, b.length) && out.length < 40; i += 1) {
    if (a[i] !== b[i]) out.push(`${i + 1}: -${JSON.stringify(a[i] ?? null)} +${JSON.stringify(b[i] ?? null)}`);
  }
  return out;
}
function assertSameState(label, before, after) {
  const changedFiles = diffInventories(before.files, after.files);
  if (changedFiles.length) {
    (result.fileDiffs ??= []).push({ label, files: changedFiles.slice(0, 20).map((entry) => {
      const path = String(entry).replace(/^(changed|added|removed) /, "");
      return { entry, diff: before.texts?.has(path) || after.texts?.has(path) ? lineDiff(before.texts?.get(path), after.texts?.get(path)) : "binary or large" };
    }) });
  }
  assert.deepEqual(changedFiles, [], `${label}: files changed`);
  assert.equal(after.config[".mcp.json"], before.config[".mcp.json"], `${label}: .mcp.json changed`);
  assert.equal(after.config[".codex/config.toml"], before.config[".codex/config.toml"], `${label}: .codex/config.toml changed`);
  if (after.lock !== before.lock) {
    const was = before.lock.split(/\r?\n/), now = after.lock.split(/\r?\n/);
    const count = (lines) => lines.reduce((map, line) => map.set(line, (map.get(line) ?? 0) + 1), new Map());
    const minus = (a, b) => [...count(a)].flatMap(([line, n]) => Array(Math.max(0, n - (count(b).get(line) ?? 0))).fill(line));
    const removed = minus(was, now).slice(0, 40), added = minus(now, was).slice(0, 40);
    (result.lockDiffs ??= []).push({ label, removed, added, reorderedOnly: removed.length === 0 && added.length === 0 });
    if (removed.length === 0 && added.length === 0) { step(`${label}: the lock lists the same entries in another order`); return; }
    softAssert(false, `${label}: the lock changed apart from its time and transaction fields (${removed.length} lines removed, ${added.length} added; see lockDiffs)`);
  }
}
async function scenarioRepeat() {
  const project = join(mods, "repeat_acceptance_mod");
  const launcher = join(mods, "repeat_acceptance_mod.mod");
  planner = await startPlannerFixture({ projectName: "Repeat Acceptance Mod" });
  await launch();
  await createNew({ name: "Repeat Acceptance Mod", project, launcher });
  await next();
  // E2E_REPEAT_CODEX=0 and E2E_REPEAT_IMAGE=0 isolate which part causes a difference.
  await chooseEnvironments("Claude Code", process.env.E2E_REPEAT_CODEX === "0" ? [] : ["Codex"]);
  await chooseImage(process.env.E2E_REPEAT_IMAGE !== "0");
  await chooseWorkflows();
  await chooseGit("skip");
  assert.equal(await waitForReview(false), undefined);
  await applyAndReady();
  const installed = await projectState(project);
  const drift = await lockDrift(project);
  if (drift.length) result.lockDrift = drift;
  softAssert(drift.length === 0, `right after a fresh install ${drift.length} managed files differ from the hash the lock recorded: ${drift.map((item) => item.path).slice(0, 8).join(", ")}`);
  step("new mod installed", { files: installed.files.size });
  const states = [installed];
  for (const round of [1, 2]) {
    await stopApp(); await launch();
    await importExisting(project, { expectExisting: true });
    await session.click("button", "Repair or add workflows"); await at("Update and repair");
    await session.click("button", /^Repair installation/);
    assert.equal(await waitForReview(true), undefined);
    await applyAndReady(true);
    const state = await projectState(project);
    assertSameState(`repair ${round} against the first install`, installed, state);
    states.push(state);
    step(`repair ${round} changed no file, no .mcp.json or .codex/config.toml byte, and nothing in the lock but its time and transaction fields`, { files: state.files.size });
  }
  if (process.env.E2E_REPEAT_CODEX !== "0") await assertMcpWorks(project);
  // An update over the repaired project must also leave it as it is. Latest is resolved when the update runs, and
  // the kit's main can move during the run (kit PR 315 merged mid-run in 50485151093), so the update targets the
  // commit the project was installed from.
  const installedRevision = (await lockOf(project)).source?.revision;
  assert.match(String(installedRevision), /^[0-9a-f]{40}$/, "HARNESS: the lock names no installed source revision");
  await stopApp(); await launch();
  await importExisting(project, { expectExisting: true });
  await session.click("button", "Repair or add workflows"); await at("Update and repair");
  await maintenanceTask("Update everything");
  await session.selectOption("Target version", "pinned_commit");
  await session.fill("Commit", installedRevision);
  await reanalyse();
  await session.click("button", /^Review changes/);
  assert.equal(await waitForReview(true), undefined);
  const lockBeforeUpdate = await lockOf(project);
  await applyAndReady(true);
  const lockAfterUpdate = await lockOf(project);
  const baseBefore = new Map(lockBeforeUpdate.files.map((file) => [file.path, file.base_sha256 ?? null]));
  result.baseChanges = lockAfterUpdate.files.filter((file) => baseBefore.has(file.path) && baseBefore.get(file.path) !== (file.base_sha256 ?? null))
    .map((file) => ({ path: file.path, before: baseBefore.get(file.path), after: file.base_sha256 ?? null, sha256: file.sha256 ?? null, preserved_local: Boolean(file.preserved_local), external: Boolean(file.external) }));
  // Check for updates runs a maintenance re-analysis and records it (analysis_id, analysis_purpose and its hashes).
  const dropAnalysis = (value) => Array.isArray(value) ? value.map(dropAnalysis) : value && typeof value === "object"
    ? Object.fromEntries(Object.entries(value).filter(([key]) => !/^analysis_|^(evidence|input|output)_sha256$/.test(key)).map(([key, inner]) => [key, dropAnalysis(inner)])) : value;
  const withoutAnalysis = (state) => ({ ...state, lock: JSON.stringify(dropAnalysis(JSON.parse(state.lock)), null, 1) });
  assert.equal(lockAfterUpdate.source?.revision, installedRevision, "the pinned update did not stay on the installed revision");
  // The target the user picked (Latest or a pinned commit) is recorded as the source mode and requested ref.
  const withoutTarget = (state) => { const lock = JSON.parse(state.lock); if (lock.source) { delete lock.source.mode; delete lock.source.requested_ref; delete lock.source.release; } return { ...state, lock: JSON.stringify(lock, null, 1) }; };
  assertSameState("Check for updates after two repairs", withoutTarget(withoutAnalysis(installed)), withoutTarget(withoutAnalysis(await projectState(project))));
  step("Check for updates to the installed revision after two repairs changed nothing", { revision: installedRevision });
}
// B4 before a release is published: the updater runs the new installer over the old install, so do exactly that.
async function installDeb(path) {
  await exec("/usr/bin/sudo", ["-n", "/usr/bin/env", "DEBIAN_FRONTEND=noninteractive", "/usr/bin/apt-get", "install", "-y", "--allow-downgrades", path], { timeout: 600_000, maxBuffer: 16 * 1024 * 1024 });
  const { stdout } = await exec("/usr/bin/dpkg-query", ["-W", "-f=${Package} ${Version}\n"], { maxBuffer: 16 * 1024 * 1024 });
  return stdout.split("\n").find((line) => /^hoi4/i.test(line));
}
// Windows: the job installed the candidate, so remove it, install the previous release, then the candidate over it
// with the same silent installer a user's update runs. The install folder stays the same, so the app's data and
// the mod made by the previous release are what the candidate meets.
async function windowsUninstallCandidate() {
  const installRoot = dirname(executable);
  const uninstaller = (await readdir(installRoot)).find((name) => /^uninstall.*\.exe$/i.test(name));
  assert.ok(uninstaller, "the candidate's uninstaller is missing");
  await exec(join(installRoot, uninstaller), ["/S"], { windowsHide: true, timeout: 120_000 });
  for (let i = 0; i < 120 && existsSync(executable); i += 1) await pause(500);
  assert.ok(!existsSync(executable), "the candidate did not uninstall before the previous release");
}
async function windowsInstall(installer, options = ["/S", `/D=${dirname(executable)}`]) {
  await exec(installer, options, { windowsHide: true, timeout: 180_000 });
  for (let i = 0; i < 60 && !existsSync(executable); i += 1) await pause(500);
  assert.ok(existsSync(executable), `the installer did not leave the app: ${installer}`);
  const { stdout } = await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "(Get-Item -LiteralPath $env:TARGET).VersionInfo.ProductVersion"],
    { env: { ...process.env, TARGET: executable }, windowsHide: true, timeout: 30_000 });
  return stdout.trim();
}
// Call one of the app's own commands from its page, the way its screens do.
// The answer has no "error" field: the Linux driver client reads one as its own failure.
async function invokeApp(command, args = {}) {
  await session.run("window.__e2eInvoke = undefined; window.__TAURI_INTERNALS__.invoke(arguments[0], arguments[1]).then((value) => { window.__e2eInvoke = { value: value ?? null }; }, (error) => { window.__e2eInvoke = { refusal: String(error?.message ?? error) }; }); return true;", command, args);
  await session.waitUntil(() => session.run("return Boolean(window.__e2eInvoke);"), 180_000, `${command} answers`);
  return session.run("return window.__e2eInvoke;");
}
// Keys go to the system's own credential store. Every value here is made up.
const SAVED_KEYS = [["openai_api", "api_key"], ["gemini_api", "api_key"], ["fal_ai", "api_key"]];
async function savedKeys() {
  const found = {};
  for (const [provider, field] of SAVED_KEYS) {
    const answer = await invokeApp("image_generation_credential_status", { provider, field });
    found[provider] = answer.value?.reference ?? null;
  }
  const meshy = await invokeApp("meshy_credential_status");
  found.meshy = meshy.value?.reference ?? null;
  return found;
}
// A hosted Linux runner has no unlocked credential store, so the scenario starts one for its own session.
async function startLinuxCredentialStore() {
  if (platform !== "linux") return;
  const daemon = spawn("/usr/bin/gnome-keyring-daemon", ["--foreground", "--unlock", "--components=secrets"], { stdio: ["pipe", "ignore", "ignore"] });
  daemon.unref();
  daemon.stdin.end("synthetic-keyring-unlock-password");
  await pause(3000);
  assert.equal(daemon.exitCode, null, "HARNESS: the credential store did not start");
}
// The last kit commit before the publisher's GitHub account was renamed: mods made by 0.9.8 carry its name.
const KIT_BEFORE_RENAME = "b9a09aa2e";
const FORMER_SOURCE = "klimPaskov/Agentic-HOI4-Modding";
const CURRENT_SOURCE = "hoopsmc/Agentic-HOI4-Modding";
// The last kit commit that installs hoi4-imagegen 1.0.0. A mod made from it gets a newer picture tool with the update.
const KIT_WITH_OLDER_PICTURE_TOOL = "61bd75651f76cc704c26c4d525a30910b6d0fce0";
// 0.9.8 looks for an update once, right after its start, and installs a newer release by itself. This scenario needs
// it to stay 0.9.8, so github.com cannot be reached during that moment. Hosted runners only: it edits the hosts file.
async function launchWithoutUpdate() {
  assert.equal(process.env.GITHUB_ACTIONS, "true", "the upgrade scenario edits the hosts file, so it runs only on a hosted runner");
  const hosts = platform === "windows" ? join(process.env.SystemRoot, "System32", "drivers", "etc", "hosts") : "/etc/hosts";
  const original = await readFile(hosts, "utf8");
  const write = async (text) => {
    if (platform === "windows") {
      await writeFile(hosts, text);
      await exec("ipconfig.exe", ["/flushdns"], { windowsHide: true, timeout: 30_000 });
      return;
    }
    const staged = join(workRoot, "hosts");
    await writeFile(staged, text);
    await exec("/usr/bin/sudo", ["-n", "/usr/bin/cp", staged, hosts], { timeout: 30_000 });
  };
  await write(`${original.trimEnd()}\n127.0.0.1 github.com\n::1 github.com\n`);
  try {
    await launch();
    await pause(10_000);
  } finally {
    await write(original);
  }
}
// ---------------------------------------------------------------- the kit's pin test
// What a user has after an install or an update: the pinned version, a server that answers and no blocking fault.
async function assertLiveTools(project, pin) {
  const live = (await lockOf(project)).optional_workflows["workflow.live_tools"];
  assert.equal(live.state, "ready", `Live Tools: ${live.reason}`);
  const installed = (await readJson(join(profile, "data", "hoi4-live-tools", "install.json"))).version;
  assert.equal(installed, pin, "the installed Live Tools is not the version the kit commit pins");
  const blocking = result.readinessChecks.filter((check) => check.blocking && check.status !== "pass");
  assert.deepEqual(blocking, [], "Readiness has a blocking fault");
  await assertMcpWorks(project);
  assert.ok(result.mcpServers["hoi4-live"]?.tools > 0, "HOI4 Live Tools is not registered in the mod");
  return installed;
}
async function makeLiveMod(name, project, launcher) {
  planner = await startPlannerFixture({ projectName: name });
  await launchWithoutUpdate();
  await createNew({ name, project, launcher });
  await next();
  await chooseEnvironments("Claude Code", ["Codex"]);
  await chooseImage(false);
  await chooseWorkflows(["HOI4 Live"], /^HOI4 Live Tools/);
  await chooseGit("skip");
  assert.equal(await waitForReview(false), undefined);
  await applyAndReady();
}
async function updateEverything(project) {
  await stopApp(); await launchWithoutUpdate();
  await importExisting(project, { expectExisting: true });
  await session.click("button", "Repair or add workflows"); await at("Update and repair");
  await maintenanceTask("Update everything");
  await reanalyse();
  await session.click("button", /^Review changes/);
  assert.equal(await waitForReview(true), undefined);
  await applyAndReady(true);
}
async function kitUnderTest() {
  const kit = await mkdtemp(join(dirname(workRoot), "k-"));
  const commit = await cloneKit(kit, KIT_REF);
  const pin = await pinOf(kit);
  result.kit = { ref: KIT_REF, commit, liveTools: pin, todaysMain: await pinOf(kit, "origin/main") };
  step("the kit commit under test", result.kit);
  return { kit, commit, pin };
}
async function scenarioPinNewMod() {
  const { kit, commit, pin } = await kitUnderTest();
  const project = join(mods, "pin_new_mod");
  appOverrides = { HOI4_MOD_SETUP_SOURCE_REPOSITORY: kit };
  await makeLiveMod("Pin New Mod", project, join(mods, "pin_new_mod.mod"));
  assert.equal((await lockOf(project)).source.revision, commit, "the mod is not from the kit commit under test");
  step("a new mod with Live Tools ticked has the pinned version", { liveTools: await assertLiveTools(project, pin) });
}
async function scenarioPinUpdate() {
  const { kit, commit, pin } = await kitUnderTest();
  const project = join(mods, "pin_update_mod");
  await makeLiveMod("Pin Update Mod", project, join(mods, "pin_update_mod.mod"));
  step("a mod from today's kit main has its version", { liveTools: await assertLiveTools(project, result.kit.todaysMain) });
  appOverrides = { HOI4_MOD_SETUP_SOURCE_REPOSITORY: kit };
  await updateEverything(project);
  assert.equal((await lockOf(project)).source.revision, commit, "Update everything did not reach the kit commit under test");
  step("Update everything brought the pinned version", { liveTools: await assertLiveTools(project, pin) });
}

// A user of the last release: a mod with every client file, the candidate over it, Update everything, and the tools start.
async function scenarioUpdateLast() {
  const project = join(mods, "last_release_mod");
  const launcher = join(mods, "last_release_mod.mod");
  planner = await startPlannerFixture({ projectName: "Last Release Mod" });
  previousReleaseRunning = true;
  await startLinuxCredentialStore();
  if (platform === "windows") appOverrides = { WEBVIEW2_USER_DATA_FOLDER: join(profile, "webview-upgrade") };
  if (platform === "windows") {
    await windowsUninstallCandidate();
    step("the last release is installed", { productVersion: await windowsInstall(process.env.HOI4_E2E_PREVIOUS_EXE) });
  } else step("the last release is installed", { package: await installDeb(process.env.HOI4_E2E_PREVIOUS_DEB) });
  const kit = await mkdtemp(join(dirname(workRoot), "k-"));
  await exec("git", ["-c", "core.autocrlf=false", "-c", "core.longpaths=true", "clone", "-q", "--no-checkout", `https://github.com/${CURRENT_SOURCE}.git`, kit], { timeout: 600_000 });
  await git(kit, ["config", "core.longpaths", "true"]);
  await git(kit, ["update-ref", "refs/heads/main", KIT_WITH_OLDER_PICTURE_TOOL]);
  await git(kit, ["symbolic-ref", "HEAD", "refs/heads/main"]);
  appOverrides = { ...appOverrides, HOI4_MOD_SETUP_SOURCE_REPOSITORY: kit };
  await launch();
  await createNew({ name: "Last Release Mod", project, launcher });
  await next();
  await chooseEnvironments("Claude Code", ["Codex"]);
  await chooseImage(true);
  await chooseWorkflows();
  await chooseGit("initialize");
  assert.equal(await waitForReview(false), undefined);
  await applyAndReady();
  await assertMcpWorks(project);
  const lockBefore = await lockOf(project);
  assert.equal(lockBefore.image_generation.installed_release_version, "1.0.0", "HARNESS: the mod has another picture tool");
  step("the last release set up a mod whose tools start", { revision: lockBefore.source.revision });
  delete appOverrides.HOI4_MOD_SETUP_SOURCE_REPOSITORY;
  await rm(kit, { recursive: true, force: true }).catch(() => {});
  previousReleaseRunning = false;
  await stopApp();
  if (platform === "windows") {
    const productVersion = await windowsInstall(join(workRoot, "installer.exe"), ["/P", "/UPDATE"]);
    assert.ok(productVersion.startsWith(version), `the installed app is ${productVersion}, not the candidate ${version}`);
  } else {
    const candidate = await verifiedCandidate(candidateDirectory, version, revision, { platform: "Linux", bundle: "appimage,deb", installer: /^packages\/deb\/[^/]+\.deb$/i });
    await installDeb(candidate.installer);
  }
  result.executableSha256 = await fileHash(executable);
  step("the candidate is installed over the last release");
  await launch();
  await importExisting(project, { expectExisting: true });
  await session.click("button", "Repair or add workflows"); await at("Update and repair");
  await maintenanceTask("Update everything");
  await reanalyse();
  await session.click("button", /^Review changes/);
  assert.equal(await waitForReview(true), undefined);
  await applyAndReady(true);
  const lockAfter = await lockOf(project);
  assert.notEqual(lockAfter.image_generation.installed_release_version, "1.0.0", "Update kept the old picture tool");
  await assertMcpWorks(project);
  for (const path of [".mcp.json", ".codex/config.toml"]) assert.ok((await readFile(join(project, path), "utf8")).includes(`hoi4-imagegen/${lockAfter.image_generation.installed_release_version}/`), `${path} names another picture tool`);
  step("Update everything updated the picture tool and every tool of the mod starts", { pictureTool: lockAfter.image_generation.installed_release_version });
}
async function scenarioUpgrade() {
  const previousDeb = process.env.HOI4_E2E_PREVIOUS_DEB;
  const previousExe = process.env.HOI4_E2E_PREVIOUS_EXE;
  if (platform === "windows") assert.ok(previousExe, "Set HOI4_E2E_PREVIOUS_EXE to the previous release's Windows installer");
  else assert.ok(previousDeb, "Set HOI4_E2E_PREVIOUS_DEB to the previous release's .deb");
  const project = join(mods, "upgrade_acceptance_mod");
  const launcher = join(mods, "upgrade_acceptance_mod.mod");
  planner = await startPlannerFixture({ projectName: "Upgrade Acceptance Mod" });
  previousReleaseRunning = true;
  await startLinuxCredentialStore();
  // The same browser data for both versions, as for a real user.
  if (platform === "windows") appOverrides = { WEBVIEW2_USER_DATA_FOLDER: join(profile, "webview-upgrade") };
  if (platform === "windows") {
    await windowsUninstallCandidate();
    step("the previous release is installed", { productVersion: await windowsInstall(previousExe) });
  } else {
    step("the previous release is installed", { package: await installDeb(previousDeb) });
  }
  // Recorded, not asserted: what the previous release does with today's kit is a fact about that release.
  await launchWithoutUpdate();
  const today = await invokeApp("preview_source_manifest", { sourceMode: "latest", pinnedRef: "" });
  result.previousReleaseWithTodaysKit = today.refusal ? { refused: today.refusal.slice(0, 600) } : { accepted: true };
  step("the previous release was asked to read today's kit", result.previousReleaseWithTodaysKit);
  // A short folder: 0.9.8 passes "commit:path" to Git, which Windows also measures as a file path.
  const kit = await mkdtemp(join(dirname(workRoot), "k-"));
  await exec("git", ["-c", "core.autocrlf=false", "-c", "core.longpaths=true", "clone", "-q", "--no-checkout", `https://github.com/${CURRENT_SOURCE}.git`, kit], { timeout: 600_000 });
  await git(kit, ["config", "core.longpaths", "true"]);
  await git(kit, ["update-ref", "refs/heads/main", (await git(kit, ["rev-parse", KIT_BEFORE_RENAME])).trim()]);
  await git(kit, ["symbolic-ref", "HEAD", "refs/heads/main"]);
  appOverrides = { ...appOverrides, HOI4_MOD_SETUP_SOURCE_REPOSITORY: kit };
  await launchWithoutUpdate();
  for (const [provider, field] of SAVED_KEYS) {
    const stored = await invokeApp("store_image_generation_credential", { provider, field, value: `synthetic-${provider}-value-0001` });
    assert.ok(stored.value, `the previous release did not store the ${provider} key: ${stored.refusal}`);
  }
  const meshyStored = await invokeApp("store_meshy_credential", { value: "msy_synthetic_value_for_the_upgrade_test_0001" });
  assert.ok(meshyStored.value, `the previous release did not store the Meshy key: ${meshyStored.refusal}`);
  const keysBefore = await savedKeys();
  assert.ok(Object.values(keysBefore).every(Boolean), `the previous release does not read back its own keys: ${JSON.stringify(keysBefore)}`);
  await session.run("localStorage.setItem('upgrade-acceptance-marker', 'kept'); return true;");
  step("the previous release saved keys in the system credential store", { keys: Object.keys(keysBefore) });
  await createNew({ name: "Upgrade Acceptance Mod", project, launcher });
  await next();
  await chooseEnvironments("Claude Code", ["Codex"]);
  await chooseImage(true);
  await chooseWorkflows();
  await chooseGit("initialize");
  assert.equal(await waitForReview(false), undefined);
  await applyAndReady();
  const before = await projectState(project);
  const lockBefore = await lockOf(project);
  assert.equal(lockBefore.source.repository, FORMER_SOURCE, "HARNESS: the mod does not carry the former account name");
  step("the previous release set up a mod from the kit before the rename", { source: lockBefore.source.repository, revision: lockBefore.source.revision, portrait: lockBefore.portrait_pipeline?.workflow_repository ?? null });
  // Kept with the result, so the unit tests can use what the released app really writes.
  result.previousReleaseFiles = { lock: lockBefore, state: await readJson(join(project, ".hoi4-mod-setup/state.json")).catch((error) => String(error.message)) };
  delete appOverrides.HOI4_MOD_SETUP_SOURCE_REPOSITORY;
  await rm(kit, { recursive: true, force: true }).catch(() => {});
  const dataBefore = await dataSnapshot(join(profile, "data"));
  previousReleaseRunning = false;
  await stopApp();
  if (platform === "windows") {
    // As the updater starts it, with no folder named: it must find the previous release's folder by itself.
    const productVersion = await windowsInstall(join(workRoot, "installer.exe"), ["/P", "/UPDATE"]);
    assert.ok(!existsSync(join(process.env.LOCALAPPDATA, "HOI4 Mod Setup", "hoi4-mod-setup.exe")), "the update left a second copy in the default folder");
    assert.ok(productVersion.startsWith(version), `the installed app is ${productVersion}, not the candidate ${version}`);
    step("the candidate is installed over the previous release", { productVersion });
  } else {
    const candidate = await verifiedCandidate(candidateDirectory, version, revision, { platform: "Linux", bundle: "appimage,deb", installer: /^packages\/deb\/[^/]+\.deb$/i });
    step("the candidate is installed over the previous release", { package: await installDeb(candidate.installer) });
  }
  result.executableSha256 = await fileHash(executable);
  await launch();
  const dataAfter = await dataSnapshot(join(profile, "data"));
  // A browser engine lock file exists only while the app runs.
  const lost = [...dataBefore.keys()].filter((path) => !dataAfter.has(path) && !/(^|\/)(lockfile|LOCK|SingletonLock)$/.test(path));
  softAssert(lost.length === 0, `files of the app's own data disappeared in the upgrade: ${lost.slice(0, 8).join(", ")}`);
  assert.deepEqual(await savedKeys(), keysBefore, "a saved key is gone after the update");
  assert.equal(await session.run("return localStorage.getItem('upgrade-acceptance-marker');"), "kept", "the app's saved settings are gone after the update");
  step("every saved key and the app's own settings are still there after the update");
  // Repair reads the installed kit revision again, whose manifest names the former account.
  const [missing] = await managedSample(project, lockBefore, 1);
  await rm(join(project, missing.path));
  await importExisting(project, { expectExisting: true });
  await session.click("button", "Repair or add workflows"); await at("Update and repair");
  await session.click("button", /^Repair installation/);
  assert.equal(await waitForReview(true), undefined);
  await applyAndReady(true);
  assert.equal(await fileHash(join(project, missing.path)), missing.installed_sha256, "Repair did not restore the missing file");
  assert.equal((await lockOf(project)).source.repository, CURRENT_SOURCE, "Repair wrote the former account name again");
  assert.equal((await lockOf(project)).source.revision, lockBefore.source.revision, "Repair changed the kit revision");
  step("Repair restored a missing file and wrote the current account name", { restored: missing.path });
  await stopApp(); await launch();
  await importExisting(project, { expectExisting: true });
  await session.click("button", "Repair or add workflows"); await at("Update and repair");
  await maintenanceTask("Update everything");
  await reanalyse();
  await session.click("button", /^Review changes/);
  assert.equal(await waitForReview(true), undefined);
  await applyAndReady(true);
  const lockAfter = await lockOf(project);
  assert.equal(lockAfter.source.repository, CURRENT_SOURCE);
  assert.notEqual(lockAfter.source.revision, lockBefore.source.revision, "Update stayed on the old kit");
  const after = await projectState(project);
  result.upgradeChanges = diffInventories(before.files, after.files).slice(0, 60);
  assert.ok(existsSync(join(project, "descriptor.mod")) && existsSync(launcher), "the mod and its launcher file are kept");
  await assertMcpWorks(project);
  step("the mod made by the previous release was opened and updated by the candidate", { changedFiles: result.upgradeChanges.length });
  // 1.0.1 left the path of the removed picture tool in the client files. Such a mod heals with the next repair.
  const lockPath = join(project, ".hoi4-mod-setup/install.lock.json");
  const damaged = await readJson(lockPath);
  for (const path of [".mcp.json", ".codex/config.toml"]) {
    const text = await readFile(join(project, path), "utf8");
    const old = text.replaceAll(/hoi4-imagegen\/\d+\.\d+\.\d+\//g, "hoi4-imagegen/1.0.0/");
    assert.notEqual(old, text, `HARNESS: ${path} names no picture tool`);
    await writeFile(join(project, path), old);
    const entry = damaged.files.find((file) => file.path === path);
    entry.installed_sha256 = await fileHash(join(project, path));
    entry.installed_size = Buffer.byteLength(old);
  }
  await writeFile(lockPath, JSON.stringify(damaged, null, 2));
  await stopApp(); await launch();
  await importExisting(project, { expectExisting: true });
  await session.click("button", "Repair or add workflows"); await at("Update and repair");
  await session.click("button", /^Repair installation/);
  assert.equal(await waitForReview(true), undefined);
  await applyAndReady(true);
  await assertMcpWorks(project);
  step("Repair gave the dead path of the picture tool its new version");
  await stopApp(); await launch();
  await importExisting(project, { expectExisting: true });
  await session.click("button", "Repair or add workflows"); await at("Update and repair");
  const [removable] = await managedSample(project, lockAfter, 1);
  const earlier = (await journals()).map((item) => item.transaction_id);
  result.gitignoreBeforeRemoval = { locked: lockAfter.files.find((file) => file.path === ".gitignore") ?? null, sha256: await fileHash(join(project, ".gitignore")) };
  await session.click("button", /^Remove components/);
  const removal = await waitForReview(true, { conflicts: "allow" });
  assert.equal(removal, undefined, `removal was refused: ${removal}`);
  // Known and harmless: the kit's own tool adds lines to .gitignore, and the removal asks about that file.
  // It is recorded, and a question about any other file still fails.
  result.removalQuestions = [];
  for (let round = 0; round < 5 && (await heading()) === "Resolve file conflicts"; round += 1) {
    if (await session.isEnabled("button", "Apply")) break;
    const asked = (await session.text()).match(/Choose what to do with (.+?)\. Any merged/)?.[1];
    assert.equal(asked, ".gitignore", `Remove components asked about ${asked}, which nobody edited`);
    result.removalQuestions.push(asked);
    await session.click("button", /^Keep current/);
    await pause(500);
  }
  await next(reviewedApplyLabel(await heading(), true));
  await completedJournal(earlier);
  assert.ok(!existsSync(join(project, removable.path)), "Remove components kept a managed file");
  assert.ok(existsSync(join(project, "descriptor.mod")) && existsSync(launcher), "Remove components deleted the mod");
  step("Remove components took the setup out and kept the mod", { removed: removable.path, asked: result.removalQuestions });
}

// D3: the main path of a new mod with the keyboard only (Tab, Shift+Tab, Space, Enter and typing), on the real app.
// Every Tab stop is recorded with whether the focused control (or its card) looks different from when it is not focused.
const focusStops = [];
const keyboardFallbacks = [];
async function focusInfo() {
  return session.run(`
    const el = document.activeElement; if (!el || el === document.body) return null;
    const E = window.__e2e;
    const tag = el.tagName;
    const role = el.getAttribute('role') || (tag === 'BUTTON' ? 'button' : tag === 'SELECT' ? 'combobox' : tag === 'SUMMARY' ? 'summary' : tag === 'A' ? 'link' : el.type === 'checkbox' ? 'checkbox' : el.type === 'radio' ? 'radio' : (tag === 'TEXTAREA' || tag === 'INPUT') ? 'textbox' : tag.toLowerCase());
    const snap = (n) => { const s = getComputedStyle(n); return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderTopColor, s.backgroundColor].join('|'); };
    const holders = [el, el.closest('label'), el.closest('.coding-environment-option, .radio-option, .component-row, .action-tile, .toggle-row')].filter(Boolean);
    const focused = holders.map(snap);
    const own = getComputedStyle(el);
    const outline = own.outlineStyle !== 'none' && parseFloat(own.outlineWidth) > 0;
    const rect = el.getBoundingClientRect();
    const onScreen = rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight;
    el.blur(); const blurred = holders.map(snap); el.focus();
    return { role, name: E.nameOf(el).replace(/\s+/g, ' ').slice(0, 90), tag, outline, changed: focused.some((value, index) => value !== blurred[index]), onScreen, value: el.value ?? null };
  `);
}
// Press Tab until the focused control satisfies the page predicate, recording every stop on the way.
async function keyTo(label, predicate, { max = 80, back = false } = {}) {
  const heading0 = await heading();
  for (let presses = 1; presses <= max; presses += 1) {
    await session.pressKeys(back ? "Shift+Tab" : "Tab");
    const info = await focusInfo();
    if (!info) continue;
    const hit = await session.run(`const el = document.activeElement; const E = window.__e2e; return !!(${predicate});`);
    focusStops.push({ screen: heading0, target: label, role: info.role, name: info.name, indicator: info.outline || info.changed, onScreen: info.onScreen, hit });
    if (hit) { if (!info.onScreen) keyboardFallbacks.push(`${label}: focused control was off screen`); return { ...info, presses }; }
  }
  throw new Error(`The keyboard cannot reach ${label} on "${heading0}" in ${max} Tab presses (a keyboard trap or a control with no tab stop).`);
}
const isButton = (re) => `el.tagName === 'BUTTON' && /${re}/.test(E.nameOf(el))`;
const isName = (tag, re) => `el.matches('${tag}') && /${re}/.test(E.nameOf(el))`;
async function typeReplacing(text) { await session.pressKeys("Control+a"); await session.typeIntoFocused(text); }
async function scenarioKeyboard() {
  assert.equal(platform, "linux", "The keyboard run drives WebKitWebDriver key actions.");
  const project = join(mods, "keyboard_acceptance_mod");
  const launcher = join(mods, "keyboard_acceptance_mod.mod");
  planner = await startPlannerFixture({ projectName: "Keyboard Acceptance Mod" });
  await launch();
  await keyTo("Create new mod", isButton("^Create new mod")); await session.pressKeys("Enter");
  await keyTo("the API key mode tile", `el.matches('button.setup-mode-tile') && el.textContent.includes('API key')`); await session.pressKeys("Enter");
  const select = await keyTo("AI provider", isName("select", "^AI provider$"));
  for (let i = 0; i < 20 && (await focusInfo()).value !== "local"; i += 1) await session.pressKeys("ArrowDown");
  if ((await focusInfo()).value !== "local") { keyboardFallbacks.push("AI provider: the arrow keys did not reach Local model, set by script"); await session.selectOption("AI provider", "local"); }
  await keyTo("Model", isName("input", "^Model$")); await typeReplacing("e2e-planner");
  await keyTo("Local model address", isName("input", "^Local model address$")); await typeReplacing(planner.endpoint);
  await keyTo("Connect Local model", isButton("^(Connect|Check) Local model$")); await session.pressKeys("Enter");
  await keyTo("Continue", isButton("^Continue$")); await session.pressKeys("Enter");
  await at("Describe the mod");
  await keyTo("Mod name", isName("input", "^Mod name$")); await typeReplacing("Keyboard Acceptance Mod");
  await keyTo("Mod description", isName("textarea", "^Mod description$")); await typeReplacing("An alternative-history mod focused on diplomacy in Europe.");
  await record("keyboard-describe");
  await keyTo("Next", isButton("^Next$")); await session.pressKeys("Enter");
  await at("Project identity");
  const edit = await keyTo("Edit details", `el.tagName === 'SUMMARY' && /Edit details/.test(el.innerText)`); await session.pressKeys("Enter");
  await keyTo("Project folder", isName("input", "^Project folder$")); await typeReplacing(project);
  await keyTo("Launcher file location", `el.tagName === 'SUMMARY' && /Launcher file location/.test(el.innerText)`); await session.pressKeys("Enter");
  await keyTo("Launcher descriptor path", isName("input", "^Launcher descriptor path$")); await typeReplacing(launcher);
  await record("keyboard-identity");
  await keyTo("Next", isButton("^Next$")); await session.pressKeys("Enter");
  await at("Coding clients");
  await keyTo("Codex", `el.matches('input[type=checkbox]') && /^Codex(\\s|$)/.test(E.nameOf(el))`); await session.pressKeys("Space");
  assert.ok(await session.isChecked("checkbox", /^Codex(\s|$)/), "Space ticked Codex");
  await record("keyboard-environments");
  for (let guard = 0; guard < 8 && await heading() !== "Choose Git setup"; guard += 1) {
    const before = await heading();
    await keyTo(`Next on "${before}"`, isButton("^Next$"), { max: 160 }); await session.pressKeys("Enter");
    await session.waitUntil(async () => await heading() !== before, 120_000, `leave "${before}"`);
  }
  await at("Choose Git setup");
  // A radio group has one tab stop (the chosen radio). The other radios are reached with the arrow keys.
  await keyTo("the Git setup radio group", `el.matches('input[type=radio]') && /^(Initialize a Git repository|Skip Git setup)/.test(E.nameOf(el))`);
  await session.pressKeys("ArrowDown");
  assert.ok(await session.isChecked("radio", /^Skip Git setup/), "Space chose Skip Git setup");
  await keyTo("Next", isButton("^Next$")); await session.pressKeys("Enter");
  assert.equal(await waitForReview(false), undefined);
  const previousIds = (await journals()).map((item) => item.transaction_id);
  await keyTo("Start installation", isButton("^Start installation$"), { max: 160 }); await session.pressKeys("Enter");
  const journal = await completedJournal(previousIds);
  assert.ok(journal.stages.every((stage) => stage.status === "complete"));
  await at(READY_TITLE);
  await record("keyboard-ready");
  // Shift+Tab goes back through the same controls.
  const forward = await focusInfo();
  await session.pressKeys("Shift+Tab");
  const backward = await focusInfo();
  assert.ok(backward && backward.name !== forward?.name, "Shift+Tab moves focus backwards");
  assert.ok(existsSync(project), "the mod was created through the keyboard-only run");
  const missing = focusStops.filter((stop) => !stop.indicator);
  result.keyboard = { tabStops: focusStops.length, stopsWithoutVisibleFocus: missing.map((stop) => `${stop.screen}: ${stop.role} "${stop.name}"`), offScreen: keyboardFallbacks };
  step("the whole main path of a new mod ran with the keyboard only, from the welcome screen to Setup complete", result.keyboard);
  softAssert(missing.length === 0, `${missing.length} Tab stops showed no visible focus change: ${missing.slice(0, 6).map((stop) => `${stop.role} "${stop.name}"`).join("; ")}`);
  softAssert(keyboardFallbacks.length === 0, `keyboard gaps: ${keyboardFallbacks.join("; ")}`);
}
async function managedSample(project, lock, count = 5) {
  const unchanged = [];
  for (const file of lock.files) {
    if (file.external || file.preserved_local || !/^\.(agents|claude)\/skills\//.test(file.path)) continue;
    const path = join(project, file.path);
    if (existsSync(path) && await fileHash(path) === file.installed_sha256) unchanged.push(file);
    if (unchanged.length >= count) break;
  }
  return unchanged;
}

// ---------------------------------------------------------------- scenarios
async function scenarioGitNew() {
  const project = join(mods, "git_acceptance_mod");
  const launcher = join(mods, "git_acceptance_mod.mod");
  planner = await startPlannerFixture({ projectName: "Git Acceptance Mod" });
  await launch();
  await createNew({ name: "Git Acceptance Mod", project, launcher });
  await next();
  await chooseEnvironments("Claude Code", ["Codex"]);
  await chooseImage(true);
  await chooseWorkflows();
  await chooseGit("initialize");
  assert.ok(!existsSync(project), "nothing is written before the reviewed install");
  assert.equal(await waitForReview(false), undefined);
  await applyAndReady();
  const drift = await lockDrift(project);
  if (drift.length) result.lockDrift = drift;
  softAssert(drift.length === 0, `right after a fresh install ${drift.length} managed files differ from the hash the lock recorded: ${drift.map((item) => item.path).slice(0, 8).join(", ")}`);
  const lock = await lockOf(project);
  assert.equal(lock.primary_coding_environment, "claude_code");
  assert.ok(lock.additional_coding_environments.includes("codex"));
  assert.equal(lock.image_generation.primary_provider, "hoi4_imagegen");
  const log = (await git(project, ["log", "--format=%H %s"])).trim().split("\n");
  assert.equal(log.length, 1, `one initial commit, got ${log.length}`);
  const status = (await git(project, ["status", "--porcelain", "--untracked-files=all"])).trim().split("\n").filter(Boolean);
  step("Git initialised with one commit and a clean tree (issue 189)", { commits: log.length, branch: (await git(project, ["branch", "--show-current"])).trim(), status });
  if (status.length !== 0) result.dirtyDiff = (await git(project, ["diff", "--no-color", "-U1"])).slice(0, 6000);
  // Recorded as a fault and reported at the end, so the rest of the scenario still runs.
  softAssert(status.length === 0, `fresh install left the tree dirty: ${status.join(", ")}`);
  assert.ok((await readJson(join(project, ".mcp.json"))).mcpServers.hoi4_imagegen, ".mcp.json registers hoi4_imagegen");
  assert.match(await readFile(join(project, ".codex/config.toml"), "utf8"), /\[mcp_servers\.hoi4_imagegen\]/);
  assertLauncherPoints(await readFile(launcher, "utf8"), project);
  await assertMcpWorks(project);

  // An unchanged project: Check for updates on Latest has no conflict and keeps the imagegen registration.
  await openMaintenance();
  await maintenanceTask("Update everything");
  await reanalyse();
  await session.click("button", /^Review changes/);
  assert.equal(await waitForReview(true), undefined);
  await applyAndReady(true);
  assert.ok((await readJson(join(project, ".mcp.json"))).mcpServers.hoi4_imagegen, "update kept hoi4_imagegen in .mcp.json");
  assert.match(await readFile(join(project, ".codex/config.toml"), "utf8"), /\[mcp_servers\.hoi4_imagegen\]/, "update kept hoi4_imagegen in Codex");
  step("Check for updates on the unchanged project showed no conflict and kept hoi4_imagegen in .mcp.json and .codex/config.toml");

  // Rerun: a new mod with the same project ID is refused, and importing the installed project finds the setup.
  await launch();
  await session.click("button", /^Create new mod/);
  await connectLocal();
  await at("Describe the mod");
  await session.fill("Mod name", "Git Acceptance Mod");
  await session.fill("Mod description", "An alternative-history mod focused on diplomacy in Europe.");
  await next(); await at("Project identity");
  // The fixture has no standard HOI4 mod folder, so type the installed project folder, as a user who chose it would.
  if (/Edit details/.test(await session.text())) await session.clickText("Edit details");
  await session.fill("Project folder", project);
  await session.waitUntil(async () => /A mod already uses this project ID|A folder already exists there/.test(await session.run("return document.body.innerText;")), 60_000, "taken folder message");
  const confirm = "Next";
  assert.equal(await session.isEnabled("button", confirm), false, "the identity step stays blocked for a taken project folder");
  await record("same-id-refused");
  step("Create new mod with a project ID already in use shows its message and keeps Next disabled");
  await launch();
  await importExisting(project, { expectExisting: true });
  await session.textVisible("Existing setup found");
  await session.click("button", "Repair or add workflows");
  await at("Update and repair");
  step("Importing the installed project shows Existing setup found and opens Update and repair");

  // Remove components keeps the mod, a user file and an edited managed file, and removes unchanged managed files.
  const current = await lockOf(project);
  const sample = await managedSample(project, current, 6);
  assert.ok(sample.length >= 2);
  const edited = sample.shift();
  const editedText = `${await readFile(join(project, edited.path), "utf8")}\nA local note the user wrote.\n`;
  await writeFile(join(project, edited.path), editedText);
  await mkdir(join(project, "common"), { recursive: true });
  await writeFile(join(project, "common/user_note.txt"), "user content\n");
  const descriptorBefore = await fileHash(join(project, "descriptor.mod"));
  const previousIds = (await journals()).map((item) => item.transaction_id);
  await session.click("button", /^Remove components/);
  const refusal = await waitForReview(true, { conflicts: "allow" });
  assert.equal(refusal, undefined, `removal was refused: ${refusal}`);
  if (await heading() === "Resolve file conflicts") {
    await record("removal-conflicts");
    // The conflict page shows one file at a time. Keep each one, as a user who wants their files would, and
    // record which files were asked about. Only the file edited above may be asked about.
    const asked = [];
    for (let round = 0; round < 40 && (await heading()) === "Resolve file conflicts"; round += 1) {
      if (await session.isEnabled("button", "Apply")) break;
      const page = await session.text();
      const file = page.includes(edited.path) ? edited.path : (page.match(/Choose what to do with (.+?)\. Any merged/)?.[1] ?? `question ${round + 1}`);
      asked.push({ file, binary: /Binary\/non-text content/.test(page) });
      await session.click("button", /^Keep current/);
      await pause(500);
    }
    result.removalQuestions = asked;
    softAssert(asked.some((item) => item.file === edited.path), `Remove components did not ask about the edited ${edited.path}`);
    for (const item of asked.filter((entry) => entry.file !== edited.path)) softAssert(false, `Remove components asked about ${item.file}, which nobody edited${item.binary ? ", and called it binary" : ""}`);
  }
  await next(reviewedApplyLabel(await heading(), true));
  await completedJournal(previousIds);
  await session.waitUntil(async () => /Components removed|Setup removed/.test(await session.text()), 120_000, "removal summary");
  await record("removed");
  for (const file of sample) assert.ok(!existsSync(join(project, file.path)), `unchanged managed file kept: ${file.path}`);
  assert.equal(await readFile(join(project, edited.path), "utf8"), editedText, "the edited managed file is kept");
  assert.equal(await readFile(join(project, "common/user_note.txt"), "utf8"), "user content\n");
  assert.equal(await fileHash(join(project, "descriptor.mod")), descriptorBefore, "the mod descriptor is kept");
  assert.ok(existsSync(launcher), "the launcher descriptor is kept");
  step("Remove components deleted unchanged managed files and kept the descriptor, the launcher file, a user file and an edited managed file", {
    removedSample: sample.map((file) => file.path), keptEdited: edited.path, lockAfter: existsSync(join(project, ".hoi4-mod-setup/install.lock.json")) });
  await stopApp();
  result.modAfterRemoval = inventoryDigest(await snapshot(project));
}

async function writeSyntheticMod(project) {
  const files = {
    "descriptor.mod": 'version="0.3.0"\ntags={\n\t"Alternative History"\n}\nname="Existing Repo Mod"\nsupported_version="1.17.*"\n',
    "common/national_focus/erm_focus.txt": "focus_tree = {\n\tid = erm_focus\n\tcountry = { factor = 0 }\n}\n",
    "events/erm_events.txt": "add_namespace = erm\n\ncountry_event = {\n\tid = erm.1\n\ttitle = erm.1.t\n\tdesc = erm.1.d\n\toption = { name = erm.1.a }\n}\n",
    "localisation/english/erm_l_english.yml": "﻿l_english:\n erm.1.t: \"A Test\"\n erm.1.d: \"Description\"\n erm.1.a: \"OK\"\n",
    "README.md": "# Existing Repo Mod\n\nA small mod with its own history.\n",
    ".gitignore": "*.log\n",
  };
  for (const [path, text] of Object.entries(files)) { await mkdir(dirname(join(project, path)), { recursive: true }); await writeFile(join(project, path), text); }
  const identity = ["-c", "user.name=Mod Author", "-c", "user.email=author@example.invalid"];
  await git(project, ["init", "-b", "work"]);
  await git(project, ["add", "-A"]);
  await git(project, [...identity, "commit", "-m", "First version"]);
  await writeFile(join(project, "events/erm_events.txt"), `${files["events/erm_events.txt"]}\n# an uncommitted edit\n`);
  await writeFile(join(project, "notes.txt"), "untracked user notes\n");
}
async function scenarioGitExisting() {
  const project = join(mods, "existing_repo_mod");
  await writeSyntheticMod(project);
  const head = (await git(project, ["rev-parse", "HEAD"])).trim();
  const statusBefore = await git(project, ["status", "--porcelain"]);
  const original = await snapshot(project);
  planner = await startPlannerFixture({ projectName: "Existing Repo Mod" });
  await launch();
  await importExisting(project);
  await assertOriginals(project, original, { exact: true });
  step("the scan and review left every file byte-identical");
  await chooseEnvironments("Claude Code");
  await chooseImage(false);
  await chooseWorkflows();
  await at("Choose Git setup");
  const preserveChecked = await session.isChecked("radio", /^Preserve the existing repository/);
  step("the Git screen defaults to Preserve for a mod with a repository", { preserveChecked });
  assert.equal(preserveChecked, true);
  // Initialize on a mod that already has a repository is refused before any change.
  await session.check("radio", /^Initialize a Git repository/);
  await next();
  const refusal = await waitForReview(false);
  await assertOriginals(project, original, { exact: true });
  step("Initialize on an existing repository is refused before any change", { refusal: refusal?.slice(0, 400) ?? "none", heading: await heading() });
  assert.match(refusal ?? "", /already has a Git repository/i, "Initialize over an existing repository needs its message");
  await session.click("button", "Back");
  await chooseGit("preserve", { initialCommit: false });
  // The review is prepared again. Read it only once the refusal of the Initialize choice has left the screen,
  // or the old message is read as the new review's answer (run 50260833396, Windows).
  await session.waitUntil(async () => {
    const shown = [await footerText(), ...(await errorsShown())].join(" ");
    return !/already has a Git repository/i.test(shown);
  }, 120_000, "the refusal of the Initialize choice cleared after choosing Preserve");
  assert.equal(await waitForReview(false), undefined);
  await applyAndReady();
  assert.equal((await git(project, ["rev-parse", "HEAD"])).trim(), head, "HEAD is unchanged");
  assert.equal((await git(project, ["branch", "--show-current"])).trim(), "work", "the branch is unchanged");
  assert.equal((await git(project, ["log", "--format=%s"])).trim(), "First version", "history is unchanged");
  await assertOriginals(project, original, { gitignoreText: "*.log\n" });
  const statusAfter = await git(project, ["status", "--porcelain"]);
  assert.match(statusAfter, /^ M events\/erm_events\.txt$/m, "the user's edit is still uncommitted");
  assert.match(statusAfter, /^\?\? notes\.txt$/m);
  step("Preserve kept HEAD, branch, history, the uncommitted edit and the untracked file, and every original byte", { head, statusBefore, statusAfter: statusAfter.split("\n").slice(0, 30) });
  await assertMcpWorks(project);
}

async function scenarioPaths() {
  // Since 1.0 a new project folder must be named after its project ID, so the parent carries the spaces and non-ASCII characters.
  const project = join(mods, "paths_acceptance_mod");
  const launcher = join(mods, "paths_acceptance_mod.mod");
  planner = await startPlannerFixture({ projectName: "Paths Acceptance Mod" });
  await launch();
  await createNew({ name: "Paths Acceptance Mod", project, launcher });
  await next();
  await chooseEnvironments("Codex", ["Cursor", "OpenCode", "Qoder"]);
  await chooseImage(true);
  await chooseWorkflows();
  await chooseGit("initialize");
  assert.equal(await waitForReview(false), undefined);
  await applyAndReady();
  const lock = await lockOf(project);
  assert.equal(lock.primary_coding_environment, "codex");
  for (const id of ["cursor", "opencode", "qoder"]) assert.ok(lock.additional_coding_environments.includes(id), `missing ${id}`);
  assertLauncherPoints(await readFile(launcher, "utf8"), project);
  for (const path of ["AGENTS.md", ".codex/config.toml", ".cursor/mcp.json"]) assert.ok(existsSync(join(project, path)), `missing ${path}`);
  step("install into a folder with spaces and non-ASCII characters completed, and the launcher path decodes to it", { project: `${modsName}/paths_acceptance_mod`, files: lock.files.length, additional: lock.additional_coding_environments });
  if (existsSync(join(project, ".mcp.json"))) await assertMcpWorks(project);
  const cursor = (await readJson(join(project, ".cursor/mcp.json"))).mcpServers?.hoi4_agent_tools;
  assert.ok(cursor?.command, "Cursor registers hoi4_agent_tools");
  const status = (await git(project, ["status", "--porcelain", "--untracked-files=all"])).trim().split("\n").filter(Boolean);
  step("Git status after the non-ASCII install", { status });
  // Since 17 Dec the install lock is folded into the first commit too, so the tree is clean.
  assert.deepEqual(status, []);
  const repairFile = (await managedSample(project, lock, 1))[0];
  await rm(join(project, repairFile.path));
  await openMaintenance();
  await session.click("button", /^Repair installation/);
  assert.equal(await waitForReview(true), undefined);
  await applyAndReady(true);
  assert.equal(await fileHash(join(project, repairFile.path)), repairFile.installed_sha256);
  step("Repair restored a deleted skill at its installed hash in the non-ASCII folder", { file: repairFile.path });
}

// The Node.js 20 build for Windows from nodejs.org, checked against the release's SHASUMS256.txt.
async function downloadOfficialNode(major) {
  const index = await (await fetch("https://nodejs.org/dist/index.json")).json();
  const release = index.find((entry) => entry.version.startsWith(`v${major}.`));
  const name = `node-${release.version}-win-x64.zip`;
  const sums = await (await fetch(`https://nodejs.org/dist/${release.version}/SHASUMS256.txt`)).text();
  const expected = sums.split("\n").find((line) => line.endsWith(`  ${name}`))?.split(/\s+/)[0];
  assert.match(expected ?? "", /^[a-f0-9]{64}$/);
  const bytes = Buffer.from(await (await fetch(`https://nodejs.org/dist/${release.version}/${name}`)).arrayBuffer());
  const { createHash } = await import("node:crypto");
  assert.equal(createHash("sha256").update(bytes).digest("hex"), expected);
  const zip = join(workRoot, name);
  await writeFile(zip, bytes);
  const target = join(workRoot, `node${major}`);
  await exec("tar", ["-xf", zip, "-C", workRoot], { timeout: 120_000 });
  await rm(zip);
  await rm(target, { recursive: true, force: true });
  const { rename } = await import("node:fs/promises");
  await rename(join(workRoot, `node-${release.version}-win-x64`), target);
  return { directory: target, version: release.version };
}
async function reachReview(project, launcher, name) {
  await createNew({ name, project, launcher });
  await next();
  await chooseEnvironments("Claude Code");
  await chooseImage(false);
  await chooseWorkflows();
  await chooseGit("skip");
  return waitForReview(false);
}
async function nodeRow() {
  return session.waitUntil(async () => {
    const text = await session.text();
    const match = text.match(/Node\.js(?: 24)? for HOI4 Agent Tools\s*\n?\s*(?:[✓!×]\s*\n?\s*)?(Found|Setup installs it|Missing)/u);
    return match ? { status: match[1], text: text.slice(match.index, match.index + 700) } : false;
  }, 120_000, "Node.js requirement row");
}
async function scenarioNode() {
  const project = join(mods, "node_acceptance_mod");
  const launcher = join(mods, "node_acceptance_mod.mod");
  planner = await startPlannerFixture({ projectName: "Node Acceptance Mod" });
  const fakeProgramFiles = join(workRoot, "ProgramFilesEmpty");
  await mkdir(fakeProgramFiles, { recursive: true });
  if (platform === "windows") {
    // (a) Only an official Node.js 20 is installed.
    const node20 = await downloadOfficialNode(20);
    // The runner image has its own Node.js in C:\Program Files\nodejs. Move it aside for this case, so the
    // machine really has only Node.js 20, and keep it aside for case (b), no Node.js at all.
    const systemNode = "C:\\Program Files\\nodejs";
    const parked = "C:\\Program Files\\nodejs-parked-by-acceptance";
    const { rename: move } = await import("node:fs/promises");
    if (existsSync(systemNode)) { await move(systemNode, parked); step("the runner's own Node.js was moved aside for the Node 20 case", { from: systemNode }); }
    appOverrides = { PATH: `${node20.directory}${delimiter}${pathWithout(["node.exe"])}`, ProgramFiles: fakeProgramFiles };
    await launch();
    const blocked = await reachReview(project, launcher, "Node Acceptance Mod");
    assert.ok(blocked === undefined || /^blocked: .*Node\.js/.test(blocked), `review refused for another reason: ${blocked}`);
    const row = await nodeRow();
    step("review screen with only Node.js 20 installed", row);
    // Setup puts Node.js 24 beside it and leaves the old one alone.
    assert.equal(row.status, "Setup installs it");
    const beside = join(mods, "node_beside_mod");
    const oldHash = await fileHash(join(node20.directory, "node.exe"));
    await launch();
    assert.equal(await reachReview(beside, join(mods, "node_beside_mod.mod"), "Node Beside Mod"), undefined);
    await applyAndReady();
    const own = join(profile, "data", "Programs", "nodejs");
    assert.match((await exec(join(own, "node.exe"), ["--version"], { timeout: 30_000 })).stdout.trim(), /^v24\./);
    assert.equal(await fileHash(join(node20.directory, "node.exe")), oldHash, "the user's own Node.js was changed");
    await assertMcpWorks(beside, { ...process.env, PATH: `${node20.directory}${delimiter}${pathWithout(["node.exe"])}` });
    step("Node.js 24 was installed beside Node.js 20, and the tools start although the old one is first on PATH");
    await stopApp();
    await rm(own, { recursive: true, force: true });
    // (b) No Node.js at all: setup installs Node.js 24 for the user.
    appOverrides = { PATH: pathWithout(["node.exe"]), ProgramFiles: fakeProgramFiles };
    await launch();
    assert.equal(await reachReview(project, launcher, "Node Acceptance Mod"), undefined);
    const absent = await nodeRow();
    step("review screen with no Node.js", absent);
    assert.equal(absent.status, "Setup installs it");
    await applyAndReady();
    const installed = join(profile, "data", "Programs", "nodejs", "node.exe");
    assert.ok(existsSync(installed), "Node.js 24 was installed for the user");
    const { stdout } = await exec(installed, ["--version"], { timeout: 30_000 });
    assert.match(stdout.trim(), /^v24\./);
    step("setup installed Node.js for the user and the install completed", { node: stdout.trim() });
    await assertMcpWorks(project, { ...process.env, PATH: `${dirname(installed)}${delimiter}${pathWithout(["node.exe"])}` });
    // Case (b), no Node.js at all, also needs the runner's own Node.js out of the way. Put it back at the end.
    if (existsSync(parked)) await move(parked, systemNode);
  } else {
    // (a) No /usr/bin/node. The workflow configured NodeSource 24 but did not install it.
    assert.ok(!existsSync("/usr/bin/node"), "the runner must start without /usr/bin/node");
    await launch();
    const blocked = await reachReview(project, launcher, "Node Acceptance Mod");
    assert.ok(blocked === undefined || /^blocked: .*Node\.js/.test(blocked), `review refused for another reason: ${blocked}`);
    const row = await nodeRow();
    step("review screen with no /usr/bin/node", row);
    assert.equal(row.status, "Setup installs it");
    // Nobody can give the password on this runner, so the system refuses. Nothing changes and the page offers the way on.
    await session.click("button", "Start installation");
    const message = await session.waitUntil(async () => { const text = await session.text(); const at0 = text.search(/Node\.js could not be installed/); return at0 >= 0 && text.slice(at0, at0 + 400); }, 120_000, "the refused Node.js installation");
    assert.match(message, /Nothing in your mod was changed\. Try again\./);
    assert.ok(!existsSync(project), "the refused installation created the project folder");
    await record("node-missing-refused");
    step("a refused Node.js installation changed nothing", { message });
    // (b) The user installs Node.js 24 from NodeSource, then chooses Check again.
    await exec("/usr/bin/sudo", ["-n", "/usr/bin/env", "DEBIAN_FRONTEND=noninteractive", "/usr/bin/apt-get", "install", "--no-install-recommends", "-y", "nodejs"], { timeout: 600_000, maxBuffer: 16 * 1024 * 1024 });
    const { stdout } = await exec("/usr/bin/node", ["--version"]);
    assert.match(stdout.trim(), /^v24\./);
    await session.click("button", "Check again");
    const found = await session.waitUntil(async () => { const value = await nodeRow(); return value.status === "Found" && value; }, 120_000, "Node.js found after Check again");
    step("after installing Node.js 24 and Check again, the row shows Found", found);
    await applyAndReady();
    await assertMcpWorks(project);
  }
}

async function scenarioNoGit() {
  const project = join(mods, "nogit_acceptance_mod");
  const launcher = join(mods, "nogit_acceptance_mod.mod");
  planner = await startPlannerFixture({ projectName: "Nogit Acceptance Mod" });
  let hidden;
  if (platform === "windows") {
    const empty = join(workRoot, "ProgramFilesEmpty");
    await mkdir(empty, { recursive: true });
    appOverrides = { PATH: pathWithout(["git.exe"]), ProgramFiles: empty, "ProgramFiles(x86)": empty, ProgramW6432: empty };
    // A file where the folder for programs belongs: Setup's own Git installation must fail. On Linux nobody can give the password.
    await writeFile(join(profile, "data", "Programs"), "in the way");
  } else {
    hidden = "/usr/bin/git.e2e-hidden";
    await exec("/usr/bin/sudo", ["-n", "/usr/bin/mv", "/usr/bin/git", hidden]);
  }
  try {
    await launch();
    await createNew({ name: "Nogit Acceptance Mod", project, launcher });
    await next();
    await chooseEnvironments("Claude Code");
    await chooseImage(false);
    await chooseWorkflows();
    await chooseGit("initialize");
    // Since 1.0 (issue 266) the review lists a missing Git as a requirement and keeps Start installation off.
    const refusal = await session.waitUntil(async () => {
      const text = await session.text();
      // Setup installs Git itself (scenario clean-pc). Here the download fails, so the review has to say what is missing.
      if (await session.isEnabled("button", "Start installation").catch(() => false) && !/could not be installed/.test(text)) { await session.click("button", "Start installation"); return false; }
      const at0 = text.search(/Git( and [A-Za-z. ]+)? could not be installed/);
      return at0 >= 0 ? text.slice(at0, at0 + 600) : false;
    }, 15 * 60_000, "review that names the missing Git");
    await record("dry-run");
    step("review with Initialize and no Git installed", { refusal: refusal?.slice(0, 600) ?? "none" });
    let outcome = refusal;
    if (!refusal) {
      const previousIds = (await journals()).map((item) => item.transaction_id);
      await next("Start installation");
      outcome = await session.waitUntil(async () => {
        const title = await heading();
        if (title === "Installation was interrupted") return `recovery: ${(await session.text()).slice(0, 800)}`;
        const journal = (await journals()).findLast((item) => !previousIds.includes(item.transaction_id));
        if (journal?.state === "completed") return `completed: ${title}`;
        const shown = [...await errorsShown(), await footerText()].join(" ");
        return /git/i.test(shown) && /could not|not found|install/i.test(shown) ? `message: ${shown}` : false;
      }, 20 * 60_000, "outcome without Git");
    }
    await record("no-git-outcome");
    step("outcome of Initialize without Git", { outcome: String(outcome).slice(0, 900) });
    assert.match(String(outcome), /\bGit\b/, "the user is told that Git is missing");
    assert.match(String(outcome), /try again|install it yourself/i, "the message names the next step");
    if (!/^completed/.test(String(outcome))) assert.ok(!existsSync(join(project, ".hoi4-mod-setup/install.lock.json")));
  } finally {
    if (hidden) await exec("/usr/bin/sudo", ["-n", "/usr/bin/mv", hidden, "/usr/bin/git"]);
  }
}

// A beginner's computer: none of the three programs. Nothing is prepared, clicked or installed outside the app.
async function scenarioCleanPc() {
  const project = join(mods, "clean_pc_mod");
  planner = await startPlannerFixture({ projectName: "Clean Pc Mod" });
  const restore = platform === "windows" ? await hidePythons() : async () => {};
  try {
    if (platform === "windows") {
      const empty = join(workRoot, "ProgramFilesEmpty");
      await mkdir(empty, { recursive: true });
      appOverrides = { PATH: pathWithout(["git.exe", "node.exe", ...PYTHON_NAMES]), ProgramFiles: empty, "ProgramFiles(x86)": empty, ProgramW6432: empty };
    } else {
      // git-man goes too: the runner's Git is newer than Ubuntu's, and its left-over manual package blocks Ubuntu's Git.
      // Python stays: a Debian system does not run without it. The runner has no password window, so its policy says yes.
      await exec("/usr/bin/sudo", ["-n", "/usr/bin/env", "DEBIAN_FRONTEND=noninteractive", "/usr/bin/apt-get", "remove", "-y", "git", "git-man", "nodejs"], { timeout: 300_000, maxBuffer: 16 * 1024 * 1024 });
      await exec("/usr/bin/sudo", ["-n", "/bin/sh", "-c", "rm -f /etc/apt/sources.list.d/nodesource* /etc/apt/preferences.d/node*; mkdir -p /etc/polkit-1/localauthority/50-local.d /etc/polkit-1/rules.d; printf '[ci]\\nIdentity=unix-user:*\\nAction=org.freedesktop.policykit.exec\\nResultAny=yes\\nResultInactive=yes\\nResultActive=yes\\n' > /etc/polkit-1/localauthority/50-local.d/ci.pkla; echo 'polkit.addRule(function(a){if(a.id==\"org.freedesktop.policykit.exec\")return polkit.Result.YES;});' > /etc/polkit-1/rules.d/00-ci.rules"]);
      for (const path of ["/usr/bin/git", "/usr/bin/node"]) assert.ok(!existsSync(path), `HARNESS: ${path} is still there`);
    }
    if (platform === "windows") installedGit = join(profile, "data", "Programs", "Git", "cmd", "git.exe");
    const expected = platform === "windows" ? "Your mod's tools need Git, Python and Node.js. They are missing here, so Setup installs them for you." : "Your mod's tools need Git and Node.js. They are missing here, so Setup installs them for you.";
    await launch();
    await session.click("button", /^Create new mod/);
    await connectLocal();
    await at("Describe the mod");
    await session.waitUntil(async () => (await session.text()).includes(expected), 120_000, `the first steps say: ${expected}`);
    await record("said-at-the-start");
    step("the first steps name the missing programs and say that Setup installs them", { expected });
    await launch();
    await createNew({ name: "Clean Pc Mod", project, launcher: join(mods, "clean_pc_mod.mod") });
    await next();
    await chooseEnvironments("Claude Code");
    await chooseImage(false);
    await chooseWorkflows(platform === "windows" ? ["HOI4 Live"] : [], platform === "windows" ? /^HOI4 Live Tools/ : undefined);
    await chooseGit("initialize");
    assert.equal(await waitForReview(false), undefined);
    await session.waitUntil(async () => (await footerText()).includes(expected), 60_000, "the review says what Setup installs");
    await record("review-installs-programs");
    await applyAndReady();
    const programs = platform === "windows"
      ? { git: join(profile, "data", "Programs", "Git", "cmd", "git.exe"), python: join(profile, "data", "Programs", "Python", "Python313", "python.exe"), node: join(profile, "data", "Programs", "nodejs", "node.exe") }
      : { git: "/usr/bin/git", python: "/usr/bin/python3", node: "/usr/bin/node" };
    const versions = {};
    for (const [name, path] of Object.entries(programs)) versions[name] = (await exec(path, ["--version"], { timeout: 60_000 })).stdout.trim();
    assert.match(versions.node, /^v24\./);
    const { stdout: commits } = await exec(programs.git, ["-c", "safe.directory=*", "-C", project, "log", "--oneline"], { timeout: 60_000 });
    assert.equal(commits.trim().split("\n").length, 1, "the new repository has its first commit");
    step("Setup installed the programs and used them", versions);
    await assertMcpWorks(project, { ...process.env, PATH: `${Object.values(programs).map(dirname).join(delimiter)}${delimiter}${pathWithout(["git.exe", "node.exe", ...PYTHON_NAMES])}` });
    if (platform === "windows") assert.ok(result.mcpServers["hoi4-live"]?.tools > 0, "HOI4 Live Tools did not start");
    if (platform === "windows") assert.equal(result.mcpServers["hoi4-live"].testMode, true, "the test tools of HOI4 Live Tools refuse");
  } finally { await restore(); }
}

async function scenarioOffline() {
  const project = join(mods, "offline_acceptance_mod");
  const launcher = join(mods, "offline_acceptance_mod.mod");
  planner = await startPlannerFixture({ projectName: "Offline Acceptance Mod" });
  // Every outbound connection goes to a closed loopback port; the loopback model fixture stays reachable.
  const dead = "http://127.0.0.1:9";
  appOverrides = { HTTPS_PROXY: dead, HTTP_PROXY: dead, ALL_PROXY: dead, https_proxy: dead, http_proxy: dead, all_proxy: dead, NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost" };
  await launch();
  // Since 1.0 the planning step needs the setup source, so the no-network message appears on "Describe the mod".
  await session.click("button", /^Create new mod/);
  await connectLocal();
  await at("Describe the mod");
  await session.fill("Mod name", "Offline Acceptance Mod");
  await session.fill("Mod description", "An alternative-history mod focused on diplomacy in Europe.");
  await next();
  const message = await session.waitUntil(async () => {
    const text = await session.text();
    return /could not be loaded|could not be downloaded|check your connection|check the connection/i.test(text) && text.slice(text.search(/planning could not finish|could not be loaded/i) - 40);
  }, 180_000, "the no-network message");
  await record("offline-message");
  step("the app with no network", { message: message.slice(0, 600), heading: await heading() });
  assert.match(message, /connection|could not be (loaded|downloaded)/i, "the user is told the source could not be reached");
  assert.match(message, /try again/i, "the message says to try again");
  assert.match(message, /draft is unchanged/i, "the message says the draft is kept");
  assert.equal(await heading(), "Describe the mod", "the user stays on the screen with their input");
  assert.ok(await session.isEnabled("button", "Next"), "Next stays available, so the user can retry");
  assert.ok(await session.has("button", /Copy diagnostics/), "a way to copy diagnostics is offered");
  assert.ok(!existsSync(project), "nothing is written offline");
}

async function scenarioLocked() {
  const project = join(mods, "locked_acceptance_mod");
  const launcher = join(mods, "locked_acceptance_mod.mod");
  planner = await startPlannerFixture({ projectName: "Locked Acceptance Mod" });
  await launch();
  await createNew({ name: "Locked Acceptance Mod", project, launcher });
  await next();
  await chooseEnvironments("Claude Code");
  await chooseImage(false);
  await chooseWorkflows();
  await chooseGit("skip");
  assert.equal(await waitForReview(false), undefined);
  await applyAndReady();
  const lock = await lockOf(project);
  const target = (await managedSample(project, lock, 1))[0];
  const before = await snapshot(project);
  // Hold the file open with no sharing, as an editor or a running MCP server might.
  const holder = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    "$f=[IO.File]::Open($env:LOCKED_FILE,'Open','Read','None'); [Console]::Out.WriteLine('locked'); [Console]::Out.Flush(); Start-Sleep -Seconds 1800; $f.Close()"],
  { env: { ...process.env, LOCKED_FILE: join(project, target.path) }, stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
  await new Promise((done, reject) => { holder.stdout.once("data", done); holder.once("exit", () => reject(new Error("lock holder exited"))); });
  try {
    await openMaintenance();
    const previousIds = (await journals()).map((item) => item.transaction_id);
    await session.click("button", /^Remove components/);
    const refusal = await waitForReview(true, { conflicts: "allow" });
    let outcome;
    if (refusal) outcome = { refusedBeforeChange: refusal };
    else {
      await next(reviewedApplyLabel(await heading(), true));
      outcome = await session.waitUntil(async () => {
        const title = await heading();
        if (title === "Installation was interrupted") return { recovery: (await session.text()).slice(0, 1200) };
        const journal = (await journals()).findLast((item) => !previousIds.includes(item.transaction_id));
        if (journal?.state === "completed") return { completed: true };
        const shown = [...await errorsShown(), await footerText()].join(" ");
        return /another program|in use|being used|access is denied/i.test(shown) ? { message: shown.slice(0, 1200) } : false;
      }, 10 * 60_000, "outcome with a locked file");
    }
    await record("locked-outcome");
    step("Remove components while a managed file is held open with no sharing", outcome);
    assert.ok(!outcome.completed, "removal cannot complete while the file is locked");
    assert.match(JSON.stringify(outcome), /another program|in use|being used/i, "the cause names a program using the file");
    holder.kill();
    await pause(2000);
    if (outcome.recovery !== undefined) {
      const interrupted = (await journals()).findLast((item) => !previousIds.includes(item.transaction_id));
      await session.click("button", /^Undo changes/);
      if (await session.isEnabled("button", "Undo changes")) await next("Undo changes");
      await session.waitUntil(async () => (await journals()).some((journal) => journal.transaction_id === interrupted.transaction_id && journal.state === "rolled_back"), 10 * 60_000, "rollback");
      await record("locked-undone");
    }
    await assertOriginals(project, before, { exact: true });
    step("after the lock was released, the project is byte-for-byte what it was before the removal", { files: before.size });
  } finally { holder.kill(); }
}

async function scenarioWorkflows() {
  const project = join(mods, "workflow_acceptance_mod");
  const launcher = join(mods, "workflow_acceptance_mod.mod");
  planner = await startPlannerFixture({ projectName: "Workflow Acceptance Mod" });
  await launch();
  await createNew({ name: "Workflow Acceptance Mod", project, launcher });
  await next();
  await chooseEnvironments("Claude Code", ["Codex"]);
  await chooseImage(true);
  const switches = ["Super Events workflow", "ComfyUI portrait production"];
  // Since 1.0 the 3D workflow is offered on every system.
  switches.push("3D models workflow");
  await at("Optional workflows");
  result.workflowControls = await session.controls();
  const live = platform === "windows" ? /^HOI4 Live Tools/ : /^Clausewitz MCP/;
  const liveSwitch = (await session.controls()).find((name) => /^switch: (Live testing|HOI4 Live Tools|Clausewitz)/.test(name));
  // A workflow this computer cannot run is shown switched off with its reason, so it is not chosen.
  if (liveSwitch && !/Not available/i.test(liveSwitch)) switches.push(liveSwitch.replace(/^switch: /, "").split(" ").slice(0, 2).join(" "));
  let tripoChoice;
  if (switches.includes("3D models workflow")) {
    // The 3D step goes as far as it can without a sign-in or a paid call: the Tripo route choice, the
    // install with no Meshy key, and the tripo entry checked against what the installed kit can run.
    await session.check("switch", /^3D models workflow/);
    tripoChoice = {
      mcpChecked: await session.isChecked("radio", /^Tripo MCP/),
      mcpEnabled: await session.isEnabled("radio", /^Tripo MCP/),
      websiteChecked: await session.isChecked("radio", /^Tripo website/),
      kitLacksNote: /only the website route/.test(await session.text()),
    };
  }
  await chooseWorkflows(switches, live);
  await chooseGit("skip");
  assert.equal(await waitForReview(false), undefined);
  // Ubuntu 22.04 has only Python 3.10. The 3D part needs 3.11 to 3.13, and since 1.0.4 the last page says so.
  const { readiness } = await applyAndReady(false, { title: platform === "linux" ? /^(Setup complete|Setup finished, but one part is missing)$/ : READY_TITLE });
  if (/one part is missing/.test(await heading())) {
    // The reason is in the closed "Show details".
    await session.run("document.querySelectorAll('main details').forEach((item) => { item.open = true; }); return true;");
    assert.match(await session.text(), /3D models workflow needs Python 3\.11, 3\.12 or 3\.13/, "the last page says why the 3D part is missing");
    step("the last page names the missing 3D part and the Python it needs");
  }
  const lock = await lockOf(project);
  const optional = readiness.checks.filter((check) => !/^core|^project|^launcher/.test(check.id)).map((check) => ({ id: check.id, status: check.status, blocking: check.blocking, message: String(check.message ?? "").slice(0, 300) }));
  step("core readiness passes with every optional workflow selected, and each optional state is reported", { components: lock.components.map((component) => `${component.id}:${component.state}`), optional });
  assert.ok(lock.components.some((component) => component.id === "workflow.super_events"), "Super Events installed");
  assert.ok(existsSync(join(project, ".claude/skills")), "skills installed");
  // Comfy Cloud was removed in 1.0.0. The portrait switch now picks ComfyUI on this computer ("local"); the
  // other choices are Off and RunPod, which needs a key, so this scenario checks the default it selects.
  assert.equal(lock.portrait_pipeline?.provider ?? lock.portrait?.provider, "local", "the portrait switch selects ComfyUI on this computer");
  if (tripoChoice) {
    assert.ok(lock.components.some((component) => component.id === "workflow.3d"), "the 3D workflow installed");
    // Setup offers the Tripo MCP route only when the installed kit ships the tool that unpacks MCP models.
    const kitShipsMcp = existsSync(join(project, ".tools/3d_pipeline/tripo/mcp_fetch.py"));
    const tripoEntry = Boolean((await readJson(join(project, ".mcp.json"))).mcpServers?.tripo);
    step("the 3D workflow installed without a Meshy key, and the Tripo route matches what the installed kit can run", { ...tripoChoice, kitShipsMcp, tripoEntry });
    assert.equal(tripoEntry, kitShipsMcp, kitShipsMcp ? "the kit ships the Tripo MCP route, so .mcp.json has the tripo entry" : "the kit has only the website route, so .mcp.json has no tripo entry");
    assert.equal(tripoChoice.mcpChecked, kitShipsMcp, "the default Tripo route matches the kit");
    assert.equal(tripoChoice.kitLacksNote, !kitShipsMcp, "the screen says when the kit has only the website route");
  }
  await assertMcpWorks(project);
  if (platform === "windows") assert.equal(result.mcpServers["hoi4-live"]?.testMode, true, "the test tools of HOI4 Live Tools refuse");
}

// Kit 7277a2f4 refused the Live Tools 1.5.0 archive (436 files, limit 400), so every setup made between 21 and
// 22 December 2026 has no Live Tools. The last page must say so, and Update everything must repair it.
const KIT_WITHOUT_LIVE_TOOLS = "7277a2f4";
// Parts beside the game itself, with their real published releases. A part without a pinned release is not offered and not tested. The game is a stand-in: a folder with a file named hoi4.exe.
const GAME_PARTS = [
  { title: "HOI4 Script Extender", name: "extender", library: "winmm.dll", folder: "hoi4-script-extender", switches: false },
  { title: "HOI4 Engine Accelerator", name: "accelerator", library: "version.dll", folder: "hoi4-engine-accelerator", switches: true },
].filter((part) => /^ {4}zip_sha256: "[0-9a-f]{64}",\r?$/m.test(readFileSync(new URL(`../src-tauri/src/${part.name}.rs`, import.meta.url), "utf8")));
async function scenarioGameParts() {
  assert.equal(platform, "windows", "this scenario runs on Windows");
  assert.ok(GAME_PARTS.length > 0, "no part has a pinned release");
  const steam = join(workRoot, "GameStandIn");
  const game = join(steam, "Steam", "steamapps", "common", "Hearts of Iron IV");
  await mkdir(game, { recursive: true });
  await writeFile(join(game, "hoi4.exe"), "stand-in");
  // As after a Steam update: a game that is newer than the one every part is made for.
  await writeFile(join(game, "launcher-settings.json"), JSON.stringify({ rawVersion: "9.99.1.0" }));
  // The app sees this folder as Steam's. Its data folder is the one of the test profile.
  appOverrides = { "ProgramFiles(x86)": steam };
  const inGame = async () => (await readdir(game)).filter((name) => name !== "launcher-settings.json").sort();
  const parts = async () => { await session.click("button", "Repair or add workflows"); await at("Update and repair"); await maintenanceTask("Add or remove parts"); };
  const click = async (label, done) => { await session.click("button", label, { timeout: 180_000 }); await session.waitUntil(async () => (await session.text()).includes(done), 180_000, done); };
  for (const [index, part] of GAME_PARTS.entries()) {
    const name = `Game Part ${index + 1} Mod`;
    const project = join(mods, `game_part_${index + 1}_mod`);
    const kept = join(profile, "data", part.folder);
    planner = await startPlannerFixture({ projectName: name });
    await launch();
    await createNew({ name, project, launcher: join(mods, `game_part_${index + 1}_mod.mod`) });
    await next();
    await chooseEnvironments("Claude Code");
    // The first mod of a player who wants everything: the extender with the picture tool and HOI4 Live Tools.
    const withTools = part.name === "extender";
    await chooseImage(withTools);
    if (withTools) await chooseWorkflows([part.title, "HOI4 Live"], /^HOI4 Live Tools/); else await chooseWorkflows([part.title]);
    await chooseGit("skip");
    assert.equal(await waitForReview(false), undefined);
    assert.deepEqual(await inGame(), ["hoi4.exe"], "nothing reaches the game before the installation is confirmed");
    await applyAndReady();
    assert.match(await session.text(), new RegExp(`${part.title} \\d+\\.\\d+\\.\\d+ is in your game folder`));
    const placed = await inGame();
    assert.ok(placed.includes(part.library), `${part.library} is missing: ${placed.join(", ")}`);
    step(`${part.title}: ticked in a new mod, its files are beside the game`, { placed });
    if (withTools) {
      const live = (await lockOf(project)).optional_workflows["workflow.live_tools"];
      assert.equal(live.state, "ready", `Live Tools beside the extender: ${live.reason}`);
      await assertMcpWorks(project);
      for (const server of ["hoi4_agent_tools", "hoi4_imagegen", "hoi4-live"]) assert.ok(result.mcpServers[server], `${server} is missing in the new mod`);
      step("a new mod with the extender, the picture tool and Live Tools: every server answers", { servers: Object.keys(result.mcpServers) });
    }
    await stopApp(); await launch();
    await importExisting(project, { expectExisting: true });
    await parts();
    await session.waitUntil(async () => (await session.text()).includes("is installed, but not active: your game version (9.99.1) is newer"), 60_000, "Setup says that the part is not active in this game");
    if (part.switches) {
      await click("Switch it off", `The ${part.name} is switched off.`);
      assert.deepEqual(await inGame(), ["hoi4.exe"]);
      await click("Switch it on", `The ${part.name} is switched on.`);
      assert.deepEqual(await inGame(), placed);
      step(`${part.title}: switched off and on again`);
    }
    await click(`Remove the ${part.name}`, `The ${part.name} was removed from this computer.`);
    assert.deepEqual(await inGame(), ["hoi4.exe"], "the removal left files beside the game");
    assert.ok(!existsSync(kept), `the removal left ${kept}`);
    await writeFile(join(game, part.library), "another tool");
    await session.click("button", `Install the ${part.name}`);
    await session.waitUntil(async () => (await session.text()).includes(`already has ${part.library} from another tool`), 180_000, "Setup names the other tool's file");
    assert.equal(await readFile(join(game, part.library), "utf8"), "another tool");
    await rm(join(game, part.library));
    // A part that can be switched off keeps its download after such a refusal. The other one leaves nothing.
    if (part.switches) await click(`Remove the ${part.name}`, `The ${part.name} was removed from this computer.`);
    assert.ok(!existsSync(kept), `the refused installation or the removal left ${kept}`);
    step(`${part.title}: removed without a rest, and a file of another tool stays`);
    await record(`game-part-${part.name}`);
    await stopApp();
  }
}
async function scenarioLiveTools() {
  assert.equal(platform, "windows", "this scenario runs on Windows");
  const project = join(mods, "live_acceptance_mod");
  const launcher = join(mods, "live_acceptance_mod.mod");
  planner = await startPlannerFixture({ projectName: "Live Acceptance Mod" });
  const kit = await mkdtemp(join(dirname(workRoot), "k-"));
  await exec("git", ["-c", "core.autocrlf=false", "-c", "core.longpaths=true", "clone", "-q", "--no-checkout", `https://github.com/${CURRENT_SOURCE}.git`, kit], { timeout: 600_000 });
  await git(kit, ["config", "core.longpaths", "true"]);
  await git(kit, ["update-ref", "refs/heads/main", (await git(kit, ["rev-parse", KIT_WITHOUT_LIVE_TOOLS])).trim()]);
  await git(kit, ["symbolic-ref", "HEAD", "refs/heads/main"]);
  appOverrides = { HOI4_MOD_SETUP_SOURCE_REPOSITORY: kit };
  await launch();
  await createNew({ name: "Live Acceptance Mod", project, launcher });
  await next();
  await chooseEnvironments("Claude Code", ["Codex"]);
  await chooseImage(false);
  await at("Optional workflows");
  await chooseWorkflows(["HOI4 Live"], /^HOI4 Live Tools/);
  await chooseGit("skip");
  assert.equal(await waitForReview(false), undefined);
  await applyAndReady(false, { title: /^Setup finished, but one part is missing$/ });
  const said = await session.text();
  assert.match(said, /Live testing could not be installed/);
  assert.doesNotMatch(said, /Every required check passed/);
  const liveState = async () => (await lockOf(project)).optional_workflows["workflow.live_tools"];
  const failed = await liveState();
  assert.equal(failed.state, "incomplete");
  step("the last page says that live testing could not be installed", { reason: failed.reason });
  appOverrides = {};
  await rm(kit, { recursive: true, force: true }).catch(() => {});
  await stopApp(); await launch();
  await importExisting(project, { expectExisting: true });
  await session.click("button", "Repair or add workflows"); await at("Update and repair");
  await maintenanceTask("Update everything");
  await reanalyse();
  await session.click("button", /^Review changes/);
  assert.equal(await waitForReview(true), undefined);
  await applyAndReady(true);
  const repaired = await liveState();
  assert.equal(repaired.state, "ready", `Live Tools after the update: ${repaired.reason}`);
  await assertMcpWorks(project);
  step("Update everything installed Live Tools, and its server answers");
}

// A project the user has made their own: learned notes, their own skill, edits to two installed skills and
// their own lines in CLAUDE.md and AGENTS.md, all committed. Update to an older kit and back to the latest,
// and after each update compare every file before and after. The user's bytes must survive, each clash must be
// shown as a conflict (kept with "Keep current"), and nothing of theirs may be overwritten without a question.
const OWN_LINE = "Own instruction: write every event title in title case, and never touch the vanilla files.";
const SKILL_LINE = "Own rule: always check the focus tree with the render tool before you report.";
const OWN_CODEX_SERVER = '[mcp_servers.erm_own_server]\ncommand = "node"\nargs = ["tools/erm-server.js"]';
const OWN_ALLOW_RULE = "Bash(git log:*)";
// A minimal stdio MCP server of the user's own: one tool, newline-delimited JSON-RPC.
const OWN_MCP_SERVER = `const readline = require("node:readline");
const send = (message) => process.stdout.write(JSON.stringify(message) + "\\n");
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  let request; try { request = JSON.parse(line); } catch { return; }
  if (request.id === undefined) return;
  if (request.method === "initialize") send({ jsonrpc: "2.0", id: request.id, result: { protocolVersion: request.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "erm-own-server", version: "1.0.0" } } });
  else if (request.method === "tools/list") send({ jsonrpc: "2.0", id: request.id, result: { tools: [{ name: "erm_ping", description: "Answers pong", inputSchema: { type: "object", properties: {} } }] } });
  else if (request.method === "tools/call") send({ jsonrpc: "2.0", id: request.id, result: { content: [{ type: "text", text: "pong" }] } });
  else send({ jsonrpc: "2.0", id: request.id, error: { code: -32601, message: "Method not found" } });
});
`;
const LEARNING_POINTERS = ["docs/mod/lessons.md", ".hoi4-agent/learning"];
function readFileSyncText(path) { return existsSync(path) ? readFileSync(path, "utf8") : ""; }
async function customize(project) {
  const own = {
    // The kit's learning store (.tools/README.md, Learning store): the mod's lessons, their archive and kit candidates.
    "docs/mod/lessons.md": "# Lessons\n\n- L1: The ERM focus tree needs a reload after each change.\n- L2: Keep events under erm.*.\n",
    "docs/mod/lessons-archive.md": "# Archived lessons\n\n- L0: An early note.\n",
    ".hoi4-agent/learning/kit-candidates.md": "# Kit candidates\n\n- K1: Focus trees need a reload after each change.\n",
    "notes/learned/what-we-learned.md": "# What we learned\n\n- Keep events under erm.*.\n",
    ".claude/skills/erm-own-skill/SKILL.md": "---\nname: erm-own-skill\ndescription: The mod author's own skill\n---\n\nCheck erm events against the style guide.\n",
    ".agents/skills/erm-own-skill/SKILL.md": "---\nname: erm-own-skill\ndescription: The mod author's own skill\n---\n\nCheck erm events against the style guide.\n",
  };
  for (const [path, text] of Object.entries(own)) {
    const existed = existsSync(join(project, path));
    await mkdir(dirname(join(project, path)), { recursive: true });
    // A store file the kit already made keeps its text, and the user's lesson is added to it.
    if (existed) await appendFile(join(project, path), `\n${text}`); else await writeFile(join(project, path), text);
  }
  const lock = await lockOf(project);
  const edited = (await managedSample(project, lock, 2)).map((file) => file.path);
  assert.equal(edited.length, 2, "two installed skills to edit");
  for (const path of edited) await appendFile(join(project, path), `\n${SKILL_LINE}\n`);
  const instructions = ["CLAUDE.md", "AGENTS.md"].filter((path) => existsSync(join(project, path)));
  assert.ok(instructions.length > 0, "the project has CLAUDE.md or AGENTS.md");
  for (const path of instructions) await appendFile(join(project, path), `\n${OWN_LINE}\n`);
  // The user's own preferences: an own MCP server for Claude Code and Codex, and an own permission rule.
  await mkdir(join(project, "tools"), { recursive: true });
  await writeFile(join(project, "tools/erm-server.js"), OWN_MCP_SERVER);
  const mcp = await readJson(join(project, ".mcp.json"));
  mcp.mcpServers = { ...mcp.mcpServers, erm_own_server: { command: "node", args: ["tools/erm-server.js"] } };
  await writeFile(join(project, ".mcp.json"), `${JSON.stringify(mcp, null, 2)}\n`);
  if (existsSync(join(project, ".codex/config.toml"))) await appendFile(join(project, ".codex/config.toml"), `\n${OWN_CODEX_SERVER}\n`);
  const settingsPath = join(project, ".claude/settings.json");
  const settings = existsSync(settingsPath) ? await readJson(settingsPath) : {};
  settings.permissions = { ...settings.permissions, allow: [...(settings.permissions?.allow ?? []), OWN_ALLOW_RULE] };
  await mkdir(dirname(settingsPath), { recursive: true });
  await writeFile(settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
  // What the kit's instructions point to (the learning store), so an update that drops the pointer is caught.
  const pointers = {};
  for (const path of instructions) pointers[path] = LEARNING_POINTERS.filter((pointer) => readFileSyncText(join(project, path)).includes(pointer));
  const identity = ["-c", "user.name=Mod Author", "-c", "user.email=author@example.invalid"];
  await git(project, ["add", "-A"]);
  await git(project, [...identity, "commit", "-m", "My own notes, skill and instructions"]);
  const ownHashes = {};
  for (const path of Object.keys(own)) ownHashes[path] = await fileHash(join(project, path));
  step("the user made the project their own and committed it", { ownFiles: Object.keys(own), editedSkills: edited, instructions });
  return { ownHashes, edited, instructions, pointers };
}
async function resolveConflictsKeepingCurrent() {
  const seen = [];
  for (let round = 0; round < 40 && (await heading()) === "Resolve file conflicts"; round += 1) {
    if (await session.isEnabled("button", "Apply")) break;
    const text = await session.text();
    seen.push(text.split("\n").find((line) => /\.(md|toml|json)$/.test(line.trim()))?.trim() ?? `conflict ${round + 1}`);
    await session.click("button", /^Keep current/);
    await pause(500);
  }
  return seen;
}
async function assertOwnKept(project, custom, label) {
  for (const [path, hash] of Object.entries(custom.ownHashes)) {
    softAssert(existsSync(join(project, path)), `${label}: the user's ${path} is gone`);
    if (existsSync(join(project, path))) softAssert(await fileHash(join(project, path)) === hash, `${label}: the user's ${path} changed`);
  }
  for (const path of custom.edited) softAssert((await readFile(join(project, path), "utf8")).includes(SKILL_LINE), `${label}: the user's line in ${path} is gone`);
  for (const path of custom.instructions) softAssert((await readFile(join(project, path), "utf8")).includes(OWN_LINE), `${label}: the user's line in ${path} is gone`);
  softAssert(Boolean((await readJson(join(project, ".mcp.json"))).mcpServers?.erm_own_server), `${label}: the user's own MCP server left .mcp.json`);
  if (existsSync(join(project, ".codex/config.toml"))) softAssert(readFileSyncText(join(project, ".codex/config.toml")).includes("[mcp_servers.erm_own_server]"), `${label}: the user's own MCP server left .codex/config.toml`);
  softAssert(((await readJson(join(project, ".claude/settings.json"))).permissions?.allow ?? []).includes(OWN_ALLOW_RULE), `${label}: the user's own permission rule left .claude/settings.json`);
  for (const [path, pointers] of Object.entries(custom.pointers)) {
    for (const pointer of pointers) softAssert(readFileSyncText(join(project, path)).includes(pointer), `${label}: ${path} no longer points to ${pointer}, so the agent stops using the learning store`);
  }
}
async function repairKeepsOwn(project, custom) {
  await stopApp(); await launch();
  await importExisting(project, { expectExisting: true });
  await session.click("button", "Repair or add workflows"); await at("Update and repair");
  await session.click("button", /^Repair installation/);
  const refusal = await waitForReview(true, { conflicts: "keep" });
  assert.equal(refusal, undefined, `repair was refused: ${refusal}`);
  const conflicts = (await heading()) === "Resolve file conflicts" ? await resolveConflictsKeepingCurrent() : [];
  await applyAndReady(true);
  await assertOwnKept(project, custom, "repair after the updates");
  step("repair after the updates: every own file, line, setting, server entry and learning pointer survived", { conflicts });
}
async function updateTo(project, target, custom, label) {
  await stopApp(); await launch();
  await importExisting(project, { expectExisting: true });
  await session.click("button", "Repair or add workflows"); await at("Update and repair");
  await maintenanceTask("Update everything");
  if (target !== "latest") {
    await session.selectOption("Target version", "pinned_commit");
    await session.fill("Commit", target);
  }
  await reanalyse();
  await session.click("button", /^Review changes/);
  const refusal = await waitForReview(true, { conflicts: "keep" });
  assert.equal(refusal, undefined, `${label}: the update was refused: ${refusal}`);
  const conflicts = (await heading()) === "Resolve file conflicts" ? await resolveConflictsKeepingCurrent() : [];
  await applyAndReady(true);
  const changed = (await git(project, ["status", "--porcelain", "--untracked-files=all"])).trim().split("\n").filter(Boolean);
  const diff = await git(project, ["diff", "--no-color", "-U2", "--", ...custom.edited, ...custom.instructions]);
  (result.customizedDiffs ??= []).push({ label, conflicts, changed: changed.slice(0, 200), userFileDiff: diff.slice(0, 8000) });
  await assertOwnKept(project, custom, label);
  step(`${label}: every own file is byte-identical and every own line, setting, server entry and learning pointer survived`, { conflicts, filesChangedByUpdate: changed.length });
  await git(project, ["add", "-A"]);
  await git(project, ["-c", "user.name=Mod Author", "-c", "user.email=author@example.invalid", "commit", "--allow-empty", "-m", `After ${label}`]);
}
async function scenarioCustomizedUpdate() {
  const imported = scenario === "customized-import";
  const project = join(mods, imported ? "existing_repo_mod" : "custom_acceptance_mod");
  const launcher = join(mods, "custom_acceptance_mod.mod");
  planner = await startPlannerFixture({ projectName: imported ? "Existing Repo Mod" : "Custom Acceptance Mod" });
  if (imported) {
    await writeSyntheticMod(project);
    await git(project, ["add", "-A"]);
    await git(project, ["-c", "user.name=Mod Author", "-c", "user.email=author@example.invalid", "commit", "-m", "Before setup"]);
    await launch();
    await importExisting(project);
    await chooseEnvironments("Claude Code", ["Codex"]);
    await chooseImage(false);
    await chooseWorkflows();
    await chooseGit("preserve", { initialCommit: false });
  } else {
    await launch();
    await createNew({ name: "Custom Acceptance Mod", project, launcher });
    await next();
    await chooseEnvironments("Claude Code", ["Codex"]);
    await chooseImage(true);
    await chooseWorkflows();
    await chooseGit("initialize");
  }
  assert.equal(await waitForReview(false), undefined);
  await applyAndReady();
  if (imported) {
    await git(project, ["add", "-A"]);
    await git(project, ["-c", "user.name=Mod Author", "-c", "user.email=author@example.invalid", "commit", "-m", "Setup installed"]);
  }
  const custom = await customize(project);
  // The published kit release package-2026-12-05. An unreleased commit can fail its manifest check (run 50037471255).
  const pinned = process.env.E2E_OLDER_KIT ?? "e33ab3592ed9dba285b224622620c59358404f7c";
  await updateTo(project, pinned, custom, "update to the older kit");
  await updateTo(project, "latest", custom, "update back to the latest kit");
  await repairKeepsOwn(project, custom);
  await assertMcpWorks(project);
}

// ---------------------------------------------------------------- one-click, python, stale-tools
// A client the user started from Setup: the start button runs only an executable whose publisher it verified
// (Authenticode "Anthropic, PBC" or "OpenAI OpCo, LLC" on Windows, the published release hash on Linux), so a
// harness stand-in is never run. The scenario proves what the unmodified app does with a client that is on PATH
// and detected but cannot be verified: it says so, runs nothing, makes no commit and keeps the permission switch.
// A real start of the signed clients is not reachable from a disposable runner without their accounts: see notRun.
const CLAUDE_CODE_NAMES = ["claude", "claude.exe", "claude.cmd", "codex", "codex.exe", "codex.cmd"];
async function writeClientStandins(directory, logPath) {
  await mkdir(directory, { recursive: true });
  const script = join(directory, "standin-log.mjs");
  await writeFile(script, [
    'import { appendFileSync } from "node:fs";',
    "const [, , client, ...argv] = process.argv;",
    `appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ client, argv, cwd: process.cwd(), env: { PATH: process.env.PATH, HOME: process.env.HOME ?? process.env.USERPROFILE } }) + "\\n");`,
    "process.exit(0);", ""].join("\n"));
  for (const client of ["claude", "codex"]) {
    if (platform === "windows") await writeFile(join(directory, `${client}.cmd`), `@echo off\r\n"${process.execPath}" "${script}" ${client} %*\r\n`);
    else {
      await writeFile(join(directory, client), `#!/bin/sh\nexec "${process.execPath}" "${script}" ${client} "$@"\n`, { mode: 0o755 });
    }
  }
}
async function standinRuns(logPath) {
  if (!existsSync(logPath)) return [];
  return (await readFile(logPath, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line));
}
async function agentLaunchRecords() {
  const file = platform === "windows" ? join(profile, "config", "HOI4 Mod Setup", "agent-launch.json") : join(profile, "config", "hoi4-mod-setup", "agent-launch.json");
  if (!existsSync(file)) return {};
  return JSON.parse(await readFile(file, "utf8")).mods ?? {};
}
// Press a start action and return the status line it shows. `pattern` names the button, `which` the panel.
async function pressStart(pattern, which) {
  await session.click("button", pattern, { timeout: 60_000 });
  // Since 1.0 one panel serves both screens: the result of a start sits in `.agent-launch-status`, and the reason a
  // client is not started sits above the command in `.agent-launch-manual`. Both are role=status lines.
  const selector = which === "ready" ? ".agent-launch .agent-launch-status[role=status], .agent-launch .agent-launch-manual p[role=status]" : ".agent-start-panel .agent-launch-status[role=status], .agent-start-panel .agent-launch-manual p[role=status]";
  return session.waitUntil(async () => {
    const text = await session.run("return document.querySelector(arguments[0])?.innerText ?? '';", selector);
    // While the app repeats its final check before a start, it says so. The answer replaces that line.
    return text && !/^Starting|^Opening|^Setup is checking the mod/.test(text) ? text : false;
  }, 200_000, `status line after ${which} start`);
}
// The stand-ins are found on PATH but are not publisher-verified builds, so Setup starts nothing and shows one command
// that enters the mod folder first. A client Setup cannot verify never gets the bypass flag (agent_launch.rs), so the
// shown flags are the ones of command permissions off, whatever the switch says.
const MANUAL_START = {
  "Claude Code": "claude",
  Codex: "codex --ask-for-approval on-request --sandbox workspace-write",
  "Gemini CLI": "gemini",
};
function notVerifiedPattern(label) {
  const origin = label === "Claude Code" ? "Anthropic" : "the official installer";
  return new RegExp(`^${label} is on this computer, but Setup cannot confirm it came from ${origin}, so it will not start it for you\\.$`);
}
async function shownManualStart(which) {
  const scope = which === "ready" ? ".agent-launch" : ".agent-start-panel .agent-launch";
  return session.run(`
    const box = document.querySelector(arguments[0] + " .agent-launch-manual");
    if (!box) return null;
    return {
      folder: box.querySelector(".agent-launch-folder code")?.innerText ?? null,
      command: box.querySelector(".agent-launch-command code")?.innerText ?? null,
      copy: [...box.querySelectorAll("button")].some((button) => button.innerText.trim() === "Copy command"),
    };`, scope);
}
// The previous answer can still be on screen for a moment, so wait for the manual block to show the command.
async function assertManualStart(which, label, permissions, project, where) {
  const expected = MANUAL_START[label];
  const entered = (command) => /^cd "(.*)"\s*(?:&&|;)\s+(.*)$/s.exec(command ?? "");
  const shown = await session.waitUntil(async () => { const box = await shownManualStart(which); return entered(box?.command)?.[2] === expected && box; }, 30_000, `${where}: the command to run by hand`)
    .catch(async () => (await shownManualStart(which)) ?? {});
  const parts = entered(shown.command);
  assert.ok(parts, `${where}: the shown command does not enter the mod folder first: ${shown.command}`);
  assert.equal(parts[2], expected, `${where}: the command shown for ${label} (command permissions ${permissions ? "on" : "off"})`);
  assert.ok(!/bypass|yolo/i.test(parts[2]), `${where}: an unverified client was given a bypass flag`);
  const folder = parts[1].replace(/\\"/g, '"').replace(/^\\\\\?\\/, "");
  assert.equal(platform === "windows" ? resolve(folder).toLowerCase() : resolve(folder), platform === "windows" ? resolve(project).toLowerCase() : resolve(project), `${where}: the mod folder in the command`);
  assert.ok(shown.copy, `${where}: no Copy command button`);
}
// The switch is saved through the app, and Setup 1.0.0 showed the new state only once the save returned. Wait for
// the saved state instead of reading it right after the click (it raced on Windows: "did not become checked" while
// the screen already said On).
// Agent settings is a small fold-out on the hero row (and the panel on Update and repair): open it if it is closed.
async function openAgentSettings() {
  const opened = await session.run("const d = document.querySelector('details.agent-launch-settings, details.agent-launch-settings-menu'); return !!(d && d.open);");
  if (!opened) await session.clickText("Agent settings");
}
async function setCommandPermissions(on) {
  if ((await session.isChecked("checkbox", /^Command permissions/)) !== on) {
    const element = await session.element("checkbox", /^Command permissions/);
    await session.run("arguments[0].click();", element);
  }
  await session.waitUntil(async () => (await session.isChecked("checkbox", /^Command permissions/)) === on, 30_000, `Command permissions ${on ? "on" : "off"}`);
}
async function oneClickMod({ name, project, launcher, primary, additional, label }) {
  const logPath = join(workRoot, "standin-runs.jsonl");
  await createNew({ name, project, launcher });
  await next();
  await at("Coding clients");
  // The stand-ins are on PATH, so Setup finds both clients and never asks "Use it anyway".
  const found = await session.waitUntil(async () => { const n = (await session.text()).match(/Found on this computer/g)?.length ?? 0; return n >= 2 && n; }, 60_000, "Found on this computer for both stand-in clients");
  step("the coding-clients list shows both stand-in clients as found on this computer", { count: found });
  await chooseEnvironments(primary, additional);
  assert.deepEqual(result.missingClientQuestions ?? [], [], "Setup asked about a client that the stand-ins put on PATH");
  await chooseImage(false);
  await chooseWorkflows();
  await chooseGit("initialize");
  assert.equal(await waitForReview(false), undefined);
  await applyAndReady();
  const head = (await git(project, ["rev-parse", "HEAD"])).trim();
  // The hero keeps only the row when the client was found: no not-found note, and its own data attribute says found.
  assert.equal(await session.attribute("region", "Start the agent", "data-client-found"), "true", `${label} is not reported as found on the Ready screen`);
  assert.ok(!(await session.text()).includes(`${label} was not found on this computer.`), `${label} is reported as not found on the Ready screen`);
  // The permission sentence and the switch live in Agent settings, the small button on the hero row.
  const sentence = "The agent runs commands on this computer without asking each time.";
  await openAgentSettings();
  await session.waitUntil(async () => (await session.text()).includes(sentence), 30_000, "the command-permissions sentence while the switch is on");
  step(`${label} shown as found on this computer on the Ready screen`);
  // Ready screen: the start action.
  const readyMessage = await pressStart(new RegExp(`^Open in ${label}`), "ready");
  step(`Ready screen start action for ${label}`, { message: readyMessage.slice(0, 400) });
  await record(`ready-start-${label.replace(/\W/g, "")}`);
  assert.match(readyMessage, notVerifiedPattern(label), `unexpected start result: ${readyMessage}`);
  await assertManualStart("ready", label, true, project, "Ready screen");
  assert.ok(!(await session.text()).includes("Open the official install page"), "a found client is sent to the install page");
  // Command permissions: off in the Agent settings, then the action again, then on.
  await openAgentSettings();
  await setCommandPermissions(false);
  await session.waitUntil(async () => (await session.text()).includes("The agent asks before it runs commands in this mod."), 30_000, "the off-state sentence");
  const off = Object.values(await agentLaunchRecords()).filter((record) => record.command_permissions === false);
  assert.equal(off.length, 1, "switching Command permissions off did not persist one per-mod record");
  // After an unverified start the panel stays in its manual state with no start button, so only press it when it is there.
  const startAgain = new RegExp(`^Open in ${label}|^${label} opened`);
  if (await session.has("button", startAgain)) {
    const offMessage = await pressStart(startAgain, "ready");
    assert.match(offMessage, notVerifiedPattern(label), `unexpected start result with command permissions off: ${offMessage}`);
  }
  await assertManualStart("ready", label, false, project, "Ready screen, command permissions off");
  await setCommandPermissions(true);
  await session.waitUntil(async () => (await session.text()).includes(sentence), 30_000, "the on-state sentence");
  assert.equal(Object.values(await agentLaunchRecords()).filter((record) => record.command_permissions === false).length, 0, "switching Command permissions back on left the off record");
  step("command permissions off then on persisted per mod, and an unverified client never got the bypass flag");
  // Maintenance screen: the Start the agent panel.
  await openMaintenance();
  // Since 1.0 the Update and repair panel names the action "Open in <client>", as the Ready screen does.
  const maintenanceStart = new RegExp(`^Open in ${label}|^Start ${label}`);
  assert.ok(await session.has("button", maintenanceStart), `the Update and repair screen has no Open in ${label} action`);
  const maintenanceMessage = await pressStart(maintenanceStart, "maintenance");
  step(`maintenance start action for ${label}`, { message: maintenanceMessage.slice(0, 400) });
  assert.match(maintenanceMessage, notVerifiedPattern(label), `unexpected maintenance start result: ${maintenanceMessage}`);
  await assertManualStart("maintenance", label, true, project, "Update and repair");
  // Nothing ran, nothing was committed and no start was recorded.
  assert.deepEqual(await standinRuns(logPath), [], "an unverified stand-in client was run by the app");
  assert.equal((await git(project, ["rev-parse", "HEAD"])).trim(), head, "a refused start made a Git commit");
  assert.equal((await git(project, ["status", "--porcelain", "--untracked-files=all"])).trim(), "", "a refused start left the mod dirty");
  assert.equal(Object.values(await agentLaunchRecords()).filter((record) => record.committed_before_start).length, 0, "a refused start recorded a save commit");
  step("no stand-in ran, HEAD is unchanged, the tree is clean and no start commit was recorded");
}
async function scenarioOneClick() {
  planner = await startPlannerFixture({ projectName: "One Click Mod" });
  const logPath = join(workRoot, "standin-runs.jsonl");
  const standins = join(workRoot, "client-standins");
  await writeClientStandins(standins, logPath);
  const rest = pathWithout(CLAUDE_CODE_NAMES);
  appOverrides = { PATH: platform === "windows" ? `${standins}${delimiter}${rest}` : `${standins}${delimiter}/usr/bin${delimiter}${rest}` };
  (result.notRun ??= []).push({ step: "a real start of Claude Code and Codex: argv, working folder and the save commit before the first start", reason: "the app starts only publisher-verified signed clients (D-220 forbids running it here, and stand-ins are refused by design), and the signed clients need accounts the disposable runner does not have" });
  await launch();
  await oneClickMod({ name: "One Click Mod", project: join(mods, "one_click_mod"), launcher: join(mods, "one_click_mod.mod"), primary: "Claude Code", additional: ["Codex"], label: "Claude Code" });
  await launch();
  await oneClickMod({ name: "One Click Codex Mod", project: join(mods, "one_click_codex_mod"), launcher: join(mods, "one_click_codex_mod.mod"), primary: "Codex", additional: ["Claude Code"], label: "Codex" });
}

// ---------------------------------------------------------------- gemini
// Gemini CLI is an npm package with no publisher signature, so Setup starts a `gemini` on PATH only when it is the
// official @google/gemini-cli package: the command sits inside the package, or the npm shim sits beside its
// node_modules/@google/gemini-cli folder. The stand-in below is built that way and records argv and the working
// folder; a second stand-in without the package folder is a gemini of another origin and must be refused.
async function writeGeminiStandin(directory, logPath, { official }) {
  await mkdir(directory, { recursive: true });
  if (official) {
    const packageDirectory = join(directory, "node_modules", "@google", "gemini-cli");
    await mkdir(packageDirectory, { recursive: true });
    await writeFile(join(packageDirectory, "package.json"), JSON.stringify({ name: "@google/gemini-cli", version: "0.0.0-standin" }));
  }
  const script = join(directory, "standin-log.mjs");
  await writeFile(script, [
    'import { appendFileSync } from "node:fs";',
    "const [, , client, ...argv] = process.argv;",
    `appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ client, argv, cwd: process.cwd() }) + "\\n");`,
    "process.exit(0);", ""].join("\n"));
  if (platform === "windows") await writeFile(join(directory, "gemini.cmd"), `@echo off\r\n"${process.execPath}" "${script}" gemini %*\r\n`);
  else await writeFile(join(directory, "gemini"), `#!/bin/sh\nexec "${process.execPath}" "${script}" gemini "$@"\n`, { mode: 0o755 });
}
const GEMINI_FIRST_MESSAGE = "Read the project instructions, then say in a few lines what this mod is, which tools answer and what I could do first. Change nothing yet and tell me when you are ready.";
async function waitForStandinRuns(logPath, count, what) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const runs = await standinRuns(logPath);
    if (runs.length >= count) return runs;
    await new Promise((done) => setTimeout(done, 500));
  }
  assert.fail(`${what}: the stand-in was started ${(await standinRuns(logPath)).length} times, expected ${count}`);
}
const samePath = (a, b) => (platform === "windows" ? resolve(a).toLowerCase() === resolve(b).toLowerCase() : resolve(a) === resolve(b));
async function geminiMod({ name, project, launcher, official }) {
  const label = "Gemini CLI";
  const logPath = join(workRoot, "standin-runs.jsonl");
  await createNew({ name, project, launcher });
  await next();
  await at("Coding clients");
  await session.waitUntil(async () => /Found on this computer/.test(await session.text()), 60_000, "Found on this computer for the Gemini CLI stand-in").catch(async (error) => {
    // Say what the app was given, so a run that finds no stand-in names the cause (PATH, file, or the card text).
    const folder = String(appOverrides.PATH ?? "").split(delimiter)[0];
    const listing = await readdir(folder).catch((listError) => `unreadable: ${listError.message}`);
    const cards = (await session.text()).split("\n").filter((line) => /on this computer/i.test(line)).join(" | ");
    // What the app's own detection returns now, and the PATH the app process sees, so harness and product can be told apart.
    const ask = async (script) => (typeof session.run === "function" ? session.run(script).then((value) => JSON.stringify(value), (askError) => `error: ${askError.message}`) : "not available on this platform");
    const detected = await ask("return window.__TAURI_INTERNALS__.invoke('detect_coding_environments');");
    const gemini = await ask("return [...document.querySelectorAll('.coding-environment-copy')].map((el) => el.innerText.replace(/\\s+/g, ' ')).filter((text) => /gemini/i.test(text));");
    throw new Error(`${error.message}. First PATH folder ${folder} holds ${JSON.stringify(listing)}. Detection now: ${detected}. Gemini card: ${gemini}. Cards: ${cards}`);
  });
  await chooseEnvironments(label, []);
  assert.deepEqual(result.missingClientQuestions ?? [], [], "Setup asked about Gemini CLI although a gemini command is on PATH");
  await chooseImage(false);
  await chooseWorkflows();
  await chooseGit("initialize");
  assert.equal(await waitForReview(false), undefined);
  await applyAndReady();
  assert.equal(await session.attribute("region", "Start the agent", "data-client-found"), "true", "Gemini CLI is not reported as found on the Ready screen");
  assert.ok(await session.has("button", /^Open in Gemini CLI/), "the Ready screen has no Open in Gemini CLI button");
  step("the Ready screen offers Open in Gemini CLI and reports it found");
  if (!official) {
    const earlier = (await standinRuns(logPath)).length;
    const message = await pressStart(/^Open in Gemini CLI|^Gemini CLI opened/, "ready");
    assert.match(message, notVerifiedPattern(label), `unexpected start result for a gemini of another origin: ${message}`);
    await assertManualStart("ready", label, true, project, "Ready screen");
    assert.deepEqual((await standinRuns(logPath)).slice(earlier), [], "a gemini of another origin was run by the app");
    step("a gemini that is not the official package was refused with the command to run by hand");
    return;
  }
  const before = (await standinRuns(logPath)).length;
  const message = await pressStart(/^Open in Gemini CLI|^Gemini CLI opened/, "ready");
  assert.equal(message, "Gemini CLI opened successfully.", `unexpected start result: ${message}`);
  const first = (await waitForStandinRuns(logPath, before + 1, "Open with command permissions on"))[before];
  assert.deepEqual(first.argv, ["--approval-mode", "yolo", "-i", GEMINI_FIRST_MESSAGE], "Gemini start arguments with command permissions on");
  assert.ok(samePath(first.cwd, project), `Gemini started in ${first.cwd}, not in the mod folder ${project}`);
  step("Open started the Gemini CLI stand-in with --approval-mode yolo and the first message, in the mod folder", { argv: first.argv.slice(0, 3), cwd: first.cwd });
  await openAgentSettings();
  await setCommandPermissions(false);
  const offMessage = await pressStart(/^Open in Gemini CLI|^Gemini CLI opened/, "ready");
  assert.equal(offMessage, "Gemini CLI opened successfully.", `unexpected start result with command permissions off: ${offMessage}`);
  const second = (await waitForStandinRuns(logPath, before + 2, "Open with command permissions off"))[before + 1];
  assert.deepEqual(second.argv, ["-i", GEMINI_FIRST_MESSAGE], "Gemini start arguments with command permissions off");
  assert.ok(samePath(second.cwd, project), "the second Gemini start used another folder");
  assert.equal(Object.values(await agentLaunchRecords()).filter((record) => record.committed_before_start).length, 1, "the save commit before the first start was not recorded once");
  step("with command permissions off Gemini was started without an approval flag", { argv: second.argv.slice(0, 1) });
  await setCommandPermissions(true);
}
async function scenarioGemini() {
  planner = await startPlannerFixture({ projectName: "Gemini Mod" });
  const logPath = join(workRoot, "standin-runs.jsonl");
  const official = join(workRoot, "gemini-official");
  const other = join(workRoot, "gemini-other");
  await writeGeminiStandin(official, logPath, { official: true });
  await writeGeminiStandin(other, logPath, { official: false });
  const rest = pathWithout(["gemini", "gemini.cmd", "gemini.exe"]);
  appOverrides = { PATH: platform === "windows" ? `${official}${delimiter}${rest}` : `${official}${delimiter}/usr/bin${delimiter}${rest}` };
  await launch();
  await geminiMod({ name: "Gemini Mod", project: join(mods, "gemini_mod"), launcher: join(mods, "gemini_mod.mod"), official: true });
  appOverrides = { PATH: platform === "windows" ? `${other}${delimiter}${rest}` : `${other}${delimiter}/usr/bin${delimiter}${rest}` };
  await launch();
  await geminiMod({ name: "Gemini Other Mod", project: join(mods, "gemini_other_mod"), launcher: join(mods, "gemini_other_mod.mod"), official: false });
  (result.notRun ??= []).push({ step: "a real Gemini CLI start and its Google sign-in", reason: "the stand-in records the start only. The real CLI needs a Google account, which the disposable runner does not have" });
}

const PYTHON_NAMES = ["python.exe", "python3.exe", "python3", "python"];
async function pythonRow() {
  return session.waitUntil(async () => {
    const text = await session.text();
    const at0 = text.indexOf("Python for HOI4 Agent Tools");
    if (at0 < 0) return false;
    const match = text.slice(at0).match(/Python for HOI4 Agent Tools\s*\n?\s*(?:[✓!×]\s*\n?\s*)?(Found|Setup installs it|Missing)/u);
    return match ? { status: match[1], text: text.slice(at0, at0 + 900) } : false;
  }, 120_000, "Python requirement row");
}
// Hide every Python the app's lookup can reach: PATH, Program Files, C:\Python3x on Windows, /usr/bin and /usr/local/bin on Linux.
async function hidePythons() {
  const parked = [];
  const move = async (from, to) => {
    if (platform === "windows") { const { rename } = await import("node:fs/promises"); await rename(from, to); }
    else await exec("/usr/bin/sudo", ["-n", "/bin/mv", from, to], { timeout: 30_000 });
    parked.push([from, to]);
  };
  if (platform === "windows") {
    for (const entry of await readdir("C:\\")) if (/^python3/i.test(entry)) await move(join("C:\\", entry), join("C:\\", `${entry}-parked-by-acceptance`));
  } else {
    for (const path of ["/usr/bin/python3", "/usr/bin/python", "/usr/local/bin/python3", "/usr/local/bin/python"]) {
      try { await import("node:fs/promises").then((fs) => fs.lstat(path)); } catch { continue; }
      await move(path, `${path}.parked-by-acceptance`);
    }
  }
  // HARNESS check on Linux: after parking, no PATH folder may still hold a Python. On Windows pathWithout drops those folders from the app's PATH.
  if (platform !== "windows") {
    for (const directory of (process.env.PATH ?? "").split(delimiter)) {
      if (!directory.startsWith("/")) continue;
      for (const name of PYTHON_NAMES) assert.ok(!existsSync(join(directory, name)), `HARNESS: ${join(directory, name)} is still on PATH after hiding Python`);
    }
  }
  return async () => {
    const { rename } = await import("node:fs/promises");
    for (const [from, to] of parked.reverse()) {
      if (platform === "windows") await rename(to, from); else await exec("/usr/bin/sudo", ["-n", "/bin/mv", to, from], { timeout: 30_000 });
    }
  };
}
async function scenarioPython() {
  planner = await startPlannerFixture({ projectName: "Python Found Mod" });
  const fakeProgramFiles = join(workRoot, "ProgramFilesEmpty");
  await mkdir(fakeProgramFiles, { recursive: true });
  const hidden = () => platform === "windows"
    ? { PATH: pathWithout(PYTHON_NAMES), ProgramFiles: fakeProgramFiles, "ProgramFiles(x86)": fakeProgramFiles, ProgramW6432: fakeProgramFiles }
    : {};
  const restore = await hidePythons();
  try {
    // (c) Only a Python 3.8 is on PATH. Its folder name carries the version, which the lookup reads before it runs anything.
    const oldRoot = platform === "windows" ? "C:\\Python38-acceptance" : "/tmp/python3.8-acceptance/bin";
    await mkdir(oldRoot, { recursive: true });
    const oldPython = join(oldRoot, platform === "windows" ? "python.exe" : "python3");
    await copyFile(platform === "windows" ? process.execPath : "/bin/true", oldPython);
    const { chmod } = await import("node:fs/promises");
    await chmod(oldPython, 0o755);
    try {
      appOverrides = { ...hidden(), PATH: `${oldRoot}${delimiter}${platform === "windows" ? pathWithout(PYTHON_NAMES) : `/usr/bin${delimiter}/bin`}` };
      await launch();
      assert.equal(await reachReview(join(mods, "python_old_mod"), join(mods, "python_old_mod.mod"), "Python Old Mod"), undefined);
      const old = await pythonRow();
      step("review screen with only Python 3.8 on PATH", old);
      // The old one stays where it is and Setup installs the right one beside it.
      assert.equal(old.status, "Setup installs it");
    } finally { await rm(platform === "windows" ? oldRoot : dirname(oldRoot), { recursive: true, force: true }).catch(() => {}); }
    // (a) No Python at all: Setup installs it. The scenario clean-pc does that for real.
    appOverrides = hidden();
    await launch();
    assert.equal(await reachReview(join(mods, "python_absent_mod"), join(mods, "python_absent_mod.mod"), "Python Absent Mod"), undefined);
    const missing = await pythonRow();
    step("review screen with no Python", missing);
    assert.equal(missing.status, "Setup installs it");
  } finally { await restore(); }
  // (b) The runner's supported Python.
  appOverrides = {};
  const projectB = join(mods, "python_found_mod");
  await launch();
  assert.equal(await reachReview(projectB, join(mods, "python_found_mod.mod"), "Python Found Mod"), undefined);
  const found = await pythonRow();
  step("review screen with the runner's Python", found);
  assert.equal(found.status, "Found");
  const path = found.text.match(/\(([^)]+)\)/)?.[1];
  assert.ok(path && existsSync(path), `HARNESS: the Found row names no existing interpreter: ${found.text.slice(0, 300)}`);
  const { stdout } = await exec(path, ["--version"], { timeout: 30_000 });
  const [, major, minor] = stdout.match(/Python (\d+)\.(\d+)/) ?? [];
  assert.ok(Number(major) === 3 && Number(minor) >= 9 && Number(minor) <= 13, `HARNESS: the found Python is ${stdout.trim()}, outside 3.9 to 3.13`);
  step("the Found row names a supported Python", { version: stdout.trim() });
  await applyAndReady();
  // The product reports Python through the HOI4 Agent Tools row (there is no separate development tools row).
  const ready = result.readinessChecks.find((check) => check.id === "mcp.hoi4");
  assert.ok(ready, "HARNESS OR PRODUCT: the readiness report has no mcp.hoi4 row");
  assert.equal(ready.status, "pass", `mcp.hoi4 is ${ready.status}: ${ready.message}`);
  await assertMcpWorks(projectB);
}

function compareVersions(a, b) {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < 3; i += 1) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}
async function scenarioStaleTools() {
  const project = join(mods, "stale_tools_mod");
  const launcher = join(mods, "stale_tools_mod.mod");
  planner = await startPlannerFixture({ projectName: "Stale Tools Mod" });
  // The prefix Setup installs HOI4 Agent Tools into (paths.rs windows_npm_prefix and linux_npm_prefix).
  const prefix = platform === "windows" ? join(profile, "config", "npm") : join(profile, "data", "hoi4-mod-setup", "npm");
  const packageJson = join(prefix, platform === "windows" ? "node_modules" : "lib/node_modules", "hoi4-agent-tools", "package.json");
  const npmEnv = { ...process.env, npm_config_cache: join(workRoot, "npm-cache"), npm_config_update_notifier: "false", npm_config_fund: "false", npm_config_audit: "false" };
  const npm = (args) => exec(platform === "windows" ? "npm.cmd" : "npm", args, { env: npmEnv, shell: platform === "windows", timeout: 300_000, maxBuffer: 16 * 1024 * 1024 });
  const { stdout: listed } = await npm(["view", "hoi4-agent-tools", "versions", "--json"]);
  const versions = JSON.parse(listed).filter((value) => /^\d+\.\d+\.\d+$/.test(value)).sort(compareVersions);
  assert.ok(versions.length >= 2, `HARNESS: npm lists only ${versions.length} release versions of hoi4-agent-tools`);
  const old = process.env.E2E_STALE_TOOLS ?? versions[Math.max(0, versions.length - 3)];
  await mkdir(prefix, { recursive: true });
  await npm(["install", "-g", "--prefix", prefix, `hoi4-agent-tools@${old}`]);
  const before = JSON.parse(await readFile(packageJson, "utf8"));
  assert.equal(before.version, old, "HARNESS: the stale package was not installed at the requested version");
  step("an older hoi4-agent-tools is under the prefix Setup uses", { version: old, latestPublished: versions.at(-1) });
  await launch();
  await createNew({ name: "Stale Tools Mod", project, launcher });
  await next();
  await chooseEnvironments("Claude Code");
  await chooseImage(false);
  await chooseWorkflows();
  await chooseGit("skip");
  assert.equal(await waitForReview(false), undefined);
  await applyAndReady();
  const after = JSON.parse(await readFile(packageJson, "utf8"));
  assert.notEqual(after.version, old, `HARNESS OR PRODUCT: the old hoi4-agent-tools ${old} is still installed (if it is the version Setup pins, set E2E_STALE_TOOLS to an older one)`);
  assert.ok(compareVersions(after.version, old) > 0, `Setup replaced ${old} with an older ${after.version}`);
  step("after the install the package under the prefix is the pinned version, not the old one", { before: old, after: after.version });
  await assertMcpWorks(project);
  const server = result.mcpServers.hoi4_agent_tools;
  assert.notEqual(server.version, old, "the MCP server still answers as the old version");
  if (server.version !== after.version) step("the MCP server reports a version string unlike the package version", { server: server.version, package: after.version });
  step("the MCP server answers from the pinned version", { server: server.version });
}

// ---------------------------------------------------------------- run
try {
  await withInstalledApp(async () => {
    try {
      await { "git-new": scenarioGitNew, "git-existing": scenarioGitExisting, paths: scenarioPaths, node: scenarioNode, "no-git": scenarioNoGit,
        "clean-pc": scenarioCleanPc, offline: scenarioOffline, locked: scenarioLocked, workflows: scenarioWorkflows, "live-tools": KIT_REF ? scenarioPinNewMod : scenarioLiveTools, "game-parts": scenarioGameParts, repeat: scenarioRepeat, upgrade: scenarioUpgrade, "update-last": KIT_REF ? scenarioPinUpdate : scenarioUpdateLast, keyboard: scenarioKeyboard,
        "customized-update": scenarioCustomizedUpdate, "customized-import": scenarioCustomizedUpdate,
        "one-click": scenarioOneClick, gemini: scenarioGemini, python: scenarioPython, "stale-tools": scenarioStaleTools }[scenario]();
      assert.ok(!result.pageErrors?.length, `The renderer reported an uncaught error: ${result.pageErrors?.[0]}`);
      assert.equal(result.faults?.length ?? 0, 0, `Faults recorded during the run: ${(result.faults ?? []).join(" | ")}`);
      assert.equal(await fileHash(executable), result.executableSha256, "The app changed during the test.");
    } catch (error) {
      result.error = String(error.message).slice(0, 2000);
      try { result.failureClass = await classifyFailure(error); error.message = `${result.failureClass}: ${error.message}`; result.error = String(error.message).slice(0, 2000); } catch { /* best effort */ }
      if (session) {
        try { await record("failure"); } catch { /* keep the primary failure */ }
        // The reason of a missing part stands under Show details.
        try { await session.run("document.querySelectorAll('main details').forEach((d) => { d.open = true; });"); } catch { /* best effort */ }
        try { result.failureText = (await session.text()).slice(0, 6000); } catch { /* best effort */ }
        try { result.failureControls = await session.controls(); } catch { /* best effort */ }
        try { result.failureFooter = await footerText(); } catch { /* best effort */ }
      }
      try {
        const latest = (await journals()).at(-1);
        if (latest) result.failureJournal = JSON.stringify({ state: latest.state, error: latest.error, last_checkpoint: latest.last_checkpoint, kind: latest.transaction_kind }).slice(0, 4000);
      } catch { /* best effort */ }
      // The app's own diagnostics name the tool that failed, which the screen text only points to.
      // Linux keeps it under the app id, Windows under the product name.
      for (const folder of ["hoi4-mod-setup", "HOI4 Mod Setup"]) {
        try { result.failureDiagnostics = (await readFile(join(profile, "data", folder, "logs", "diagnostics.log"), "utf8")).slice(-6000); break; } catch { /* best effort */ }
      }
      throw error;
    }
  });
  result.success = true;
} catch (error) {
  failure = error;
  result.error ??= String(error.message).slice(0, 2000);
} finally {
  await stopApp().catch(() => {});
  await planner?.close().catch(() => {});
  Object.assign(result, sanitizeReport(result));
  await writeFile(join(output, "result.json"), JSON.stringify(result, null, 2) + "\n");
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = [`### ${platform} ${scenario}: ${result.success ? "passed" : "FAILED"}`, "", ...result.steps.map((item) => `- ${item.name}`), result.error ? `\n**Error:** ${result.error.slice(0, 600)}` : "", "", timingSummary(result)];
    await appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n").catch(() => {});
  }
  await rm(workRoot, { recursive: true, force: true }).catch(() => {});
}
if (failure) throw failure;
console.log(`full acceptance ${platform} ${scenario} passed.`);
