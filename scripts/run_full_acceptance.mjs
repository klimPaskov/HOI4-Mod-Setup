import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { delimiter, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { assertAgentToolsProfiles, assertOriginals, assertProjectMcpServersWork, cleanAppEnvironment, createPhaseClock, fileHash, inside, inventoryDigest,
  requireDisposableLinux, requireHostedWindows, reviewedApplyLabel, sanitizeReport, snapshot, startPlannerFixture, stopOwnedSession, timingSummary, verifiedCandidate } from "./released_e2e_support.mjs";
import { WebDriverSession, freePort } from "./linux_webdriver.mjs";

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
  offline: "No network for the app",
  locked: "A managed file held open while Remove components deletes it, then Undo",
  workflows: "Super Events, portraits, 3D and live testing selected together",
};
const scenario = process.argv[2];
assert.ok(Object.hasOwn(SCENARIOS, scenario), `Unknown scenario. Use one of: ${Object.keys(SCENARIOS).join(", ")}`);
assert.ok(!(scenario === "locked" && platform !== "windows"), "The locked-file scenario uses Windows sharing modes.");
const repository = resolve(import.meta.dirname, "..");
const candidateDirectory = process.env.HOI4_E2E_CANDIDATE_DIR;
assert.ok(candidateDirectory, "Set HOI4_E2E_CANDIDATE_DIR to the same-workflow candidate build.");
inside(repository, candidateDirectory);
const version = JSON.parse(await readFile(join(repository, "package.json"), "utf8")).version;
const revision = process.env.HOI4_E2E_CANDIDATE_REVISION ?? process.env.GITHUB_SHA;
const workRoot = await mkdtemp(join(process.env.RUNNER_TEMP ?? "/tmp", "hoi4-full-"));
const profile = join(workRoot, "profile");
const modsName = scenario === "paths" ? "Mods Ünï тест" : "mods";
const mods = join(workRoot, modsName);
const output = resolve(repository, "test-results", `full-${platform}-${scenario}`);
for (const path of [output, mods, ...["home", "config", "data", "cache", "state", "temp"].map((part) => join(profile, part))]) await mkdir(path, { recursive: true });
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
function step(name, evidence = {}) { result.steps.push({ name, at: new Date().toISOString(), ...evidence }); console.log(`E2E ${platform} ${scenario}: ${name}`); }
async function record(name) {
  result.stages.push({ name, at: new Date().toISOString(), heading: await heading() });
  const file = `${String(result.stages.length).padStart(2, "0")}-${name.replace(/[^a-z0-9-]/gi, "-")}.png`;
  if (await session.screenshot(join(output, file))) result.screenshots.push(file);
}
async function next(name = "Next") { await session.click("button", name, { timeout: 180_000 }); }
async function at(title, timeout = 180_000) { await session.waitUntil(async () => (await heading()) === title, timeout, `screen "${title}" (now "${await heading()}")`); }
async function errorsShown() { return (await session.alerts()).filter((text) => /could not|unavailable|failed|error|stopped/i.test(text)); }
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
async function launch() {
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
    const candidate = await verifiedCandidate(candidateDirectory, version, revision);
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
  await session.click("button", /^Create new mod/);
  await connectLocal();
  await at("Describe the mod");
  await session.fill("Mod name", name);
  await session.fill("Mod description", "An alternative-history mod focused on diplomacy in Europe.");
  await clock.measure("planning with the loopback model", async () => { await next(); await at("Project identity"); });
  await session.fill("Project folder", project);
  await session.clickText("Launcher file location");
  await session.fill("Launcher descriptor path", launcher);
  await approveSuggestions();
  await record("identity");
}
async function importExisting(project, { expectExisting = false } = {}) {
  await session.click("button", /^Import existing mod/);
  await connectLocal();
  await at("Project identity");
  await session.fill("Project folder", project);
  await next();
  await session.waitUntil(async () => ["Scanning project", "Confirm scan findings"].includes(await heading()), 120_000, "scan");
  if (await heading() === "Scanning project") { await session.waitUntil(() => session.isEnabled("button", "Next"), 300_000, "scan done"); await next(); }
  await at("Confirm scan findings");
  await record("findings");
  if (expectExisting) return;
  await next("Review with Local model");
  await approveSuggestions();
  await next();
}
async function chooseEnvironments(primary, additional = []) {
  await at("Coding environments");
  await session.check("radio", new RegExp(`^${primary}`));
  for (const label of additional) await session.check("checkbox", new RegExp(`^${label}(\\s|$)`));
  await record("environments"); await next();
}
async function chooseImage(install = true) {
  await at("Image generation");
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
async function chooseGit(mode, { initialCommit = true } = {}) {
  await at("Choose Git setup");
  const label = { initialize: /^Initialize a Git repository/, preserve: /^Preserve the existing repository/, skip: /^Skip Git setup/ }[mode];
  await session.check("radio", label);
  if (mode !== "skip") await session.selectOption("Initial commit", initialCommit ? "after-validation" : "none");
  await record(`git-${mode}`); await next();
}
// Wait for the reviewed plan. Returns "ready" with the apply button enabled, or the refusal text shown instead.
async function waitForReview(maintenance, { conflicts = "fail" } = {}) {
  let refusal;
  await clock.measure(maintenance ? "maintenance: resolve, download, verify and review" : "resolve, download, verify and review", () => session.waitUntil(async () => {
    const title = await heading();
    if (title === "Resolve file conflicts") {
      if (conflicts === "fail") throw new Error(`Unexpected conflicts: ${(await session.text()).slice(0, 800)}`);
      return "conflict";
    }
    const label = reviewedApplyLabel(title, maintenance);
    if (label && await session.isEnabled("button", label)) return true;
    const errors = await errorsShown();
    if (errors.length) { refusal = errors.join(" "); return true; }
    const note = await footerText();
    if (/nothing was changed|could not be|unavailable/i.test(note) && !/preparing/i.test(note)) { refusal = note; return true; }
    return false;
  }, 15 * 60_000, "reviewed plan"));
  await record(maintenance ? "maintenance-review" : "dry-run");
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
async function applyAndReady(maintenance = false) {
  const previousIds = (await journals()).map((item) => item.transaction_id);
  const label = reviewedApplyLabel(await heading(), maintenance);
  assert.ok(label, `No reviewed-plan action on "${await heading()}"`);
  await next(label);
  const journal = await clock.measure(maintenance ? "maintenance: apply" : "install: apply", () => completedJournal(previousIds));
  assert.equal(journal.stages.length, 12);
  assert.ok(journal.stages.every((stage) => stage.status === "complete"));
  if (!maintenance) { await session.waitUntil(() => session.isEnabled("button", "Continue"), 60_000, "Continue enabled"); await next("Continue"); }
  await at("Project ready");
  await session.waitUntil(async () => /\bis ready\b/.test(await session.text()), 120_000, "ready heading");
  const readiness = JSON.parse(await readFile(join(await journalRoot(), journal.transaction_id, "readiness-report.json"), "utf8"));
  result.readinessChecks = readiness.checks.map((check) => ({ id: check.id, status: check.status, blocking: check.blocking, message: String(check.message ?? "").slice(0, 200) }));
  assert.equal(readiness.core_ready, true, `core readiness: ${JSON.stringify(result.readinessChecks.filter((check) => check.status !== "pass"))}`);
  await record(maintenance ? "maintenance-ready" : "installed-ready");
  return { journal, readiness };
}
async function readJson(path) { return JSON.parse(await readFile(path, "utf8")); }
async function lockOf(project) { return readJson(join(project, ".hoi4-mod-setup/install.lock.json")); }
async function git(cwd, args, options = {}) {
  const { stdout } = await exec("git", ["-c", "core.autocrlf=false", "-c", "core.quotepath=false", ...args], { cwd, timeout: 60_000, maxBuffer: 16 * 1024 * 1024, ...options });
  return stdout;
}
async function openMaintenance() {
  await session.click("button", "Manage installation");
  await at("Update and repair");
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
async function managedSample(project, lock, count = 5) {
  const unchanged = [];
  for (const file of lock.files) {
    if (file.external || file.preserved_local || !file.path.startsWith(".agents/skills/")) continue;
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
  const lock = await lockOf(project);
  assert.equal(lock.primary_coding_environment, "claude_code");
  assert.ok(lock.additional_coding_environments.includes("codex"));
  assert.equal(lock.image_generation.primary_provider, "hoi4_imagegen");
  const log = (await git(project, ["log", "--format=%H %s"])).trim().split("\n");
  assert.equal(log.length, 1, `one initial commit, got ${log.length}`);
  const status = (await git(project, ["status", "--porcelain", "--untracked-files=all"])).trim().split("\n").filter(Boolean);
  step("Git initialised with one commit, and only the lock is left uncommitted (issue 189)", { commits: log.length, branch: (await git(project, ["branch", "--show-current"])).trim(), status });
  assert.deepEqual(status, ["?? .hoi4-mod-setup/install.lock.json"], `fresh install left the tree dirty: ${status.join(", ")}`);
  assert.ok((await readJson(join(project, ".mcp.json"))).mcpServers.hoi4_imagegen, ".mcp.json registers hoi4_imagegen");
  assert.match(await readFile(join(project, ".codex/config.toml"), "utf8"), /\[mcp_servers\.hoi4_imagegen\]/);
  assertLauncherPoints(await readFile(launcher, "utf8"), project);
  await assertMcpWorks(project);

  // An unchanged project: Check for updates on Latest has no conflict and keeps the imagegen registration.
  await openMaintenance();
  await reanalyse();
  await session.click("button", /^Check for updates/);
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
  await session.textVisible("A mod already uses this project ID", 60_000);
  assert.equal(await session.isEnabled("button", "Next"), false, "Next stays disabled for a taken project ID");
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
  if (await heading() === "Resolve file conflicts") { await record("removal-conflicts"); }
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
  const project = join(mods, "Paths Mod ü");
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
  step("install into a folder with spaces and non-ASCII characters completed, and the launcher path decodes to it", { project: `${modsName}/Paths Mod ü`, files: lock.files.length, additional: lock.additional_coding_environments });
  if (existsSync(join(project, ".mcp.json"))) await assertMcpWorks(project);
  const cursor = (await readJson(join(project, ".cursor/mcp.json"))).mcpServers?.hoi4_agent_tools;
  assert.ok(cursor?.command, "Cursor registers hoi4_agent_tools");
  const status = (await git(project, ["status", "--porcelain", "--untracked-files=all"])).trim().split("\n").filter(Boolean);
  step("Git status after the non-ASCII install", { status });
  assert.deepEqual(status, ["?? .hoi4-mod-setup/install.lock.json"]);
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
    const match = text.match(/Node\.js for HOI4 Agent Tools\s*\n?\s*(Found|Installed by setup|Missing)/);
    return match ? { status: match[1], text: text.slice(text.indexOf("Node.js for HOI4 Agent Tools"), text.indexOf("Node.js for HOI4 Agent Tools") + 700) } : false;
  }, 120_000, "Node.js requirement row");
}
async function refusedInstall(project) {
  await next("Start installation");
  const message = await session.waitUntil(async () => {
    const shown = [...await errorsShown(), await footerText()].join(" ");
    return /Nothing was changed/i.test(shown) && shown;
  }, 180_000, "refusal message");
  assert.ok(!existsSync(project), "the refused install created the project folder");
  return message;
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
    appOverrides = { PATH: `${node20.directory}${delimiter}${pathWithout(["node.exe"])}`, ProgramFiles: fakeProgramFiles };
    await launch();
    assert.equal(await reachReview(project, launcher, "Node Acceptance Mod"), undefined);
    const row = await nodeRow();
    step("review screen with only Node.js 20 installed", row);
    assert.equal(row.status, "Missing");
    assert.match(row.text, new RegExp(node20.version.replace(/\./g, "\\.")));
    const message = await refusedInstall(project);
    await record("node-unsupported-refused");
    step("Install with only Node.js 20 refused before any change", { message: message.slice(0, 600) });
    // (b) No Node.js at all: setup installs Node.js 24 for the user.
    appOverrides = { PATH: pathWithout(["node.exe"]), ProgramFiles: fakeProgramFiles };
    await launch();
    assert.equal(await reachReview(project, launcher, "Node Acceptance Mod"), undefined);
    const absent = await nodeRow();
    step("review screen with no Node.js", absent);
    assert.equal(absent.status, "Installed by setup");
    await applyAndReady();
    const installed = join(profile, "data", "Programs", "nodejs", "node.exe");
    assert.ok(existsSync(installed), "Node.js 24 was installed for the user");
    const { stdout } = await exec(installed, ["--version"], { timeout: 30_000 });
    assert.match(stdout.trim(), /^v24\./);
    step("setup installed Node.js for the user and the install completed", { node: stdout.trim() });
    await assertMcpWorks(project, { ...process.env, PATH: `${dirname(installed)}${delimiter}${pathWithout(["node.exe"])}` });
  } else {
    // (a) No /usr/bin/node. The workflow configured NodeSource 24 but did not install it.
    assert.ok(!existsSync("/usr/bin/node"), "the runner must start without /usr/bin/node");
    await launch();
    assert.equal(await reachReview(project, launcher, "Node Acceptance Mod"), undefined);
    const row = await nodeRow();
    step("review screen with no /usr/bin/node", row);
    assert.equal(row.status, "Missing");
    assert.match(row.text, /\/usr\/bin\/node/);
    const message = await refusedInstall(project);
    await record("node-missing-refused");
    step("Install with no Node.js refused before any change", { message: message.slice(0, 600) });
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
  if (platform === "windows") appOverrides = { PATH: pathWithout(["git.exe"]) };
  else {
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
    const refusal = await waitForReview(false);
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
    assert.match(String(outcome), /git-scm\.com|install Git|Skip Git setup/i, "the message names the next step");
    if (!/^completed/.test(String(outcome))) assert.ok(!existsSync(join(project, ".hoi4-mod-setup/install.lock.json")));
  } finally {
    if (hidden) await exec("/usr/bin/sudo", ["-n", "/usr/bin/mv", hidden, "/usr/bin/git"]);
  }
}

async function scenarioOffline() {
  const project = join(mods, "offline_acceptance_mod");
  const launcher = join(mods, "offline_acceptance_mod.mod");
  planner = await startPlannerFixture({ projectName: "Offline Acceptance Mod" });
  // Every outbound connection goes to a closed loopback port; the loopback model fixture stays reachable.
  const dead = "http://127.0.0.1:9";
  appOverrides = { HTTPS_PROXY: dead, HTTP_PROXY: dead, ALL_PROXY: dead, https_proxy: dead, http_proxy: dead, all_proxy: dead, NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost" };
  await launch();
  await createNew({ name: "Offline Acceptance Mod", project, launcher });
  await next();
  await at("Coding environments");
  await record("offline-environments");
  // The components list comes from the source manifest, which is unreachable.
  const shown = await session.waitUntil(async () => {
    const text = await session.text();
    return /could not be loaded|could not be downloaded|connection|Retry/i.test(text) && text;
  }, 180_000, "offline message").catch(() => null);
  let message = shown?.slice(0, 1200);
  if (!message) {
    // The environments screen may come from the bundled list; continue until the first download.
    await next();
    for (let guard = 0; guard < 8 && !message; guard += 1) {
      const text = await session.text();
      if (/could not be loaded|could not be downloaded|check your connection/i.test(text)) { message = text.slice(0, 1200); break; }
      if (await session.has("button", "Next") && await session.isEnabled("button", "Next")) await next(); else await pause(5000);
    }
  }
  await record("offline-message");
  step("the app with no network", { message: message ?? "none", heading: await heading() });
  assert.match(message ?? "", /connection|could not be (loaded|downloaded)/i, "the user is told the source could not be reached");
  assert.ok(await session.has("button", /Retry|Try again/) || /try again/i.test(message ?? ""), "the user can retry");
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
  if (platform === "windows") switches.push("3D models workflow");
  await at("Optional workflows");
  result.workflowControls = await session.controls();
  const live = platform === "windows" ? /^HOI4 Live Tools/ : /^Clausewitz MCP/;
  const liveSwitch = (await session.controls()).find((name) => /^switch: (Live testing|HOI4 Live Tools|Clausewitz)/.test(name));
  if (liveSwitch) switches.push(liveSwitch.replace(/^switch: /, "").split(" ").slice(0, 2).join(" "));
  await chooseWorkflows(switches, live);
  await chooseGit("skip");
  assert.equal(await waitForReview(false), undefined);
  const { readiness } = await applyAndReady();
  const lock = await lockOf(project);
  const optional = readiness.checks.filter((check) => !/^core|^project|^launcher/.test(check.id)).map((check) => ({ id: check.id, status: check.status, blocking: check.blocking, message: String(check.message ?? "").slice(0, 300) }));
  step("core readiness passes with every optional workflow selected, and each optional state is reported", { components: lock.components.map((component) => `${component.id}:${component.state}`), optional });
  assert.ok(lock.components.some((component) => component.id === "workflow.super_events"), "Super Events installed");
  assert.ok(existsSync(join(project, ".claude/skills")), "skills installed");
  assert.equal(lock.portrait_pipeline?.provider ?? lock.portrait?.provider ?? "cloud", "cloud");
  await assertMcpWorks(project);
}

// ---------------------------------------------------------------- run
try {
  await withInstalledApp(async () => {
    try {
      await { "git-new": scenarioGitNew, "git-existing": scenarioGitExisting, paths: scenarioPaths, node: scenarioNode, "no-git": scenarioNoGit,
        offline: scenarioOffline, locked: scenarioLocked, workflows: scenarioWorkflows }[scenario]();
      assert.ok(!result.pageErrors?.length, `The renderer reported an uncaught error: ${result.pageErrors?.[0]}`);
      assert.equal(await fileHash(executable), result.executableSha256, "The app changed during the test.");
    } catch (error) {
      result.error = String(error.message).slice(0, 2000);
      if (session) {
        try { await record("failure"); } catch { /* keep the primary failure */ }
        try { result.failureText = (await session.text()).slice(0, 2000); } catch { /* best effort */ }
        try { result.failureControls = await session.controls(); } catch { /* best effort */ }
        try { result.failureFooter = await footerText(); } catch { /* best effort */ }
      }
      try {
        const latest = (await journals()).at(-1);
        if (latest) result.failureJournal = JSON.stringify({ state: latest.state, error: latest.error, last_checkpoint: latest.last_checkpoint, kind: latest.transaction_kind }).slice(0, 4000);
      } catch { /* best effort */ }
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
