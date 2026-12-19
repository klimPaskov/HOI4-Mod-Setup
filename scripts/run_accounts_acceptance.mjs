import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { cleanAppEnvironment, fileHash, inside, requireDisposableLinux, requireHostedWindows, sanitizeReport, stopOwnedSession, verifiedCandidate } from "./released_e2e_support.mjs";
import { WebDriverSession, freePort } from "./linux_webdriver.mjs";
import { PlaywrightSession } from "./acceptance_windows_session.mjs";
import { linkFromMail, newPassword, serverEnvironment, uniqueEmail } from "./accounts_acceptance_support.mjs";

// The account system (D-403) end to end on a disposable GitHub runner, in the web edition and the desktop edition:
// register, sign in on a second profile, a project that syncs across, a stale write that is refused, a password reset
// through the mail sink, the data export, and account deletion. It drives the unmodified production interface through
// the accessible names of the account screens (src/ui/accounts/copy.ts), against the real setup-accounts server, a real
// PostgreSQL and a real Mailpit. Signed-out use is checked first, and again by the full-acceptance run in the workflow.
//
//   node scripts/run_accounts_acceptance.mjs web|desktop
//
// Inputs (environment):
//   ACCOUNTS_SERVER_BIN   the setup-accounts binary          DATABASE_URL   a PostgreSQL URL the server may migrate
//   MAILPIT_BIN           the Mailpit binary                  ACCOUNTS_PORT  server port, default 8787
//   WEB_PORT              web edition preview port, default 4173 (web only; dist-web/ must be built with the same
//                         VITE_HOI4_ACCOUNTS_URL as http://127.0.0.1:ACCOUNTS_PORT)
//   HOI4_E2E_CANDIDATE_DIR  the desktop candidate build (desktop only)
//   ACCOUNTS_SINGLE_DEVICE=1  desktop only: one profile (Windows), scenarios 2 to 4 are recorded as not run
//   Test knobs for trying the harness against stand-ins (never set in the workflow): ACCOUNTS_SERVER_ARGS and MAILPIT_ARGS
//   (JSON arrays that replace the arguments), ACCOUNTS_WEB_URL (use a web edition that is already served).
const edition = process.argv[2];
assert.ok(["web", "desktop"].includes(edition), "Usage: node scripts/run_accounts_acceptance.mjs web|desktop");
const platform = process.platform === "win32" ? "windows" : "linux";
if (edition === "desktop") { if (platform === "windows") requireHostedWindows(); else requireDisposableLinux(); }
else assert.ok(process.env.GITHUB_ACTIONS === "true" || process.env.HOI4_ACCOUNTS_ALLOW_LOCAL === "1", "The web run needs the real server binaries: run it in the Accounts acceptance workflow.");
for (const name of Object.keys(process.env)) {
  if (/TOKEN|SECRET|PASSWORD|CREDENTIAL|AUTHORIZATION|API.?KEY|^ACTIONS_|^ANTHROPIC_|^OPENAI_|^MESHY_|^CODEX_HOME$/i.test(name)) delete process.env[name];
}
const exec = promisify(execFile);
const repository = resolve(import.meta.dirname, "..");
const need = (name) => { const value = process.env[name]; assert.ok(value, `Set ${name}.`); return value; };
const serverBin = need("ACCOUNTS_SERVER_BIN");
const mailpitBin = need("MAILPIT_BIN");
const databaseUrl = need("DATABASE_URL");
const serverPort = Number(process.env.ACCOUNTS_PORT ?? 8787);
const webPort = Number(process.env.WEB_PORT ?? 4173);
const serverUrl = `http://127.0.0.1:${serverPort}`;
const mailPort = { smtp: 1025, http: 8025 };
const mailUrl = `http://127.0.0.1:${mailPort.http}`;
const webOrigin = `http://127.0.0.1:${webPort}`;
const webUrl = process.env.ACCOUNTS_WEB_URL ?? `${webOrigin}/HOI4-Mod-Setup/app/`;
// The web edition opens the links in its mails. ACCOUNTS_MAIL_LINKS=0 (a test knob) pastes the code instead.
const mailLinks = edition === "web" && process.env.ACCOUNTS_MAIL_LINKS !== "0";
const singleDevice = edition === "desktop" && process.env.ACCOUNTS_SINGLE_DEVICE === "1";
const output = resolve(repository, "test-results", `accounts-${edition}-${platform}`);
await mkdir(output, { recursive: true });
const workRoot = await mkdtemp(join(process.env.RUNNER_TEMP ?? "/tmp", "hoi4-mod-setup-installer-e2e-"));

