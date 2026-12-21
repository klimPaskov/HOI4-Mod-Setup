import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, sep } from "node:path";

const root = resolve(import.meta.dirname, "..");
const inputRoot = resolve(root, process.argv[2] ?? "preview-artifacts");
const outputRoot = resolve(root, process.argv[3] ?? "publication-assets");
const expected = new Map([
  ["hoi4-mod-setup-preview-linux-x64", { platform: "linux", architecture: "X64", extensions: [".appimage", ".deb"] }],
  ["hoi4-mod-setup-preview-windows-x64", { platform: "windows", architecture: "X64", extension: ".exe" }],
  ["hoi4-mod-setup-preview-macos-arm64", { platform: "macos", architecture: "ARM64", extension: ".dmg" }],
  ["hoi4-mod-setup-preview-macos-x64", { platform: "macos", architecture: "X64", extension: ".dmg" }],
]);

if (!existsSync(inputRoot) || !(await stat(inputRoot)).isDirectory()) {
  throw new Error(`preview artifact directory does not exist: ${inputRoot}`);
}
await rm(outputRoot, { recursive: true, force: true });
await mkdir(outputRoot, { recursive: true });

async function walk(directory, prefix = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    const absolute = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(absolute, path));
    else if (entry.isFile()) files.push({ relative: path.replaceAll(sep, "/"), absolute });
  }
  return files;
}

