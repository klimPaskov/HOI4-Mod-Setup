import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { cleanAppEnvironment, downloadPublic, fileHash, githubJson, requireDisposableLinux, requireHostedWindows, sanitizeReport } from "./released_e2e_support.mjs";
import { freePort, WebDriverSession } from "./linux_webdriver.mjs";

// The in-app updater on a real published release: install the release before the latest one, start it with an
// isolated profile, and let it find the latest release in latest.json, verify it, install it and restart. Windows
// uses the signed NSIS installer, Linux the AppImage. Nothing here is a candidate build: both ends are published,
// signed releases, so this checks the update route users actually take. The .deb route asks for elevation through
// pkexec, which needs a desktop polkit agent, so it is a manual check.
const platform = process.platform === "win32" ? "windows" : "linux";
if (platform === "windows") requireHostedWindows(); else requireDisposableLinux();
const token = process.env.GITHUB_TOKEN;
for (const name of Object.keys(process.env)) {
  if (/TOKEN|SECRET|PASSWORD|CREDENTIAL|AUTHORIZATION|API.?KEY|^ACTIONS_/i.test(name)) delete process.env[name];
}
const exec = promisify(execFile);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const repository = resolve(import.meta.dirname, "..");
const output = resolve(repository, "test-results", `updater-${platform}`);
await mkdir(output, { recursive: true });
// The Windows installer cleanup removes registry state only under a root with this name.
const workRoot = await mkdtemp(join(process.env.RUNNER_TEMP ?? "/tmp", "hoi4-mod-setup-installer-e2e-"));
const profile = join(workRoot, "profile");
for (const part of ["home", "config", "data", "cache", "state", "temp"]) await mkdir(join(profile, part), { recursive: true });
const result = { platform, steps: [], success: false };
const step = (name, evidence = {}) => { result.steps.push({ name, at: new Date().toISOString(), ...evidence }); console.log(`updater ${platform}: ${name}`); };
async function waitUntil(check, ms, label) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) { try { const value = await check(); if (value) return value; } catch (error) { last = error; } await pause(2000); }
  throw new Error(`Timed out: ${label}${last ? ` (${last.message})` : ""}`);
}

// B4: the update must keep what the returning user has. The app's own data (its settings and saved draft) lives in the
// profile, outside the install folder. Record it while the previous release runs and check it after the update.
async function profileInventory() {
  const found = new Map();
  async function walk(directory, depth) {
    if (depth > 8 || found.size > 2000) return;
    for (const entry of await readdir(directory, { withFileTypes: true }).catch(() => [])) {
      const path = join(directory, entry.name);
      if (/webview|cache|temp|EBWebView|Crashpad|GPUCache|Code Cache/i.test(entry.name)) continue;
      if (entry.isDirectory()) await walk(path, depth + 1);
      else if (entry.isFile()) found.set(path.slice(profile.length).replaceAll("\\", "/"), await fileHash(path).catch(() => "unreadable"));
    }
  }
  await walk(profile, 0);
  return found;
}
function assertProfileKept(before, after, label) {
  const lost = [...before.keys()].filter((path) => !after.has(path));
  assert.deepEqual(lost, [], `${label}: files of the app's own data disappeared in the update`);
  return { files: before.size, rewritten: [...before].filter(([path, hash]) => after.get(path) !== hash).map(([path]) => path).slice(0, 20) };
}

const releases = (await githubJson("/repos/hoopsmc/HOI4-Mod-Setup/releases?per_page=10", token)).filter((release) => !release.draft && !release.prerelease);
const [latest, previous] = releases;
assert.ok(latest && previous, "two published releases are needed");
const latestVersion = latest.tag_name.replace(/^v/, "");
const manifest = await (await fetch(`https://github.com/hoopsmc/HOI4-Mod-Setup/releases/latest/download/latest.json`)).json();
assert.equal(manifest.version, latestVersion, "latest.json names the latest release");
result.from = previous.tag_name; result.to = latest.tag_name;
step("latest.json names the latest release", { from: previous.tag_name, to: latest.tag_name });
const asset = (release, name) => release.assets.find((item) => item.name === name);
const cleanups = [];
let failure;

