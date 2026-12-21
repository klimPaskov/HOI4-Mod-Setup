import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import css from "./site-header.generated.css?raw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountController, MemorySessionStore } from "../accounts/session";
import { ServerConfig } from "../accounts/config";
import { MemorySyncStore, SyncEngine } from "../accounts/sync";
import { AccountsProvider } from "../ui/accounts";
import { AccountEntry } from "../ui/accounts/AccountArea";
import { SiteBar } from "./parts/SiteBar";

afterEach(cleanup);

const SITE = "https://hoi4factory.app";

describe("the website header (generated from the site source)", () => {
  it("has the site's links in order, absolute, with no link marked current (the web edition is its own place)", () => {
    render(<SiteBar onSignIn={() => undefined} />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    const links = [...nav.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("aria-current")]);
    expect(links).toEqual([
      ["Tools", `${SITE}/tools`, null],
      ["Get started", `${SITE}/get-started`, null],
      ["Docs", "https://docs.hoi4factory.app/", null],
      ["Tutorials", `${SITE}/tutorials`, null],
      ["Community", `${SITE}/community`, null],
    ]);
    expect(screen.getByRole("link", { name: "HOI4 Factory" }).getAttribute("href")).toBe(`${SITE}/`);
    expect(screen.getAllByRole("link", { name: "Sign in", hidden: true })[0].getAttribute("href")).toBe(`${SITE}/signin`);
    expect(screen.getByRole("link", { name: "Download" }).getAttribute("href")).toBe(`${SITE}/downloads`);
  });

  it("has the phone menu with the same links plus Sign in and Download, and no relative or inline-styled markup", () => {
    const { container } = render(<SiteBar onSignIn={() => undefined} />);
    const menu = [...container.querySelectorAll("details.menu li a")].map((a) => a.textContent);
    expect(menu).toEqual(["Join the Discord", "Tools", "Get started", "Docs", "Tutorials", "Community", "Sign in", "Download"]);
    for (const a of container.querySelectorAll("a")) expect(a.getAttribute("href")).toMatch(/^https:\/\//);
    expect(container.querySelector("[style]")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("src")).toMatch(/^data:image\/png/);
  });

  it("opens the Account dialog on Sign in instead of leaving the page, and closes the phone menu", () => {
    const onSignIn = vi.fn();
    const { container } = render(<SiteBar onSignIn={onSignIn} />);
    const details = container.querySelector("details.menu") as HTMLDetailsElement;
    details.open = true;
    const menuLink = details.querySelector("a[data-signin]") as HTMLElement;
    expect(fireEvent.click(menuLink)).toBe(false);
    expect(onSignIn).toHaveBeenCalledTimes(1);
    expect(details.open).toBe(false);
    fireEvent.click(container.querySelector(".hactions > a.signin") as HTMLElement);
    expect(onSignIn).toHaveBeenCalledTimes(2);
    // Other links navigate normally.
    expect(fireEvent.click(screen.getByRole("link", { name: "Download" }))).toBe(true);
  });

  it("scopes every style rule under the header and sets no text under 12px", () => {
    const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = [...body.matchAll(/(?:^|[}\n])\s*([^{}@\n][^{}]*)\{/g)].map((m) => m[1].trim()).filter(Boolean);
    expect(selectors.length).toBeGreaterThan(20);
    for (const list of selectors) for (const s of list.split(",")) expect(s.trim().startsWith("header.hf-site")).toBe(true);
    for (const m of body.matchAll(/font-size:\s*(\d+)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(12);
    expect(body).toMatch(/focus-visible/);
  });
});

describe("AccountEntry openRequest", () => {
  it("opens the dialog when a new request arrives", async () => {
    const controller = new AccountController({ store: new MemorySessionStore(), config: new ServerConfig("https://accounts.example.test"), fetchImpl: vi.fn(async () => new Response("{}", { status: 401 })) as never });
    const sync = new SyncEngine({ client: controller.client, store: new MemorySyncStore(), isSignedIn: () => false });
    const view = (n: number) => <AccountsProvider controller={controller} sync={sync}><AccountEntry openRequest={n} localData={() => ({ drafts: [], preferences: {} })} /></AccountsProvider>;
    const { rerender } = render(view(0));
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(view(1));
    expect(await screen.findByRole("dialog", { name: "Account" })).toBeTruthy();
  });
});