const email = uniqueEmail(edition, platform);
const password = newPassword();
const newerPassword = newPassword();
const result = { scenario: "accounts", edition, platform, serverUrl, device: singleDevice ? "one profile" : "two profiles", steps: [], notRun: [], screenshots: [], success: false };
const secrets = [password, newerPassword, email];
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const step = (name, evidence = {}) => { result.steps.push({ name, at: new Date().toISOString(), ...evidence }); console.log(`ACCOUNTS ${edition} ${platform}: ${name}`); };
const notRun = (name, reason) => { result.notRun.push({ name, reason }); console.log(`ACCOUNTS ${edition} ${platform}: NOT RUN ${name}: ${reason}`); };
let shots = 0;
async function shot(device, name) {
  shots += 1;
  const file = `${String(shots).padStart(2, "0")}-${device.name}-${name.replace(/[^a-z0-9-]/gi, "-")}.png`;
  if (await device.session.screenshot(join(output, file))) result.screenshots.push(file);
}

// ---------------------------------------------------------------- services: PostgreSQL is started by the workflow
const owned = [];
async function waitFor(check, ms, label) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) { try { const value = await check(); if (value) return value; } catch (error) { last = error; } await pause(300); }
  throw new Error(`Timed out: ${label}${last ? ` (${String(last.message).slice(0, 200)})` : ""}`);
}
async function startService(name, bin, args, env, readyUrl, cwd = workRoot) {
  const log = [];
  const child = spawn(bin, args, { env, cwd, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  const keep = (chunk) => { log.push(String(chunk)); while (log.join("").length > 8000) log.shift(); };
  child.stdout.on("data", keep); child.stderr.on("data", keep);
  owned.push({ name, child, log });
  await waitFor(async () => {
    if (child.exitCode !== null) throw new Error(`${name} exited early: ${log.join("").slice(-600)}`);
    return (await fetch(readyUrl, { signal: AbortSignal.timeout(1500) })).ok;
  }, 60_000, `${name} readiness at ${readyUrl}`);
  step(`${name} is ready`, { readyUrl });
}
async function stopServices() {
  for (const { child, name, log } of owned.reverse()) {
    if (child.exitCode === null) { child.kill(); await pause(300); }
    await writeFile(join(output, `${name}.log`), log.join("")).catch(() => {});
  }
}
const baseEnvironment = Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(PATH|SYSTEMROOT|SYSTEMDRIVE|WINDIR|TEMP|TMP|TMPDIR|PATHEXT|COMSPEC)$/i.test(name)));
const allowedOrigins = [webOrigin, "http://tauri.localhost", "tauri://localhost"];

// ---------------------------------------------------------------- mail sink and server calls
// The newest mail to the address that carries the link (reset_token or verify_token), once it has arrived.
async function mailLink(address, param) {
  return waitFor(async () => {
    const list = await (await fetch(`${mailUrl}/api/v1/messages?limit=100`)).json();
    const mine = (list?.messages ?? []).filter((message) => (message.To ?? []).some((to) => String(to.Address ?? "").toLowerCase() === address.toLowerCase()))
      .sort((a, b) => String(b.Created ?? "").localeCompare(String(a.Created ?? "")));
    for (const message of mine) {
      const body = await (await fetch(`${mailUrl}/api/v1/message/${message.ID}`)).json();
      const found = linkFromMail(body.Text, param);
      if (found) return { ...found, subject: message.Subject };
    }
    return undefined;
  }, 30_000, `a mail to the account with a ${param} link in Mailpit`);
}
async function serverStatus(path, headers = {}) {
  return (await fetch(`${serverUrl}${path}`, { headers, signal: AbortSignal.timeout(5000) })).status;
}

// ---------------------------------------------------------------- devices
// A device is one app profile: its session (the element API shared with full acceptance), a restart and a close.
const devices = [];
let launchDevice;      // (name) => Promise<Device>

async function launchWeb(name) {
  const { chromium } = await import("@playwright/test");
  browser ??= await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const accountRequests = [];
  page.on("request", (request) => { if (request.url().startsWith(serverUrl)) accountRequests.push(request.url()); });
  page.on("pageerror", (error) => { (result.pageErrors ??= []).length < 20 && result.pageErrors.push(`${name}: ${error.message.slice(0, 300)}`); });
  await page.goto(webUrl);
  const device = { name, session: new PlaywrightSession(page), accountRequests, page,
    async restart() { await page.reload(); },
    async close() { await context.close(); } };
  devices.push(device);
  return device;
}
let browser;

