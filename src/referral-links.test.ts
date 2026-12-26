import { describe, expect, it } from "vitest";

// Every Tripo, RunPod and Meshy link a reader can open as a new user is the
// maintainer's referral link. Pages that only work for a signed-in user
// (RunPod's key and billing pages), documentation and API addresses are not
// sign-up pages and may stay plain.
const TRIPO_REFERRAL_URL = "https://studio.tripo3d.ai/?utm_source=creator_invite&utm_medium=linkcopy&utm_campaign=referral_landing_page&invite_code=WZ7AIS&uid=2251799817726814";
const RUNPOD_REFERRAL_URL = "https://runpod.io/?ref=9t44ghaf";
const MESHY_REFERRAL = "utm_content=PDYWQV";
const MESHY_REFERRAL_URL = "https://www.meshy.ai/?utm_source=meshy&utm_medium=referral-program&utm_content=PDYWQV&share_type=invite-friends";

// Everything a reader can meet: the README, the guides, the app and the Rust
// sources (their link lists included). Test code may name a plain link to refuse it.
const SOURCES = import.meta.glob(
  [
    "/README.md",
    "/docs/**/*.md",
    "/site/**/*.html",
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
    const address = link.replace(/&amp;/g, "&").replace(/[\\.,;]+$/, "");
    const url = new URL(address);
    if (/(^|\.)tripo3d\.ai$|(^|\.)tripo\.ai$/.test(url.hostname)) {
      // The MCP and API servers are addresses, not pages.
      if (/^(msapi|api|platform)\./.test(url.hostname)) return false;
      return address !== TRIPO_REFERRAL_URL;
    }
    if (/(^|\.)meshy\.ai$/.test(url.hostname)) {
      // The API server and the documentation are addresses, not sign-up pages.
      if (/^(api|docs)\./.test(url.hostname)) return false;
      return !url.search.includes(MESHY_REFERRAL);
    }
    if (url.hostname === "docs.runpod.io") return false;
    if (url.hostname === "console.runpod.io" && ["/user/credentials", "/user/billing"].includes(url.pathname)) return false;
    return address !== RUNPOD_REFERRAL_URL;
  });
}

describe("referral links", () => {
  it("flags a plain Tripo, RunPod or Meshy home or sign-up page and passes the referral links", () => {
    expect(plainReferralLinks("see https://www.meshy.ai/ and https://meshy.ai/pricing")).toHaveLength(2);
    expect(plainReferralLinks(`${MESHY_REFERRAL_URL} https://api.meshy.ai https://docs.meshy.ai/x`)).toEqual([]);
    expect(plainReferralLinks("https://studio.tripo3d.ai/?invite_code=WZ7AIS https://www.runpod.io/?ref=9t44ghaf")).toHaveLength(2);
    expect(plainReferralLinks("see https://www.tripo3d.ai/ and https://studio.tripo3d.ai/ and https://runpod.io/ and https://console.runpod.io/signup")).toHaveLength(4);
    expect(plainReferralLinks(`${TRIPO_REFERRAL_URL} ${RUNPOD_REFERRAL_URL}. https://msapi.tripo3d.ai/mcp https://docs.runpod.io/x https://console.runpod.io/user/billing`)).toEqual([]);
  });

  it("finds no plain Tripo, RunPod or Meshy sign-up link in any text, guide or link list", () => {
    expect(Object.keys(SOURCES)).toContain("/README.md");
    expect(Object.keys(SOURCES).some((path) => path.startsWith("/src-tauri/src/"))).toBe(true);
    const found = Object.entries(SOURCES).flatMap(([path, text]) => plainReferralLinks(shippedText(path, text)).map((link) => `${path}: ${link}`));
    expect(found).toEqual([]);
  }, 120_000);
});