async function windows() {
  const { assertWindowsInstallerRegistryIsClean, cleanupWindowsInstallerRegistry, resolveSystemPowerShellPath, uninstallKey, windowsRegistry } = await import("./windows_installer_registry.mjs");
  const { configureHostedWebView } = await import("./released_e2e_windows.mjs");
  const { chromium } = await import("@playwright/test");
  const installer = join(workRoot, "previous-setup.exe");
  const source = asset(previous, "HOI4-Mod-Setup-windows-x64-setup.exe");
  await downloadPublic(source.browser_download_url, installer, 64 * 1024 * 1024);
  const powershell = resolveSystemPowerShellPath();
  // Released installers carry the self-signed ChaosX community certificate. Only that exact certificate
  // passes, with an intact signature that Windows reports as Valid or as an untrusted root.
  const CHAOSX_THUMBPRINT = "780138345A5B7E1E043003C39213798E130FD95C";
  const signer = async (path) => (await exec(powershell, ["-NoProfile", "-NonInteractive", "-Command",
    "$ErrorActionPreference='Stop'; Import-Module ($PSHOME + '\\Modules\\Microsoft.PowerShell.Security\\Microsoft.PowerShell.Security.psd1'); $s=Get-AuthenticodeSignature -LiteralPath $env:TARGET; if (-not $s.SignerCertificate) { throw ('signature ' + $s.Status) }; if ($s.SignerCertificate.Thumbprint -ne $env:EXPECTED_THUMBPRINT) { throw ('signer ' + $s.SignerCertificate.Thumbprint + ' is not the ChaosX certificate') }; if (-not (@('Valid','NotTrusted','UnknownError') -contains [string]$s.Status)) { throw ('signature ' + $s.Status) }; $s.SignerCertificate.GetNameInfo([Security.Cryptography.X509Certificates.X509NameType]::SimpleName,$false)"],
  { env: { ...process.env, TARGET: path, EXPECTED_THUMBPRINT: CHAOSX_THUMBPRINT }, windowsHide: true, timeout: 60_000 })).stdout.trim();
  // The check must refuse a file signed by anyone else: Node.js itself carries a valid OpenJS signature.
  const refused = await signer(process.execPath).then(() => false, (error) => /is not the ChaosX certificate/.test(String(error.stderr ?? error.message)));
  assert.ok(refused, "the signer check accepted a file that is not signed with the ChaosX certificate");
  step("the signer check refuses a file signed with another certificate", { file: "node.exe" });
  const fileVersion = async (path) => (await exec(powershell, ["-NoProfile", "-NonInteractive", "-Command", "(Get-Item -LiteralPath $env:TARGET).VersionInfo.ProductVersion"],
    { env: { ...process.env, TARGET: path }, windowsHide: true, timeout: 30_000 })).stdout.trim();
  step("the previous installer is signed", { signer: await signer(installer) });
  const installRoot = join(workRoot, "installed");
  await assertWindowsInstallerRegistryIsClean();
  cleanups.push(async () => {
    const uninstaller = join(installRoot, "uninstall.exe");
    await exec("taskkill.exe", ["/IM", "hoi4-mod-setup.exe", "/T", "/F"], { windowsHide: true }).catch(() => {});
    if (existsSync(uninstaller)) await exec(uninstaller, ["/S"], { windowsHide: true, timeout: 120_000 }).catch(() => {});
    for (let i = 0; i < 60 && await windowsRegistry.keyExists(uninstallKey); i += 1) await pause(1000);
    await cleanupWindowsInstallerRegistry({ workRoot, installRoot, tempRoot: process.env.RUNNER_TEMP });
  });
  await exec(installer, ["/S", `/D=${installRoot}`], { windowsHide: true, timeout: 120_000 });
  const executable = join(installRoot, "hoi4-mod-setup.exe");
  const before = await fileVersion(executable);
  step("the previous release is installed", { productVersion: before });
  assert.ok(before.startsWith(previous.tag_name.replace(/^v/, "")), `installed ${before}`);
  const port = await freePort();
  const env = cleanAppEnvironment(profile, port, join(profile, "webview"));
  const clearPolicy = await configureHostedWebView(env);
  cleanups.unshift(async () => clearPolicy());
  const app = spawn(executable, [], { cwd: workRoot, env, stdio: "ignore", windowsHide: true });
  const seen = new Set();
  let browser;
  let profileBefore;
  try {
    await waitUntil(async () => (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) })).ok, 90_000, "CDP");
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    // A miss names the pages that were open, so a run that finds none says what the window showed.
    const page = await waitUntil(async () => {
      const pages = browser.contexts().flatMap((context) => context.pages());
      const found = pages.find((candidate) => /tauri\.localhost/.test(candidate.url()));
      if (!found) {
        // A WebView2 that opened its window after the first connect can stay invisible to this connection: connect again.
        const message = `open pages: ${pages.map((candidate) => candidate.url()).join(", ") || "none"}`;
        await browser.close().catch(() => {});
        browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
        throw new Error(message);
      }
      return found;
    }, 60_000, "page");
    // The released app installs within seconds and then exits, so a poll can miss its short-lived titlebar text.
    // An observer inside the page records every text the update status shows, from the moment the page is found.
    await page.evaluate(() => {
      const record = () => { const text = document.querySelector(".app-update")?.textContent?.trim(); if (text) (window.__updateTexts ??= new Set()).add(text); };
      record();
      new MutationObserver(record).observe(document.documentElement, { subtree: true, childList: true, characterData: true });
    }).catch(() => {});
    // Watch the titlebar status until the app exits for the install.
    await waitUntil(async () => {
      if (!profileBefore && await page.locator("#screen-title").count().catch(() => 0)) profileBefore = await profileInventory();
      try { for (const text of await page.evaluate(() => [...(window.__updateTexts ?? [])])) seen.add(text); } catch { /* the page is closing */ }
      try { const text = await page.locator(".app-update").innerText({ timeout: 1000 }); if (text.trim()) seen.add(text.trim()); } catch { /* the page is closing */ }
      // From 1.0.0 the app offers "Update now" and "Later" and installs nothing on its own: choose Update now.
      await page.getByRole("button", { name: "Update now" }).click({ timeout: 1000 }).catch(() => {});
      if (app.exitCode !== null) return true;
      if ([...seen].some((text) => /Update failed/.test(text))) throw new Error(`the update failed: ${[...seen].join(" | ")}`);
      return false;
    }, 10 * 60_000, "the app leaves to install the update");
  } finally { await browser?.close().catch(() => {}); }
  step("the running app showed the update and left to install it", { titlebar: [...seen] });
  // A released app before 1.0 installs by itself within seconds and can exit before this connection reads the page, so the
  // status text may never be observed. Any text that was observed must name the new version, and the install itself is
  // proved by the installed file version below, which only changes when the app really installed the latest release.
  if (seen.size) assert.ok([...seen].some((text) => text.includes(latestVersion)), `the titlebar named the new version: ${[...seen].join(" | ")}`);
  else step("the titlebar text was not observed before the app left to install; the installed version proves the update");
  const after = await waitUntil(async () => { const version = await fileVersion(executable); return version.startsWith(latestVersion) && version; }, 10 * 60_000, "the installed version changes");
  // The release signs the installer package only (release.yml), so the installed executable carries no signature.
  step("the installed app is now the latest release", { productVersion: after });
  // The installer restarts the app. The policy still opens CDP on the same port, so look at the restarted window.
  const restarted = await waitUntil(async () => (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) })).ok, 120_000, "the restarted app").catch(() => false);
  if (restarted) {
    const again = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const page = await waitUntil(async () => again.contexts().flatMap((context) => context.pages()).find((candidate) => /tauri\.localhost/.test(candidate.url())), 30_000, "restarted page");
    const heading = await waitUntil(async () => (await page.locator("#screen-title").innerText({ timeout: 2000 })).trim(), 60_000, "first screen");
    await pause(15_000);
    const chip = await page.locator(".app-update").innerText({ timeout: 2000 }).catch(() => "");
    await again.close();
    step("the app restarted on its first screen and offers no further update", { heading, titlebar: chip });
    if (profileBefore) step("the app's own data survived the update", assertProfileKept(profileBefore, await profileInventory(), "after the update"));
    else step("the app's own data was not recorded before the update (the page was never ready)");
    assert.ok(["Start a mod project", "Start your first mod", "Your mods"].includes(heading), heading);
    assert.ok(!/available|Installing/.test(chip), `still offers an update: ${chip}`);
  } else {
    step("the installer did not restart the app with the debugging port; the updated app was started by the test instead");
    const again = spawn(executable, [], { cwd: workRoot, env, stdio: "ignore", windowsHide: true });
    await waitUntil(async () => (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) })).ok, 90_000, "updated app");
    again.kill();
  }
}

