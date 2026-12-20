import { cleanup, render, screen, within } from "@testing-library/react";
import css from "./site-footer.generated.css?raw";
import { afterEach, describe, expect, it } from "vitest";
import { SiteFooter } from "./parts/SiteFooter";

afterEach(cleanup);

describe("the website footer (generated from the site source)", () => {
  it("has the site's footer links, absolute, and the legal lines without the site's build date", () => {
    const { container } = render(<SiteFooter />);
    const footer = container.querySelector("footer.hf-site-footer") as HTMLElement;
    expect(footer).not.toBeNull();
    expect(within(footer).getByRole("link", { name: "HOI4 Factory" }).getAttribute("href")).toBe("https://hoi4factory.app/");
    const links = [...within(screen.getByRole("navigation", { name: "Footer" })).getAllByRole("link")].map((a) => [a.textContent, a.getAttribute("href")]);
    const names = links.map(([name]) => name);
    // The site's grouped footer: every product, docs, community, referral and contact link.
    for (const name of ["Tools", "Downloads", "Browser edition", "Docs", "HOI4 Agentic Setup", "Community", "Discord (opens in a new tab)", "Tripo, referral link (opens in a new tab)", "support@hoi4factory.app", "Report a problem (opens in a new tab)", "Sign in"]) expect(names).toContain(name);
    expect(names.length).toBeGreaterThanOrEqual(25);
    for (const a of container.querySelectorAll("a")) expect(a.getAttribute("href")).toMatch(/^(https:\/\/|mailto:)/);
    // Sign in opens the web edition's Account dialog; links that leave open a new tab.
    expect(container.querySelector("a[data-signin]")?.textContent).toBe("Sign in");
    for (const a of container.querySelectorAll('a[href^="https://discord.gg"]')) expect(a.getAttribute("target")).toBe("_blank");
    expect(footer.textContent).toContain("trademark of Paradox Interactive");
    expect(footer.textContent).not.toMatch(/\{\{|Updated \d/);
    expect(container.querySelector("[style]")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("src")).toMatch(/^data:image\/png/);
  });

  it("scopes every style rule under the footer, fits the content column and sets no text under 12px", () => {
    const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = [...body.matchAll(/(?:^|[}\n])\s*([^{}@\n][^{}]*)\{/g)].map((m) => m[1].trim()).filter(Boolean);
    expect(selectors.length).toBeGreaterThan(10);
    for (const list of selectors) for (const s of list.split(",")) expect(s.trim().startsWith("footer.hf-site-footer")).toBe(true);
    for (const m of body.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(12);
    for (const m of body.matchAll(/--fs-[\w-]+:\s*(\d+(?:\.\d+)?)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(12);
    expect(body).toMatch(/footer\.hf-site-footer \{ width: 100%; max-width: var\(--content-max, 920px\)/);
  });
});