const executableHolder = { path: undefined };
function linuxProfileEnvironment(profile, extra = {}) {
  const keep = ["PATH", "DISPLAY", "XAUTHORITY", "LANG", "LC_ALL", "WEBKIT_DISABLE_DMABUF_RENDERER", "WEBKIT_DISABLE_COMPOSITING_MODE", "GDK_BACKEND", "LIBGL_ALWAYS_SOFTWARE", "NO_AT_BRIDGE"];
  const env = Object.fromEntries(keep.filter((name) => process.env[name] !== undefined).map((name) => [name, process.env[name]]));
  env.PATH = `/usr/bin:${env.PATH ?? ""}`;
  return { ...env, HOME: join(profile, "home"), XDG_CONFIG_HOME: join(profile, "config"), XDG_DATA_HOME: join(profile, "data"), XDG_CACHE_HOME: join(profile, "cache"),
    XDG_STATE_HOME: join(profile, "state"), XDG_RUNTIME_DIR: join(profile, "run"), TMPDIR: join(profile, "temp"), HOI4_MOD_SETUP_E2E: "1", TAURI_WEBVIEW_AUTOMATION: "true", ...extra };
}
// Each Linux profile has its own session bus and its own Secret Service, so two profiles never share a sign-in
// (the app keeps its account session in the OS key store).
async function startProfileKeyring(profile) {
  const env = linuxProfileEnvironment(profile);
  const bus = spawn("dbus-daemon", ["--session", "--nofork", "--print-address=1"], { env, stdio: ["ignore", "pipe", "ignore"] });
  owned.push({ name: `dbus-${profile.split(/[\\/]/).pop()}`, child: bus, log: [] });
  const address = await new Promise((done, reject) => {
    let text = "";
    bus.stdout.on("data", (chunk) => { text += String(chunk); const line = text.split("\n")[0]; if (text.includes("\n")) done(line.trim()); });
    bus.once("exit", () => reject(new Error("dbus-daemon exited")));
    setTimeout(() => reject(new Error("dbus-daemon gave no address")), 15_000);
  });
  const withBus = { ...env, DBUS_SESSION_BUS_ADDRESS: address };
  const control = join(profile, "run", "keyring");
  await mkdir(control, { recursive: true, mode: 0o700 });
  const keyring = spawn("/usr/bin/gnome-keyring-daemon", ["--foreground", "--unlock", "--components=secrets", "--control-directory", control], { env: withBus, stdio: ["pipe", "ignore", "pipe"] });
  owned.push({ name: `keyring-${profile.split(/[\\/]/).pop()}`, child: keyring, log: [] });
  keyring.stdin.end("synthetic-keyring-unlock-password");
  await waitFor(async () => {
    const { stdout } = await exec("dbus-send", ["--session", "--dest=org.freedesktop.DBus", "--print-reply", "/org/freedesktop/DBus", "org.freedesktop.DBus.NameHasOwner", "string:org.freedesktop.secrets"], { env: withBus });
    return /boolean true/.test(stdout);
  }, 20_000, "the profile's Secret Service");
  return address;
}
async function launchLinuxDevice(name) {
  const profile = join(workRoot, `profile-${name}`);
  for (const part of ["home", "config", "data", "cache", "state", "temp", "run"]) await mkdir(join(profile, part), { recursive: true, mode: part === "run" ? 0o700 : undefined });
  const address = await startProfileKeyring(profile);
  const env = linuxProfileEnvironment(profile, { DBUS_SESSION_BUS_ADDRESS: address });
  const device = { name, profile };
  const start = async () => {
    device.session = await WebDriverSession.start({ binary: executableHolder.path, env, cwd: workRoot });
    await device.session.waitUntil(async () => (await device.session.heading()) === "Start a mod project", 90_000, "first screen");
  };
  await start();
  device.restart = async () => { await device.session.close(); await pause(1500); await start(); };
  device.close = async () => { await device.session.close().catch(() => {}); };
  devices.push(device);
  return device;
}
async function launchWindowsDevice(name) {
  const { chromium } = await import("@playwright/test");
  const { configureHostedWebView } = await import("./released_e2e_windows.mjs");
  const profile = join(workRoot, `profile-${name}`);
  for (const part of ["home", "config", "data", "cache", "state", "temp"]) await mkdir(join(profile, part), { recursive: true });
  const device = { name, profile };
  let app; let cdp; let clearPolicy;
  const start = async () => {
    const port = await freePort();
    const env = cleanAppEnvironment(profile, port, join(profile, `webview-${Date.now()}`));
    clearPolicy = await configureHostedWebView(env);
    app = spawn(executableHolder.path, [], { cwd: workRoot, env, stdio: "ignore", windowsHide: true });
    await new Promise((done, reject) => { app.once("spawn", done); app.once("error", reject); });
    await waitFor(async () => { if (app.exitCode !== null) throw new Error("The app exited before WebView2 was ready."); return (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) })).ok; }, 90_000, "WebView2 CDP readiness");
    cdp = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const page = await waitFor(async () => cdp.contexts().flatMap((context) => context.pages()).find((candidate) => /^https?:\/\/tauri\.localhost\/?/.test(candidate.url())), 30_000, "production Tauri page");
    page.on("pageerror", (error) => { (result.pageErrors ??= []).length < 20 && result.pageErrors.push(`${name}: ${error.message.slice(0, 300)}`); });
    device.session = new PlaywrightSession(page);
    await device.session.waitUntil(async () => (await device.session.heading()) === "Start a mod project", 90_000, "first screen");
  };
  const stop = async () => {
    const { resolveNativeSystemExecutable } = await import("./windows_installer_registry.mjs");
    await stopOwnedSession(async () => {
      if (app && app.exitCode === null && app.signalCode === null) {
        await exec(resolveNativeSystemExecutable("taskkill.exe"), ["/PID", String(app.pid), "/T", "/F"], { windowsHide: true, timeout: 20_000 }).catch(() => {});
        await waitFor(() => app.exitCode !== null || app.signalCode !== null, 20_000, "owned app exit");
      }
    }, async () => { await cdp?.close(); }, async () => { await clearPolicy?.(); });
  };
  await start();
  device.restart = async () => { await stop(); await pause(1500); await start(); };
  device.close = stop;
  devices.push(device);
  return device;
}