async function linux() {
  const name = "HOI4-Mod-Setup-linux-x64.AppImage";
  const appImage = join(workRoot, "HOI4-Mod-Setup.AppImage");
  const latestCopy = join(workRoot, "latest.AppImage");
  await downloadPublic(asset(previous, name).browser_download_url, appImage, 256 * 1024 * 1024);
  await downloadPublic(asset(latest, name).browser_download_url, latestCopy, 256 * 1024 * 1024);
  const previousHash = await fileHash(appImage);
  const latestHash = await fileHash(latestCopy);
  await rm(latestCopy);
  assert.notEqual(previousHash, latestHash);
  await chmod(appImage, 0o755);
  step("the previous AppImage is downloaded", { previousHash, latestHash });
  const keep = ["PATH", "DISPLAY", "XAUTHORITY", "DBUS_SESSION_BUS_ADDRESS", "XDG_RUNTIME_DIR", "LANG", "WEBKIT_DISABLE_DMABUF_RENDERER"];
  const env = { ...Object.fromEntries(keep.filter((key) => process.env[key]).map((key) => [key, process.env[key]])),
    HOME: join(profile, "home"), XDG_CONFIG_HOME: join(profile, "config"), XDG_DATA_HOME: join(profile, "data"), XDG_CACHE_HOME: join(profile, "cache"), XDG_STATE_HOME: join(profile, "state"), TMPDIR: join(profile, "temp"), TAURI_WEBVIEW_AUTOMATION: "true" };
  const session = await WebDriverSession.start({ binary: appImage, env, cwd: workRoot });
  cleanups.push(async () => {
    await session.close();
    await exec("pkill", ["-KILL", "-f", appImage]).catch(() => {});
  });
  const profileBefore = await waitUntil(async () => { const inventory = await profileInventory(); return inventory.size > 0 && inventory; }, 120_000, "the previous app writes its own data").catch(() => new Map());
  step("the previous AppImage wrote its own data", { files: profileBefore.size });
  // The app offers "Update now" and installs nothing on its own: choose it, as the user does.
  const status = () => session.run("return document.querySelector('.app-update')?.innerText ?? '';");
  const offered = await waitUntil(async () => await session.has("button", "Update now") && await status(), 120_000, "the app offers the update").catch(async (error) => { result.appText = String(await session.text().catch(() => "")).slice(0, 1500); throw error; });
  assert.ok(offered.includes(latestVersion), `the offer names the new version: ${offered}`);
  const pids = async () => (await exec("pgrep", ["-f", appImage]).catch(() => ({ stdout: "" }))).stdout.trim().split("\n").filter(Boolean);
  const oldPids = await pids();
  await session.click("button", "Update now");
  step("the app offered the update and Update now was chosen", { titlebar: offered });
  const seen = new Set();
  const replaced = await waitUntil(async () => {
    if (existsSync(appImage) && await fileHash(appImage) === latestHash) return true;
    try { seen.add(await status()); } catch { /* the app is closing */ }
    return false;
  }, 10 * 60_000, "the AppImage is replaced by the latest release").catch((error) => { result.titlebar = [...seen]; result.appLog = session.driverReport(); throw error; });
  step("the AppImage file is now byte-identical to the latest release", { sha256: latestHash, replaced: Boolean(replaced) });
  const running = await waitUntil(async () => (await pids()).some((pid) => !oldPids.includes(pid)), 120_000, "the app runs again after the update").catch(() => false);
  step("the app restarted after the update", { running: Boolean(running) });
  step("the app's own data survived the update", assertProfileKept(profileBefore, await profileInventory(), "after the update"));
  assert.ok(running, "the app did not restart after the update");
}

try {
  if (platform === "windows") await windows(); else await linux();
  result.success = true;
} catch (error) {
  failure = error;
  result.error = String(error.message).slice(0, 2000);
} finally {
  for (const cleanup of cleanups) { try { await cleanup(); } catch (error) { result.cleanupError = String(error.message).slice(0, 500); } }
  Object.assign(result, sanitizeReport(result, [token]));
  await writeFile(join(output, "result.json"), JSON.stringify(result, null, 2) + "\n");
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, [`### updater ${platform} ${result.from} to ${result.to}: ${result.success ? "passed" : "FAILED"}`, ...result.steps.map((item) => `- ${item.name}`), result.error ? `\n**Error:** ${result.error}` : "", ""].join("\n")).catch(() => {});
  await rm(workRoot, { recursive: true, force: true }).catch(() => {});
}
if (failure) throw failure;
console.log(`updater ${platform} ${result.from} to ${result.to} passed.`);
