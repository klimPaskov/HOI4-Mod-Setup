// Branch probe/kit-pin only. The pin test of the modding kit: a local clone of the kit whose main is the commit
// under test, the Live Tools version a commit pins, and (macOS) the check of what the Rust test left behind.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { assertProjectMcpServersWork } from "./released_e2e_support.mjs";

const exec = promisify(execFile);
const KIT = "https://github.com/hoopsmc/Agentic-HOI4-Modding.git";
const git = async (kit, ...args) => (await exec("git", ["-C", kit, ...args])).stdout.trim();

export async function cloneKit(directory, ref) {
  await exec("git", ["-c", "core.autocrlf=false", "-c", "core.longpaths=true", "clone", "-q", "--no-checkout", KIT, directory], { timeout: 600_000 });
  await git(directory, "config", "core.longpaths", "true");
  // A branch of the kit, or a full commit ID.
  const commit = await git(directory, "rev-parse", "--verify", `origin/${ref}^{commit}`).catch(() => git(directory, "rev-parse", "--verify", `${ref}^{commit}`));
  await git(directory, "update-ref", "refs/heads/main", commit);
  await git(directory, "symbolic-ref", "HEAD", "refs/heads/main");
  return commit;
}

export async function pinOf(kit, ref = "main") {
  const script = await git(kit, "show", `${ref}:.tools/mcp/bootstrap_hoi4_live_tools.py`);
  const version = script.match(/^RELEASE_VERSION = "(\d+\.\d+\.\d+)"/m)?.[1];
  assert.ok(version, `the kit's ${ref} names no Live Tools version`);
  return version;
}

async function check(kit, out) {
  const pin = await pinOf(kit);
  const before = await pinOf(kit, "origin/main");
  for (const name of ["new-mod", "update"]) {
    const report = JSON.parse(await readFile(join(out, name, "result.json"), "utf8"));
    assert.equal(report.installedVersion, pin, `${name}: installed Live Tools`);
    assert.equal(report.kitRevision, await git(kit, "rev-parse", "main"), `${name}: the mod is not from the kit commit under test`);
    if (name === "update") assert.equal(report.versionBefore, before, "the mod before the update has another version than kit main pins");
    const servers = await assertProjectMcpServersWork(report.project, { env: { ...process.env, HOME: report.home } });
    assert.ok(servers["hoi4-live"]?.tools > 0, `${name}: HOI4 Live Tools did not answer`);
    console.log(`PASS macos ${name}: Live Tools ${report.versionBefore ? `${report.versionBefore} -> ` : ""}${report.installedVersion}, servers ${JSON.stringify(servers)}`);
  }
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] ?? "")).href) {
  const [command, kit, argument] = process.argv.slice(2);
  if (command === "clone") console.log(`kit main is now ${await cloneKit(kit, argument)}, Live Tools ${await pinOf(kit)}`);
  else { assert.equal(command, "check"); await check(kit, argument); }
}