async function withInstalledDesktop(body) {
  const version = JSON.parse(await readFile(join(repository, "package.json"), "utf8")).version;
  const revision = process.env.HOI4_E2E_CANDIDATE_REVISION ?? process.env.GITHUB_SHA;
  const candidateDirectory = need("HOI4_E2E_CANDIDATE_DIR");
  inside(repository, candidateDirectory);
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
      executableHolder.path = join(installRoot, "hoi4-mod-setup.exe");
      assert.ok(existsSync(executableHolder.path));
      await body();
    } catch (error) { bodyFailure = error; }
    try {
      await closeDevices();
      const uninstaller = existsSync(installRoot) ? (await readdir(installRoot)).find((name) => /^uninstall.*\.exe$/i.test(name)) : undefined;
      if (uninstaller) {
        await exec(join(installRoot, uninstaller), ["/S"], { windowsHide: true, timeout: 120_000 });
        for (let i = 0; i < 120 && existsSync(executableHolder.path); i += 1) await pause(500);
        for (let i = 0; i < 120 && await windowsRegistry.keyExists(uninstallKey); i += 1) await pause(500);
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
      executableHolder.path = binary;
      try { await body(); } finally { await closeDevices(); }
    }, { useApt: true });
    result.uninstalled = true;
  }
}
async function closeDevices() {
  for (const device of devices.splice(0)) await device.close?.().catch(() => {});
  if (browser) { await browser.close().catch(() => {}); browser = undefined; }
}

