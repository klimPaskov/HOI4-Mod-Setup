import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Every Tripo and RunPod link a reader can open as a new user is the
// maintainer's referral link. Pages that only work for a signed-in user
// (RunPod's key and billing pages), documentation and API addresses are not
// sign-up pages and may stay plain.
const TRIPO_REFERRAL = "invite_code=WZ7AIS";
const RUNPOD_REFERRAL = "ref=9t44ghaf";

const ROOT = join(__dirname, "..");
const SKIP_DIRS = new Set(["node_modules", "target", "dist", ".git", "evidence", "probes", "gen"]);
const SCANNED = /\.(md|ts|tsx|json|rs|html)$/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP_DIRS.has(name)) return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return SCANNED.test(name) ? [path] : [];
  });
}

/** Text a reader can meet. Test code may name a plain link to refuse it. */
function shippedText(path: string): string {
  const text = readFileSync(path, "utf8");
  if (/\.test\.tsx?$|_tests\.rs$|[\\/]tests[\\/]/.test(path)) return "";
  if (path.endsWith(".rs")) return text.split("#[cfg(test)]")[0];
  return text;
}

export function plainReferralLinks(text: string): string[] {
  const links = text.match(/https?:\/\/[^\s)"'`<>\]]*(?:tripo3d\.ai|tripo\.ai|runpod\.io)[^\s)"'`<>\]]*/g) ?? [];
  return links.filter((link) => {
    const url = new URL(link.replace(/[\\.,;]+$/, ""));
    if (/(^|\.)tripo3d\.ai$|(^|\.)tripo\.ai$/.test(url.hostname)) {
      // The MCP and API servers are addresses, not pages.
      if (/^(msapi|api|platform)\./.test(url.hostname)) return false;
      return !url.search.includes(TRIPO_REFERRAL);
    }
    if (url.hostname === "docs.runpod.io") return false;
    if (url.hostname === "console.runpod.io" && ["/user/credentials", "/user/billing"].includes(url.pathname)) return false;
    return !url.search.includes(RUNPOD_REFERRAL);
  });
}

describe("referral links", () => {
  it("flags a plain Tripo or RunPod home or sign-up page and passes the referral links", () => {
    expect(plainReferralLinks("see https://www.tripo3d.ai/ and https://studio.tripo3d.ai/ and https://runpod.io/ and https://console.runpod.io/signup")).toHaveLength(4);
    expect(plainReferralLinks(`https://studio.tripo3d.ai/?${TRIPO_REFERRAL} https://runpod.io/?${RUNPOD_REFERRAL} https://msapi.tripo3d.ai/mcp https://docs.runpod.io/x https://console.runpod.io/user/billing`)).toEqual([]);
  });

  it("finds no plain Tripo or RunPod sign-up link in any text, guide or link list", () => {
    const roots = ["README.md", "docs", "src", "src-tauri/src", "crates", "index.html"].map((path) => join(ROOT, path));
    const found = roots.flatMap((path) => (statSync(path, { throwIfNoEntry: false })?.isDirectory() ? files(path) : statSync(path, { throwIfNoEntry: false }) ? [path] : [])).flatMap((path) => plainReferralLinks(shippedText(path)).map((link) => `${relative(ROOT, path)}: ${link}`));
    expect(found).toEqual([]);
  }, 120_000);
});