function digest(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function mergeSbomInventories(inventories) {
  const canonical = inventories[0]?.sbom;
  if (!canonical) throw new Error("preview SBOM inventory set is empty");
  const canonicalHeader = JSON.stringify({ ...canonical, components: [] });
  const components = new Map();
  for (const { artifactDirectory, sbom } of inventories) {
    if (JSON.stringify({ ...sbom, components: [] }) !== canonicalHeader) {
      throw new Error(`${artifactDirectory} SBOM metadata differs from the canonical inventory`);
    }
    for (const component of sbom.components) {
      const reference = component?.["bom-ref"];
      if (typeof reference !== "string" || !reference) throw new Error(`${artifactDirectory} SBOM contains a component without bom-ref`);
      const serialized = JSON.stringify(component);
      const existing = components.get(reference);
      if (existing && existing.serialized !== serialized) throw new Error(`${artifactDirectory} SBOM has conflicting component ${reference}`);
      components.set(reference, { component, serialized });
    }
  }
  return {
    ...canonical,
    components: [...components.values()].map(({ component }) => component).sort((left, right) => left["bom-ref"].localeCompare(right["bom-ref"])),
  };
}

function mergeThirdPartyNotices(inventories) {
  const canonical = inventories[0]?.notice;
  if (!canonical) throw new Error("preview third-party notice inventory set is empty");
  const javascriptRows = new Map();
  const rustRows = new Map();
  for (const { artifactDirectory, notice } of inventories) {
    let section = null;
    for (const line of notice.split(/\r?\n/)) {
      if (line === "## JavaScript dependencies") section = javascriptRows;
      else if (line === "## Rust dependencies") section = rustRows;
      else if (section && line.startsWith("| ") && !line.startsWith("| ---") && !line.startsWith("| Package |")) {
        const cells = line.slice(2, -2).split(" | ");
        if (cells.length !== 4) throw new Error(`${artifactDirectory} third-party notice row is invalid`);
        const key = `${cells[0]}@${cells[1]}`;
        const existing = section.get(key);
        if (existing && existing !== line) throw new Error(`${artifactDirectory} has conflicting third-party notice row ${key}`);
        section.set(key, line);
      }
    }
  }
  const preamble = canonical.split(/\r?\n/).slice(0, 7);
  return [
    ...preamble,
    "",
    `Inventory counts: ${javascriptRows.size} JavaScript packages and ${rustRows.size} Rust packages.`,
    "",
    "## JavaScript dependencies",
    "",
    "| Package | Version | License | Homepage |",
    "| --- | --- | --- | --- |",
    ...[...javascriptRows.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([, row]) => row),
    "",
    "## Rust dependencies",
    "",
    "| Package | Version | License | Source |",
    "| --- | --- | --- | --- |",
    ...[...rustRows.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([, row]) => row),
    "",
  ].join("\n");
}

function publicPackageName(descriptor, extension = descriptor.extension) {
  const target = `${descriptor.platform}-${descriptor.architecture.toLowerCase()}`;
  return descriptor.platform === "windows"
    ? `HOI4-Mod-Setup-${target}-setup.exe`
    : descriptor.platform === "linux" ? `HOI4-Mod-Setup-${target}${extension === ".appimage" ? ".AppImage" : extension}`
      : `HOI4-Mod-Setup-${target}.dmg`;
}

function assertSafeRelativePath(path, label) {
  if (typeof path !== "string" || !path || path.startsWith("/") || path.includes("\\") || path.split("/").includes("..")) {
    throw new Error(`${label} contains an unsafe relative path`);
  }
}

const sourceRevision = process.env.GITHUB_SHA?.trim().toLowerCase();
if (!/^[0-9a-f]{40}$/.test(sourceRevision ?? "")) {
  throw new Error("preview publication requires the exact source commit in GITHUB_SHA");
}
const previewTag = process.env.PREVIEW_TAG?.trim() || null;
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(previewTag ?? "")) {
  throw new Error("preview publication tag must be a user-facing semantic version without a leading v");
}
const inputEntries = (await readdir(inputRoot, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const expectedEntries = [...expected.keys()].sort();
if (inputEntries.length !== expectedEntries.length || inputEntries.some((name, index) => name !== expectedEntries[index])) {
  throw new Error(`preview artifact set must contain exactly ${expectedEntries.join(", ")}; found ${inputEntries.join(", ")}`);
}

const summaries = [];
const sbomInventories = [];
const noticeInventories = [];
let previewVersion = null;
for (const artifactDirectory of expectedEntries) {
  const descriptor = expected.get(artifactDirectory);
  const sourceRoot = resolve(inputRoot, artifactDirectory);
  const files = await walk(sourceRoot);
  const metadataFiles = files.filter(({ relative: path }) => path === "BUILD_METADATA.json");
  const manifestFiles = files.filter(({ relative: path }) => path === "ARTIFACTS.sha256");
  const noticeFiles = files.filter(({ relative: path }) => path === "THIRD_PARTY_NOTICES.md");
  const sbomFiles = files.filter(({ relative: path }) => path === "SBOM.cdx.json");
  if (metadataFiles.length !== 1 || manifestFiles.length !== 1 || noticeFiles.length !== 1 || sbomFiles.length !== 1) {
    throw new Error(`${artifactDirectory} must contain BUILD_METADATA.json, ARTIFACTS.sha256, THIRD_PARTY_NOTICES.md, and SBOM.cdx.json`);
  }
  const sbom = JSON.parse(await readFile(sbomFiles[0].absolute, "utf8"));
  if (sbom.bomFormat !== "CycloneDX" || sbom.specVersion !== "1.5" || !Array.isArray(sbom.components) || sbom.components.length === 0) {
    throw new Error(`${artifactDirectory} SBOM is not a populated CycloneDX 1.5 document`);
  }
  sbomInventories.push({ artifactDirectory, sbom });
  const metadata = JSON.parse(await readFile(metadataFiles[0].absolute, "utf8"));
  noticeInventories.push({ artifactDirectory, notice: await readFile(noticeFiles[0].absolute, "utf8") });
  if (metadata.product !== "HOI4 Mod Setup" || metadata.frontendOnly || metadata.platform.toLowerCase() !== descriptor.platform || metadata.architecture.toUpperCase() !== descriptor.architecture) {
    throw new Error(`${artifactDirectory} metadata does not match its native preview target`);
  }
  if (metadata.signing !== "not_configured") {
    throw new Error(`${artifactDirectory} preview metadata must report signing=not_configured`);
  }
  if (previewVersion === null) previewVersion = metadata.version;
  else if (metadata.version !== previewVersion) throw new Error("preview platform metadata versions do not match");
  if (metadata.sourceRevision?.toLowerCase() !== sourceRevision) {
    throw new Error(`${artifactDirectory} metadata source revision does not match GITHUB_SHA`);
  }
  const manifest = JSON.parse(await readFile(manifestFiles[0].absolute, "utf8"));
  if (!Array.isArray(manifest) || manifest.length === 0) throw new Error(`${artifactDirectory} artifact manifest is empty`);
  const manifestPaths = new Set();
  for (const entry of manifest) {
    assertSafeRelativePath(entry?.path, `${artifactDirectory} artifact manifest`);
    if (entry.path === "ARTIFACTS.sha256" || manifestPaths.has(entry.path) || !/^[0-9a-f]{64}$/i.test(entry.sha256)) throw new Error(`${artifactDirectory} artifact manifest is invalid`);
    manifestPaths.add(entry.path);
    const file = files.find(({ relative: path }) => path === entry.path);
    if (!file || digest(await readFile(file.absolute)) !== entry.sha256.toLowerCase()) {
      throw new Error(`${artifactDirectory} artifact hash mismatch: ${entry.path}`);
    }
  }
  const sourceFilePaths = files.filter(({ relative: path }) => path !== "ARTIFACTS.sha256").map(({ relative: path }) => path);
  if (manifestPaths.size !== sourceFilePaths.length || sourceFilePaths.some((path) => !manifestPaths.has(path))) {
    throw new Error(`${artifactDirectory} artifact manifest does not cover the complete artifact directory`);
  }
  const extensions = descriptor.extensions ?? [descriptor.extension];
  const nativePackages = files.filter(({ relative: path }) => path.startsWith("packages/") && /\.(exe|dmg|appimage|deb)$/i.test(path));
  if (nativePackages.some(({ relative: path }) => !extensions.some((extension) => path.toLowerCase().endsWith(extension)))) throw new Error(`${artifactDirectory} contains an unexpected native package`);
  for (const extension of extensions) {
    const packages = files.filter(({ relative: path }) => path.startsWith("packages/") && path.toLowerCase().endsWith(extension));
    if (packages.length !== 1) throw new Error(`${artifactDirectory} must contain exactly one ${extension} package`);
    const packageName = publicPackageName(descriptor, extension);
    await cp(packages[0].absolute, resolve(outputRoot, packageName));
    summaries.push({
      artifact_directory: artifactDirectory,
      platform: descriptor.platform,
      architecture: descriptor.architecture,
      source_revision: metadata.sourceRevision,
      signing: metadata.signing,
      package: packageName,
      package_sha256: digest(await readFile(resolve(outputRoot, packageName))),
    });
  }
}

await writeFile(resolve(inputRoot, "SBOM.cdx.json"), JSON.stringify(mergeSbomInventories(sbomInventories), null, 2) + "\n", "utf8");
await writeFile(resolve(inputRoot, "THIRD_PARTY_NOTICES.md"), mergeThirdPartyNotices(noticeInventories), "utf8");

const downloadBase = previewTag
  ? `https://github.com/hoops-mccann-dev/HOI4-Mod-Setup/releases/download/${encodeURIComponent(previewTag)}`
  : null;
// Public install order: Windows first, then macOS (Apple silicon, Intel), then Linux (AppImage, Debian).
const installRank = (summary) => (summary.platform === "windows" ? 0 : summary.platform === "macos" ? (summary.architecture === "ARM64" ? 1 : 2) : summary.package.endsWith(".deb") ? 4 : 3);
const downloadBullets = [...summaries].sort((left, right) => installRank(left) - installRank(right)).map((summary) => {
  const label = summary.platform === "windows"
    ? "Windows"
    : summary.platform === "linux" ? (summary.package.endsWith(".deb") ? "Linux x64 (Debian/Ubuntu)" : "Linux x64 (AppImage)")
      : summary.architecture === "ARM64" ? "Mac (Apple silicon)" : "Mac (Intel)";
  const packageLink = downloadBase ? `[${summary.package}](${downloadBase}/${encodeURIComponent(summary.package)})` : `\`${summary.package}\``;
  return `- ${label}: ${packageLink}`;
});
await writeFile(resolve(outputRoot, "PREVIEW_RELEASE_NOTES.md"), [
  `# HOI4 Agentic Setup ${previewTag}`,
  "",
  "Download the installer for your computer:",
  "",
  ...downloadBullets,
  "",
  "Windows uses the `.exe` installer. On macOS, open the `.dmg` and move the app to Applications. On Linux x64, make the `.AppImage` executable and run it, or install the `.deb` with your Debian/Ubuntu package manager.",
  "",
  "Development previews are unsigned inspection builds; stable releases use the verified signing and updater publication gates.",
  "",
  "Windows and macOS warn about an unknown publisher the first time. On Windows, click **More info**, then **Run anyway**. On macOS, open **System Settings**, then **Privacy & Security**, and click **Open Anyway**. The [step-by-step guide](https://github.com/hoops-mccann-dev/HOI4-Mod-Setup/blob/main/docs/RUN_ANYWAY.md) has the details.",
  "",
  "The source is public under the Apache License 2.0: <https://github.com/hoops-mccann-dev/HOI4-Mod-Setup>.",
].join("\n") + "\n", "utf8");

console.log(`Prepared ${summaries.length} user-facing installers for ${expected.size} platform targets.`);