// ---------------------------------------------------------------- the account screens, by accessible name
// Selectors this run depends on (the real mount: AccountEntry and AccountArea in src/ui/accounts/AccountArea.tsx, copy.ts):
//   the entry     the rail button named "Account" signed out, and named with the account's email address signed in (.account-entry)
//   the dialog    role dialog, name "Account"
//   headings      "Sign in", "Create an account", "Reset your password", "Choose a new password", "Your account", "Changed on two devices"
//   fields        "Email address", "Password", "New password", "Code from the mail", "To confirm, type your email address",
//                 "Your password (leave empty if you signed in with GitHub)"
//   buttons       "Create an account", "Create account", "Continue", "Sign in", "Forgot your password?", "Email me a reset link",
//                 "I already have a reset code from the email", "Set new password", "Go to sign in", "Sign out", "Sync now", "Review",
//                 "Use the settings from your other device", "Keep this device's settings", "Back to your account",
//                 "Download my data", "Delete my account for good"
//   status text   "1 item was changed on two devices.", "Your data was downloaded.", "Email confirmed", "An account is optional."
//   test hook     window.__hoi4Accounts = { controller, sync }, set by createAccountServices only in a build with VITE_HOI4_ACCOUNTS_ACCEPTANCE=1.
//                 It stands in for the wizard's project (sync.setProject) and reads the sync state. Nothing else uses it.
const ENTRY = /^(Account|[^\s@]+@[^\s@]+)$/;
const DIALOG = '[role="dialog"]';
const ACCOUNT_HEADINGS = /^(Sign in|Create an account|Reset your password|Choose a new password|Your account|Changed on two devices)$/;
const heading = (s, name) => s.has("heading", name);
async function waitHeading(s, name, timeout = 30_000) { await s.waitUntil(() => heading(s, name), timeout, `heading "${name}" (page shows: ${(await s.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 200)})`); }
async function openAccount(s, wanted) {
  if (!await s.has(DIALOG, "Account")) await s.click("button", ENTRY);
  await s.waitUntil(() => s.has(DIALOG, "Account"), 30_000, "the Account dialog");
  await s.waitUntil(async () => {
    // The conflicts screen keeps a Back link once nothing is left to choose.
    if (wanted === "Your account" && await s.has("button", "Back to your account") && !(await s.has("button", "Keep this device's settings"))) { await s.click("button", "Back to your account"); return false; }
    return s.has("heading", wanted ?? ACCOUNT_HEADINGS);
  }, 30_000, `the account dialog${wanted ? ` at "${wanted}"` : ""} (shows: ${(await s.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 160)})`);
}
async function alertText(s) { return (await s.alerts()).join(" | "); }
async function fillForm(s, fields) { for (const [label, value] of Object.entries(fields)) await s.fill(label, value); }
async function register(s, address, secret) {
  await openAccount(s);
  if (await heading(s, "Sign in")) await s.click("button", "Create an account");
  await waitHeading(s, "Create an account");
  await fillForm(s, { "Email address": address, Password: secret });
  await s.click("button", "Create account");
  await s.waitUntil(async () => (await heading(s, "Your account")) || (await s.has("button", "Continue", DIALOG)) || (await alertText(s)), 30_000, "the account to be created");
  if (await s.has("button", "Continue", DIALOG)) await s.click("button", "Continue", { scope: DIALOG });
  await waitHeading(s, "Your account");
}
async function signIn(s, address, secret) {
  await openAccount(s, "Sign in");
  await fillForm(s, { "Email address": address, Password: secret });
  await s.click("button", "Sign in");
  await s.waitUntil(async () => (await heading(s, "Your account")) || (await alertText(s)), 30_000, "the sign-in to finish");
}
async function signOut(s) { await openAccount(s, "Your account"); await s.click("button", "Sign out"); await waitHeading(s, "Sign in"); }
async function signedInAs(s, address) { return (await s.has("heading", "Your account")) && (await s.text()).includes(address); }
const hook = (s, script, ...args) => s.run(`const h = window.__hoi4Accounts; if (!h) throw new Error("this build has no window.__hoi4Accounts test hook (VITE_HOI4_ACCOUNTS_ACCEPTANCE=1)"); ${script}`, ...args);
const projectNames = (s) => hook(s, "return h.sync.projects().map((project) => project.name);");
const syncKind = (s) => hook(s, "return h.sync.status().kind;");
async function waitSynced(s, label) { await s.waitUntil(async () => (await syncKind(s)) === "synced" && (await hook(s, "return h.sync.queued();")) === 0, 30_000, `${label}: sync to settle (now ${await syncKind(s).catch(() => "?")})`); }
async function syncNow(s) { await openAccount(s, "Your account"); await s.click("button", "Sync now"); await waitSynced(s, "Sync now"); }
// A second device that signs in with settings of its own meets the first device's settings as a conflict, even when both
// hold the same values. The run records that as an observation (result.json) and takes the other device's settings, so the
// project scenarios that follow start from a clean state.
async function settleFirstSignInConflict(s, label) {
  await s.waitUntil(async () => ["synced", "conflict"].includes(await syncKind(s)), 30_000, `${label}: the first sync after signing in`);
  if ((await syncKind(s)) !== "conflict") return;
  const prefs = await hook(s, "return { local: h.sync.preferencesConflict()?.local ?? null, remote: h.sync.preferencesConflict()?.remote?.preferences ?? null, projects: h.sync.conflicts().length };");
  (result.observations ??= []).push({ label, note: "the first sync after sign-in on a second device reported a conflict", ...prefs, sameValues: JSON.stringify(prefs.local) === JSON.stringify(prefs.remote) });
  console.log(`ACCOUNTS ${edition} ${platform}: OBSERVATION ${label} meets a settings conflict on its first sync (same values: ${JSON.stringify(prefs.local) === JSON.stringify(prefs.remote)})`);
  await openAccount(s, "Your account");
  await s.click("button", "Review");
  await waitHeading(s, "Changed on two devices");
  await s.click("button", "Use the settings from your other device");
  await s.waitUntil(async () => (await syncKind(s)) !== "conflict", 30_000, `${label}: the settings conflict to resolve`);
  await openAccount(s, "Your account");
}
const PROJECT_ID = "5d1c8f0e-6a52-4c38-9d5f-3f0a1d6c9a11";
const draft = (name) => ({ id: PROJECT_ID, name, mod_folder: "mods/acceptance", git_remote: null, config: { source: "accounts-acceptance" }, preferences: {} });
const setProject = (s, name) => hook(s, "h.sync.setProject(arguments[0]); return true;", draft(name));

