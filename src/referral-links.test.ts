import { describe, expect, it } from "vitest";

// Every Tripo, RunPod and Meshy link a reader can open as a new user is the
// maintainer's referral link. Pages that only work for a signed-in user
// (RunPod's key and billing pages), documentation and API addresses are not
// sign-up pages and may stay plain.
const TRIPO_REFERRAL = "invite_code=WZ7AIS";
const RUNPOD_REFERRAL = "ref=9t44ghaf";
const MESHY_REFERRAL = "utm_content=PDYWQV";
const MESHY_REFERRAL_URL = "https://www.meshy.ai/?utm_source=meshy&utm_medium=referral-program&utm_content=PDYWQV&share_type=invite-friends";

// Everything a reader can meet: the README, the guides, the app and the Rust
// sources (their link lists included). Test code may name a plain link to refuse it.
const SOURCES = import.meta.glob(
  [
    "/README.md",
    "/docs/**/*.md",
    "/src/**/*.{ts,tsx,json}",
    "/src-tauri/src/**/*.rs",
    "/crates/*/src/**/*.rs",
    "!/src/**/*.test.{ts,tsx}",
    "!/src-tauri/src/**/*_tests.rs",
    "!/crates/*/src/**/*_tests.rs",
  ],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

function shippedText(path: string, text: string): string {
  return path.endsWith(".rs") ? text.split("#[cfg(test)]")[0] : text;
}

export function plainReferralLinks(text: string): string[] {
  const links = text.match(/https?:\/\/[^\s)"'`<>\]]*(?:tripo3d\.ai|tripo\.ai|runpod\.io|meshy\.ai)[^\s)"'`<>\]]*/g) ?? [];
  return links.filter((link) => {
    const url = new URL(link.replace(/[\\.,;]+$/, ""));
    if (/(^|\.)tripo3d\.ai$|(^|\.)tripo\.ai$/.test(url.hostname)) {
      // The MCP and API servers are addresses, not pages.
      if (/^(msapi|api|platform)\./.test(url.hostname)) return false;
      return !url.search.includes(TRIPO_REFERRAL);
    }
    if (/(^|\.)meshy\.ai$/.test(url.hostname)) {
      // The API server and the documentation are addresses, not sign-up pages.
      if (/^(api|docs)\./.test(url.hostname)) return false;
      return !url.search.includes(MESHY_REFERRAL);
    }
    if (url.hostname === "docs.runpod.io") return false;
    if (url.hostname === "console.runpod.io" && ["/user/credentials", "/user/billing"].includes(url.pathname)) return false;
    return !url.search.includes(RUNPOD_REFERRAL);
  });
}

describe("referral links", () => {
  it("flags a plain Tripo, RunPod or Meshy home or sign-up page and passes the referral links", () => {
    expect(plainReferralLinks("see https://www.meshy.ai/ and https://meshy.ai/pricing")).toHaveLength(2);
    expect(plainReferralLinks(`${MESHY_REFERRAL_URL} https://api.meshy.ai https://docs.meshy.ai/x`)).toEqual([]);
    expect(plainReferralLinks("see https://www.tripo3d.ai/ and https://studio.tripo3d.ai/ and https://runpod.io/ and https://console.runpod.io/signup")).toHaveLength(4);
    expect(plainReferralLinks(`https://studio.tripo3d.ai/?${TRIPO_REFERRAL} https://runpod.io/?${RUNPOD_REFERRAL} https://msapi.tripo3d.ai/mcp https://docs.runpod.io/x https://console.runpod.io/user/billing`)).toEqual([]);
  });

  it("finds no plain Tripo, RunPod or Meshy sign-up link in any text, guide or link list", () => {
    expect(Object.keys(SOURCES)).toContain("/README.md");
    expect(Object.keys(SOURCES).some((path) => path.startsWith("/src-tauri/src/"))).toBe(true);
    const found = Object.entries(SOURCES).flatMap(([path, text]) => plainReferralLinks(shippedText(path, text)).map((link) => `${path}: ${link}`));
    expect(found).toEqual([]);
  }, 120_000);
});
