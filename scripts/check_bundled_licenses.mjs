import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";

// Fails unless every installer the Tauri build produced carries THIRD_PARTY_LICENSES.txt.
// Each format is opened with its own tool: dpkg-deb for .deb, the AppImage's own extractor,
// the .app inside the macOS bundle or its mounted .dmg, and 7-Zip for the NSIS installer.
const NAME = "THIRD_PARTY_LICENSES.txt";

function output(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, windowsHide: true, ...options });
  if (result.error) throw new Error(`${command} is needed to check the ${NAME} inside the installer: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed: ${result.stderr?.trim() || `exit ${result.status}`}`);
  return result.stdout;
}

async function files(directory, pattern) {
  if (!existsSync(directory)) return [];
  return (await readdir(directory)).filter((name) => pattern.test(name)).map((name) => join(directory, name));
}

async function search(directory, depth = 0) {
  if (depth > 8 || !existsSync(directory)) return false;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isFile() && entry.name === NAME) return true;
    if (entry.isDirectory() && await search(join(directory, entry.name), depth + 1)) return true;
  }
  return false;
}

export async function checkBundledLicenses(bundleRoot, scratch) {
  const checked = [];
  for (const deb of await files(join(bundleRoot, "deb"), /\.deb$/)) {
    if (!output("dpkg-deb", ["-c", deb]).includes(`/${NAME}`)) throw new Error(`${deb} has no ${NAME}`);
    checked.push(deb);
  }
  for (const image of await files(join(bundleRoot, "appimage"), /\.AppImage$/)) {
    // The extractor matches a pattern against the full path inside the image, so the whole image is extracted.
    output(image, ["--appimage-extract"], { cwd: scratch });
    if (!await search(resolve(scratch, "squashfs-root"))) throw new Error(`${image} has no ${NAME}`);
    checked.push(image);
  }
  for (const app of await files(join(bundleRoot, "macos"), /\.app$/)) {
    if (!existsSync(join(app, "Contents", "Resources", NAME))) throw new Error(`${app} has no Contents/Resources/${NAME}`);
    checked.push(app);
  }
  // Tauri removes the .app once the .dmg is built, so the disk image is mounted read-only and searched.
  for (const [index, image] of (await files(join(bundleRoot, "dmg"), /\.dmg$/)).entries()) {
    const mountPoint = resolve(scratch, `dmg-${index}`);
    output("hdiutil", ["attach", "-nobrowse", "-readonly", "-noautoopen", "-mountpoint", mountPoint, image]);
    try {
      const apps = (await readdir(mountPoint)).filter((name) => name.endsWith(".app"));
      if (!apps.some((name) => existsSync(join(mountPoint, name, "Contents", "Resources", NAME)))) throw new Error(`${image} has no .app with Contents/Resources/${NAME}`);
    } finally {
      output("hdiutil", ["detach", mountPoint, "-force"]);
    }
    checked.push(image);
  }
  for (const installer of await files(join(bundleRoot, "nsis"), /\.exe$/i)) {
    const sevenZip = process.env.SEVEN_ZIP ?? "7z";
    if (!output(sevenZip, ["l", installer]).includes(NAME)) throw new Error(`${installer} has no ${NAME}`);
    checked.push(installer);
  }
  if (!checked.length) throw new Error(`no installer found under ${bundleRoot} to check for ${NAME}`);
  return checked;
}