// ---------------------------------------------------------------- the scenarios
async function scenarios() {
  const a = await launchDevice("a");
  await shot(a, "welcome");

  // 0. Signed-out use is unchanged: the welcome screen needs no account and nothing talks to the account server.
  const welcome = edition === "web" ? await a.session.has("heading", "Start a mod project") : (await a.session.heading()) === "Start a mod project";
  assert.ok(welcome, "the welcome screen is not shown signed out");
  assert.ok(await a.session.has("button", /^Create new mod/), "Create new mod is missing signed out");
  assert.ok(await a.session.isEnabled("button", /^Create new mod/), "Create new mod is disabled signed out");
  if (edition === "web") assert.deepEqual(a.accountRequests, [], "the web edition called the account server while signed out");
  assert.ok(await a.session.has("button", /^Account$/), "the rail entry is not named Account signed out");
  await openAccount(a.session, "Sign in");
  assert.ok((await a.session.text()).includes("An account is optional."), "the dialog does not say the account is optional");
  if (edition === "web") assert.deepEqual(a.accountRequests, [], "opening the account panel called the account server before any sign-in");
  step("0 signed-out use is unchanged", { welcome: true, accountRequestsWhileSignedOut: a.accountRequests?.length ?? "not counted on desktop" });
  await shot(a, "signed-out");

  // 1. Register a new address.
  await register(a.session, email, password);
  assert.ok(await signedInAs(a.session, email), "the account page does not show the new address");
  assert.ok((await syncKind(a.session)) !== "signed-out", "sync still reports signed out after registering");
  await shot(a, "registered");
  step("1 registered a new address", { signedInPage: true });
  if (mailLinks) {
    // The verification mail holds a link the web edition opens.
    const verify = await mailLink(email, "verify_token");
    await a.page.goto(verify.url);
    await a.session.textVisible("Email confirmed", 30_000);
    step("1a the verification link in the mail confirms the address", { mailSubject: verify.subject });
  } else {
    notRun("1a the verification link", "only the web edition opens a mail link");
  }
  await a.restart();
  await openAccount(a.session);
  assert.ok(await signedInAs(a.session, email), "the sign-in did not survive a restart");
  step("1b the sign-in survives a restart");

  // 3 (first half). A project made here reaches the server.
  await setProject(a.session, "Acceptance mod");
  await waitSynced(a.session, "A pushes the project");
  step("3a a project made on device A is pushed", { projects: await projectNames(a.session) });

  if (singleDevice) {
    for (const name of ["2 sign in on a second profile", "3b the project reaches the second profile", "4 a stale write is refused"]) {
      notRun(name, "Windows keeps desktop sign-ins in the per-user Credential Manager, so a second app profile on one runner would share the first profile's sign-in");
    }
  } else {
    // 2. Sign in on a second profile.
    const b = await launchDevice("b");
    await openAccount(b.session, "Sign in");
    await signIn(b.session, email, "wrong-" + password);
    assert.ok(!await heading(b.session, "Your account"), "a wrong password signed in");
    assert.ok(await alertText(b.session), "a wrong password showed no error");
    await signIn(b.session, email, password);
    assert.ok(await signedInAs(b.session, email), "the second profile did not sign in");
    await settleFirstSignInConflict(b.session, "device B");
    await shot(b, "signed-in");
    step("2 signed in on a second profile", { wrongPasswordRefused: true });

    // 3 (second half). The project syncs across.
    await syncNow(b.session);
    await b.session.waitUntil(async () => (await projectNames(b.session)).includes("Acceptance mod"), 30_000, "the project to reach device B");
    step("3b the project reaches the second profile", { projects: await projectNames(b.session) });

    // 4. A stale write is refused and shown. A edits and syncs, then B edits from the old version.
    await setProject(a.session, "Edited on A");
    await waitSynced(a.session, "A pushes its edit");
    await setProject(b.session, "Edited on B");
    await b.session.waitUntil(async () => (await syncKind(b.session)) === "conflict", 30_000, `B to report the conflict (now ${await syncKind(b.session)})`);
    await openAccount(b.session, "Your account");
    await b.session.textVisible("1 item was changed on two devices.");
    await b.session.click("button", "Review");
    await waitHeading(b.session, "Changed on two devices");
    assert.ok(await b.session.has("button", "Keep this device's settings"), "the conflict offers no Keep this device's settings");
    assert.deepEqual(await projectNames(b.session), ["Edited on B"], "B's own version was not kept next to the conflict");
    await shot(b, "conflict");
    await b.session.click("button", "Use the settings from your other device");
    await b.session.waitUntil(async () => (await syncKind(b.session)) !== "conflict" && (await projectNames(b.session)).includes("Edited on A"), 30_000, "the conflict to resolve to A's version");
    await b.session.waitUntil(async () => !(await heading(b.session, "Changed on two devices")), 15_000, "the conflict list to go after resolving");
    await openAccount(b.session, "Your account");
    assert.ok(!(await b.session.text()).includes("changed on two devices"), "the status line still reports a conflict after resolving");
    await syncNow(a.session);
    assert.deepEqual(await projectNames(a.session), ["Edited on A"], "A's version was overwritten by the refused write");
    step("4 a stale write is refused and shown", { conflictShown: true, nothingOverwritten: true, resolvedTo: "Edited on A" });
    await b.close(); devices.splice(devices.indexOf(b), 1);
  }

  // 5. Reset the password through the mail sink.
  await signOut(a.session);
  await openAccount(a.session, "Sign in");
  await a.session.click("button", "Forgot your password?");
  await waitHeading(a.session, "Reset your password");
  await a.session.fill("Email address", email);
  await a.session.click("button", "Email me a reset link");
  await a.session.textVisible("a mail with a reset link and a code is on its way");
  const mail = await mailLink(email, "reset_token");
  if (mailLinks) {
    // The web edition opens the link in the mail: it reads ?reset_token= and shows Choose a new password with the code filled in.
    await a.page.goto(mail.url);
    await waitHeading(a.session, "Choose a new password");
    const filled = await a.session.run("return window.__e2e.byLabel('Code from the mail')[0]?.value ?? null;");
    assert.equal(filled, mail.token, "the mail link did not fill in the code");
  } else {
    await a.session.click("button", "I already have a reset code from the email");
    await waitHeading(a.session, "Choose a new password");
    await a.session.fill("Code from the mail", mail.token);
  }
  await fillForm(a.session, { "New password": newerPassword });
  await a.session.click("button", "Set new password");
  await a.session.textVisible("Your password is changed. You can sign in with it now.");
  await a.session.click("button", "Go to sign in");
  await waitHeading(a.session, "Sign in");
  await signIn(a.session, email, password);
  assert.ok(!await heading(a.session, "Your account"), "the old password still signs in after the reset");
  await signIn(a.session, email, newerPassword);
  assert.ok(await signedInAs(a.session, email), "the new password does not sign in");
  await shot(a, "after-reset");
  step("5 the password was reset through the mail sink", { mailSubject: mail.subject, oldPasswordRefused: true, newPasswordSignsIn: true });

  // 6. Export. The saved file is captured in the page, because a browser has no download folder to read.
  await openAccount(a.session, "Your account");
  let exported;
  if (edition === "web") {
    await a.session.run("window.__exported = null; const original = URL.createObjectURL.bind(URL); URL.createObjectURL = (blob) => { blob.text().then((text) => { window.__exported = text; }); return original(blob); };");
    await a.session.click("button", "Download my data");
    await a.session.textVisible("Your data was downloaded.");
  } else {
    // The desktop app saves through the system save dialog, which cannot be driven here. The export itself is read
    // through the app's own account client, the call the button makes.
    await hook(a.session, "window.__exported = null; h.controller.client.exportAccount().then((r) => { window.__exported = JSON.stringify(r.ok ? r.value : { error: r.error }); }); return true;");
    notRun("6 the desktop save dialog of Download my data", "a native system dialog cannot be driven headless; the export call itself ran through the app's client");
  }
  exported = await a.session.waitUntil(() => a.session.run("return window.__exported;"), 15_000, "the exported file");
  assert.doesNotThrow(() => JSON.parse(exported), "the export is not JSON");
  assert.ok(exported.includes(email), "the export does not hold the account's address");
  assert.ok(exported.includes(singleDevice ? "Acceptance mod" : "Edited on A"), "the export does not hold the synced project");
  assert.ok(!exported.includes(newerPassword) && !exported.includes(password), "the export holds a password");
  step("6 exported the account data", { bytes: exported.length, holdsAddress: true, holdsProject: true, throughTheButton: edition === "web" });

  // 7. Delete the account, then sign-in fails.
  await a.session.fill("To confirm, type your email address", email);
  await a.session.fill("Your password (leave empty if you signed in with GitHub)", newerPassword);
  await a.session.click("button", "Delete my account for good");
  await a.session.waitUntil(async () => (await heading(a.session, "Sign in")) || !(await heading(a.session, "Your account")), 30_000, "the account to be deleted");
  await openAccount(a.session, "Sign in");
  await signIn(a.session, email, newerPassword);
  assert.ok(!await heading(a.session, "Your account"), "a deleted account still signs in");
  const refusal = await alertText(a.session);
  assert.ok(refusal, "signing in to a deleted account showed no error");
  await shot(a, "deleted");
  step("7 the account was deleted and sign-in fails", { shown: refusal.slice(0, 160) });
  if (edition === "web") {
    await a.restart();
    await openAccount(a.session);
    assert.ok(!await heading(a.session, "Your account"), "the page still looks signed in after the deletion");
    step("7b a reload after deleting stays signed out");
  }
}

