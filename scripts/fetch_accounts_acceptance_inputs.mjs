import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { chmod, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { expectedSha256, sha256 } from "./accounts_acceptance_support.mjs";

// Fetches the two binaries the accounts acceptance runs against and puts their paths in GITHUB_ENV:
//   ACCOUNTS_SERVER_BIN  the setup-accounts server, from the hoi4-factory release setup-accounts-v0.1.0 (checked against
//                        the .sha256 beside it), or from a hoi4-factory "Accounts tests" run's artifact (ACCOUNTS_SERVER_RUN_ID).
//   MAILPIT_BIN          Mailpit, at a pinned version and a pinned hash.
// Environment: GH_TOKEN, ACCOUNTS_SERVER_RUN_ID (empty for the release), ACCOUNTS_SERVER_TAG (default setup-accounts-v0.1.0).
// A run's artifacts can be read across repositories only with a token that may read klimPaskov/hoi4-factory Actions. The
// workflow's GITHUB_TOKEN is not given that, so a run id needs the ACCOUNTS_SERVER_TOKEN secret (see the workflow).
const exec = promisify(execFile);
const platform = process.platform === "win32" ? "windows" : "linux";
const target = resolve(process.argv[2] ?? join(process.env.RUNNER_TEMP ?? ".", "accounts-inputs"));
await mkdir(target, { recursive: true });
const SERVER_REPOSITORY = "klimPaskov/hoi4-factory";
const triple = platform === "windows" ? "x86_64-pc-windows-msvc" : "x86_64-unknown-linux-gnu";
const MAILPIT_VERSION = "v1.35.1";
const MAILPIT = {
  linux: { file: "mailpit-linux-amd64.tar.gz", sha256: "f4c0d62fcb32faa9747037990dc7667a255224055c9ed482511448fd85e94e20", binary: "mailpit" },
  windows: { file: "mailpit-windows-amd64.zip", sha256: "9d2c3cff5066130b4ec441a6d4e8bc53bc291ad9eaaab640ae120f912d708d27", binary: "mailpit.exe" },
}[platform];

async function gh(args) { return exec("gh", args, { maxBuffer: 64 * 1024 * 1024 }); }
function exportEnv(name, value) {
  console.log(`${name}=${value}`);
  if (process.env.GITHUB_ENV) appendFileSync(process.env.GITHUB_ENV, `${name}=${value}\n`);
}

// ---- the server
const serverDir = join(target, "server");
await mkdir(serverDir, { recursive: true });
const runId = (process.env.ACCOUNTS_SERVER_RUN_ID ?? "").trim();
const record = { source: runId ? `run ${runId}` : "release" };
if (runId) {
  assert.match(runId, /^\d+$/, "ACCOUNTS_SERVER_RUN_ID must be a run number.");
  await gh(["run", "download", runId, "--repo", SERVER_REPOSITORY, "--name", `setup-accounts-${triple}`, "--dir", serverDir]);
} else {
  const tag = process.env.ACCOUNTS_SERVER_TAG || "setup-accounts-v0.1.0";
  await gh(["release", "download", tag, "--repo", SERVER_REPOSITORY, "--pattern", `*${triple}*`, "--dir", serverDir]);
  record.tag = tag;
}
const files = (await readdir(serverDir)).sort();
const binaryName = files.find((name) => !name.endsWith(".sha256") && (platform === "windows" ? name.endsWith(".exe") : true));
assert.ok(binaryName, `No server binary for ${triple} in ${serverDir} (found: ${files.join(", ") || "nothing"}).`);
const serverBin = join(serverDir, binaryName);
const serverHash = sha256(await readFile(serverBin));
const checksumName = files.find((name) => name === `${binaryName}.sha256`);
if (checksumName) {
  const expected = expectedSha256(await readFile(join(serverDir, checksumName), "utf8"));
  assert.equal(serverHash, expected, "The server binary does not match its .sha256.");
  record.checkedAgainst = checksumName;
} else if (!runId) {
  throw new Error(`The release holds no ${binaryName}.sha256 to check the server against.`);
} else {
  record.checkedAgainst = "none (a workflow artifact carries no .sha256)";
}
if (platform !== "windows") await chmod(serverBin, 0o755);
record.server = { file: binaryName, sha256: serverHash };
exportEnv("ACCOUNTS_SERVER_BIN", serverBin);

// ---- Mailpit
const mailpitDir = join(target, "mailpit");
await mkdir(mailpitDir, { recursive: true });
const archive = join(mailpitDir, MAILPIT.file);
const response = await fetch(`https://github.com/axllent/mailpit/releases/download/${MAILPIT_VERSION}/${MAILPIT.file}`);
assert.ok(response.ok, `Mailpit download failed: HTTP ${response.status}`);
const bytes = Buffer.from(await response.arrayBuffer());
assert.equal(createHash("sha256").update(bytes).digest("hex"), MAILPIT.sha256, "Mailpit does not match its pinned hash.");
await writeFile(archive, bytes);
// Git for Windows puts GNU tar first on PATH, which cannot read a zip: use the system bsdtar there.
const tar = platform === "windows" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
await exec(tar, ["-xf", archive, "-C", mailpitDir]);
const mailpitBin = join(mailpitDir, MAILPIT.binary);
if (platform !== "windows") await chmod(mailpitBin, 0o755);
record.mailpit = { version: MAILPIT_VERSION, sha256: MAILPIT.sha256 };
exportEnv("MAILPIT_BIN", mailpitBin);

await writeFile(join(target, "inputs.json"), `${JSON.stringify(record, null, 2)}\n`);
console.log(JSON.stringify(record));
