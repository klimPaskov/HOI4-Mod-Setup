import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { checkBundledLicenses } from "./check_bundled_licenses.mjs";

const root = resolve(import.meta.dirname, "..");

test("a macOS app bundle passes only with the licence texts in its Resources", async () => {
  const bundle = await mkdtemp(join(tmpdir(), "licences-check-"));
  try {
    const resources = join(bundle, "macos", "HOI4 Agentic Setup.app", "Contents", "Resources");
    await mkdir(resources, { recursive: true });
    await assert.rejects(checkBundledLicenses(bundle, bundle), /has no Contents\/Resources\/THIRD_PARTY_LICENSES\.txt/);
    await writeFile(join(resources, "THIRD_PARTY_LICENSES.txt"), "texts");
    assert.equal((await checkBundledLicenses(bundle, bundle)).length, 1);
  } finally {
    await rm(bundle, { recursive: true, force: true });
  }
});

test("a build with no installer fails instead of passing silently", async () => {
  const bundle = await mkdtemp(join(tmpdir(), "licences-check-"));
  try {
    await assert.rejects(checkBundledLicenses(bundle, bundle), /no installer found/);
  } finally {
    await rm(bundle, { recursive: true, force: true });
  }
});

test("the Tauri bundle maps the committed licence texts into every installer", async () => {
  const config = JSON.parse(await readFile(join(root, "src-tauri", "tauri.conf.json"), "utf8"));
  assert.equal(config.bundle.resources["resources/THIRD_PARTY_LICENSES.txt"], "THIRD_PARTY_LICENSES.txt");
  const texts = await readFile(join(root, "src-tauri", "resources", "THIRD_PARTY_LICENSES.txt"), "utf8");
  assert.match(texts, /^HOI4 Agentic Setup: third-party software/);
  for (const name of ["react ", "tauri ", "serde "]) assert.ok(texts.includes(`\n${name}`), `${name.trim()} is listed`);
});