// ---------------------------------------------------------------- run
let failure;
try {
  await startService("mailpit", mailpitBin, process.env.MAILPIT_ARGS ? JSON.parse(process.env.MAILPIT_ARGS) : ["--smtp", `127.0.0.1:${mailPort.smtp}`, "--listen", `127.0.0.1:${mailPort.http}`], baseEnvironment, `${mailUrl}/livez`);
  await startService("server", serverBin, process.env.ACCOUNTS_SERVER_ARGS ? JSON.parse(process.env.ACCOUNTS_SERVER_ARGS) : [], serverEnvironment({ listen: `127.0.0.1:${serverPort}`, databaseUrl, smtpPort: mailPort.smtp, origins: allowedOrigins, webLinkBase: `${webOrigin}/HOI4-Mod-Setup/app/`, base: baseEnvironment }), `${serverUrl}/readyz`);
  if (edition === "web" && process.env.ACCOUNTS_WEB_URL) {
    launchDevice = launchWeb;
    await scenarios();
  } else if (edition === "web") {
    assert.ok(existsSync(join(repository, "dist-web", "index.html")), "dist-web/ is not built: run pnpm web:build with VITE_HOI4_ACCOUNTS_URL set.");
    const nodeBin = process.execPath;
    await startService("web-preview", nodeBin, ["node_modules/vite/bin/vite.js", "preview", "--config", "vite.web.config.ts", "--host", "127.0.0.1", "--port", String(webPort), "--strictPort"], { ...baseEnvironment, WEB_BASE: "/HOI4-Mod-Setup/app/" }, webUrl, repository);
    launchDevice = launchWeb;
    await scenarios();
  } else {
    launchDevice = platform === "windows" ? launchWindowsDevice : launchLinuxDevice;
    await withInstalledDesktop(scenarios);
  }
  result.success = true;
} catch (error) {
  failure = error;
  result.failure = String(error?.stack ?? error).slice(0, 2500);
  for (const device of devices) { try { await device.session?.screenshot(join(output, `failure-${device.name}.png`)); (result.failurePage ??= {})[device.name] = (await device.session.text()).replace(/\s+/g, " ").slice(0, 600); } catch { /* best effort */ } }
} finally {
  await closeDevices().catch(() => {});
  await stopServices().catch(() => {});
  await writeFile(join(output, "result.json"), `${JSON.stringify(sanitizeReport(result, secrets), null, 2)}\n`);
}
console.log(`ACCOUNTS ${edition} ${platform}: ${result.success ? "PASS" : "FAIL"} (${result.steps.length} steps, ${result.notRun.length} not run)`);
if (failure) { console.error(String(failure?.stack ?? failure)); process.exit(1); }
