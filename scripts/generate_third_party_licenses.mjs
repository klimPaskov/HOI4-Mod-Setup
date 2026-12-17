import { existsSync } from "node:fs";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";

// The licence texts of the third-party software inside the app, bundled into every installer as
// THIRD_PARTY_LICENSES.txt. It covers the Rust crates linked into the desktop app on every release
// target and the JavaScript packages in its web view, and copies each package's own licence and
// notice files. A package that ships none gets the standard text of its declared licence from
// scripts/license-texts/. `--check` fails when the committed file differs from a fresh run.
const root = resolve(import.meta.dirname, "..");
const output = resolve(root, "src-tauri", "resources", "THIRD_PARTY_LICENSES.txt");
const TARGETS = ["x86_64-pc-windows-msvc", "x86_64-unknown-linux-gnu", "aarch64-apple-darwin", "x86_64-apple-darwin"];
const LICENCE_FILE = /^(licen[cs]e|copying|notice|unlicense|copyright)([-._].*)?$/i;

function run(command, args) {
  const windowsPnpm = process.platform === "win32" && command === "pnpm";
  const executable = windowsPnpm ? (process.env.ComSpec ?? "cmd.exe") : command;
  const spawnArgs = windowsPnpm ? ["/d", "/s", "/c", "pnpm.cmd", ...args] : args;
  const result = spawnSync(executable, spawnArgs, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed: ${result.stderr.trim() || `exit ${result.status}`}`);
  return result.stdout;
}

// Rust: the normal (not build or dev) dependencies of the app with every feature, per target.
function rustPackages() {
  const linked = new Map();
  for (const target of TARGETS) {
    const metadata = JSON.parse(run("cargo", ["metadata", "--format-version", "1", "--locked", "--all-features", "--filter-platform", target]));
    const packages = new Map(metadata.packages.map((item) => [item.id, item]));
    const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
    const app = metadata.packages.find((item) => item.name === "hoi4-mod-setup");
    if (!app) throw new Error("cargo metadata has no hoi4-mod-setup package");
    const seen = new Set();
    const stack = [app.id];
    while (stack.length) {
      const id = stack.pop();
      if (seen.has(id)) continue;
      seen.add(id);
      for (const dependency of nodes.get(id)?.deps ?? []) {
        if (dependency.dep_kinds.some((kind) => kind.kind === null)) stack.push(dependency.pkg);
      }
    }
    for (const id of seen) {
      const item = packages.get(id);
      // Path dependencies are this repository's own crates, under its own licence.
      if (!item.source) continue;
      linked.set(`${item.name}@${item.version}`, {
        name: item.name, version: item.version, license: item.license ?? "", authors: item.authors ?? [],
        directory: dirname(item.manifest_path), licenseFile: item.license_file, source: "crates.io",
      });
    }
  }
  return [...linked.values()];
}

// JavaScript: the production packages, which are the only ones in the web view bundle.
function javascriptPackages() {
  const groups = JSON.parse(run("pnpm", ["licenses", "list", "--prod", "--json"]));
  const packages = new Map();
  for (const [license, dependencies] of Object.entries(groups)) {
    for (const dependency of dependencies) {
      dependency.versions.forEach((version, index) => {
        packages.set(`${dependency.name}@${version}`, {
          name: dependency.name, version, license: dependency.license ?? license,
          authors: dependency.author ? [dependency.author] : [], directory: dependency.paths?.[index] ?? dependency.paths?.[0], source: "npm",
        });
      });
    }
  }
  return [...packages.values()];
}

async function ownTexts(item) {
  const names = [];
  if (item.directory && existsSync(item.directory)) {
    for (const name of (await readdir(item.directory)).sort()) if (LICENCE_FILE.test(name)) names.push(name);
  }
  if (item.licenseFile && !names.includes(item.licenseFile)) names.push(item.licenseFile);
  const texts = [];
  for (const name of names) {
    const path = join(item.directory, name);
    if (existsSync(path)) texts.push((await readFile(path, "utf8")).replace(/\r\n?/g, "\n").trim());
  }
  return texts.filter(Boolean);
}

// The first licence of an expression such as "MIT OR Apache-2.0" or "(MIT AND Zlib)".
function declaredLicences(expression) {
  return String(expression).replace(/[()]/g, " ").split(/\s+(?:OR|AND|WITH)\s+|\//).map((part) => part.trim()).filter(Boolean);
}

async function standardText(item) {
  for (const licence of declaredLicences(item.license)) {
    const path = resolve(root, "scripts", "license-texts", `${licence}.txt`);
    if (!existsSync(path)) continue;
    const holders = item.authors.length ? item.authors.map((author) => author.replace(/\s*<[^>]*>/g, "")).join(", ") : `the ${item.name} authors`;
    return (await readFile(path, "utf8")).replace(/\r\n?/g, "\n").replaceAll("<copyright holders>", holders).trim();
  }
  return undefined;
}

export async function generate() {
  const all = [...javascriptPackages(), ...rustPackages()].sort((left, right) =>
    `${left.source} ${left.name}@${left.version}`.localeCompare(`${right.source} ${right.name}@${right.version}`));
  const missing = [];
  const byText = new Map();
  for (const item of all) {
    if (!String(item.license).trim()) { missing.push(`${item.name}@${item.version} declares no licence`); continue; }
    let texts = await ownTexts(item);
    if (!texts.length) {
      const fallback = await standardText(item);
      if (!fallback) { missing.push(`${item.name}@${item.version} (${item.license}) ships no licence file, and scripts/license-texts has none of its licences`); continue; }
      texts = [fallback];
    }
    // Texts that differ only in spacing or line breaks are one text.
    const text = texts.join("\n\n");
    const key = text.replace(/\s+/g, " ");
    const entry = byText.get(key) ?? { text, users: [] };
    entry.users.push(`${item.name} ${item.version} (${item.source}, ${item.license})`);
    byText.set(key, entry);
  }
  if (missing.length) throw new Error(`Licence texts are missing:\n${missing.join("\n")}`);
  const rule = "=".repeat(78);
  const sections = [...byText.values()]
    .sort((left, right) => left.users[0].localeCompare(right.users[0]))
    .map(({ text, users }) => [rule, ...users, rule, "", text, ""].join("\n"));
  return [
    "HOI4 Agentic Setup: third-party software",
    "",
    "HOI4 Agentic Setup is licensed under the Apache License 2.0. It includes the",
    "third-party software listed below, under the licences that follow each list.",
    "This file is generated from Cargo.lock and pnpm-lock.yaml by",
    "scripts/generate_third_party_licenses.mjs.",
    "",
    `${all.filter((item) => item.source === "npm").length} JavaScript packages and ${all.filter((item) => item.source === "crates.io").length} Rust crates.`,
    "",
    ...sections,
  ].join("\n");
}

if (import.meta.url === `file://${process.argv[1].replaceAll("\\", "/").replace(/^(?=[A-Za-z]:)/, "/")}` || process.argv[1]?.endsWith("generate_third_party_licenses.mjs")) {
  const text = await generate();
  if (process.argv.includes("--check")) {
    const committed = existsSync(output) ? (await readFile(output, "utf8")).replace(/\r\n?/g, "\n") : "";
    if (committed !== text) {
      console.error("src-tauri/resources/THIRD_PARTY_LICENSES.txt is out of date. Run `pnpm release:licenses` and commit it.");
      process.exit(1);
    }
    console.log("Third-party licence texts are current.");
  } else {
    await writeFile(output, text, "utf8");
    console.log(`Wrote ${output}`);
  }
}
