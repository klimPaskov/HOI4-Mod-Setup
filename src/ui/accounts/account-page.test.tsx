// The account page has the website's four sections, in its order and with its wording
// (ACCOUNT-FIELDS.md). These tests cover what the page added on top of the older one.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountController, MemorySessionStore } from "../../accounts/session";
import { ServerConfig } from "../../accounts/config";
import { MemorySyncStore, SyncEngine } from "../../accounts/sync";
import { Account, AccountEntry, AccountsProvider } from ".";

afterEach(cleanup);

type Handler = (url: string, init: RequestInit) => Response | Promise<Response> | undefined;
const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status });
const base = { id: "acc-7", email: "mira@example.test", email_verified: true, display_name: "Mira Stone", created_at: "2026-11-02T10:00:00Z" };
const project = { id: "iron_dawn", name: "Iron Dawn", mod_folder: "iron_dawn", git_remote: null, config: {}, preferences: {}, version: 2, updated_at: "2026-12-18T09:00:00Z" };

async function mount(handler: Handler, ui: React.ReactElement, account: Record<string, unknown> = base) {
  const store = new MemorySessionStore();
  await store.saveToken("tok");
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    const own = await handler(url, init);
    if (own) return own;
    if (url.endsWith("/auth/me")) return json(200, { account });
    if (url.endsWith("/account/sessions")) return json(200, { sessions: [
      { id: "s1", created_at: "2026-12-01T10:00:00Z", last_seen_at: "2026-12-19T10:00:00Z", user_agent: "This PC", current: true },
      { id: "s2", created_at: "2026-11-20T10:00:00Z", last_seen_at: "2026-12-18T10:00:00Z", user_agent: "Old laptop", current: false },
    ] });
    if (url.endsWith("/sync/projects")) return json(200, { projects: [project] });
    if (url.endsWith("/sync/preferences")) return json(200, init.method === "PUT" ? { preferences: JSON.parse(init.body as string).preferences, version: 3 } : { preferences: { assistant: "openrouter", theme: "kept" }, version: 2 });
    return json(204, null);
  });
  const controller = new AccountController({ store, config: new ServerConfig("https://accounts.example.test"), fetchImpl: fetchImpl as never });
  const sync = new SyncEngine({ client: controller.client, store: new MemorySyncStore(), isSignedIn: () => controller.state.status === "signed-in" });
  await controller.start();
  await sync.init();
  render(<AccountsProvider controller={controller} sync={sync}>{ui}</AccountsProvider>);
  const calls = (end: string) => fetchImpl.mock.calls.filter(([url]) => String(url).endsWith(end));
  return { controller, sync, fetchImpl, calls };
}

const options = [{ id: "openrouter", label: "OpenRouter" }, { id: "claude", label: "Claude API key" }];

describe("Account page sections", () => {
  it("has the site's four sections in its order, with a link to each", async () => {
    await mount(() => undefined, <Account />);
    const headings = (await screen.findAllByRole("heading", { level: 2 })).map((heading) => heading.textContent);
    expect(headings).toEqual(["Profile", "Settings", "Security", "Your data"]);
    const nav = within(screen.getByRole("navigation", { name: "Account sections" }));
    expect(nav.getAllByRole("link").map((link) => link.textContent)).toEqual(["Profile", "Settings", "Security", "Your data"]);
    fireEvent.click(nav.getByRole("link", { name: "Security" }));
    expect(screen.getByRole("heading", { name: "Security" })).toHaveFocus();
    expect(screen.getByText("Member since November 2, 2026")).toBeInTheDocument();
    expect(screen.getByText("Verified")).toBeInTheDocument();
  });

  it("sends the verification link again, and says plainly when the limit is reached", async () => {
    let answer = json(202, { sent: true, already_verified: false });
    const { calls } = await mount((url) => url.endsWith("/auth/resend-verification") ? answer : undefined, <Account />, { ...base, email_verified: false });
    expect(await screen.findByText("Not verified")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send the link again" }));
    expect(await screen.findByText("Verification email sent. Check your inbox.")).toBeInTheDocument();
    answer = json(429, { error: { code: "rate_limited", message: "Too many requests." } });
    fireEvent.click(screen.getByRole("button", { name: "Send the link again" }));
    expect(await screen.findByText("Too many emails in a short time. Wait a few minutes and try again.")).toBeInTheDocument();
    expect(calls("/auth/resend-verification")).toHaveLength(2);
  });

  it("saves the synced Setup assistant and keeps every other key", async () => {
    const { calls, sync } = await mount(() => undefined, <Account assistantOptions={options} />);
    await act(async () => { await sync.sync(); });
    const select = await screen.findByLabelText("Setup assistant");
    // The account's stored value shows once the sync has read it.
    await waitFor(() => expect(select).toHaveValue("openrouter"));
    const save = screen.getByRole("button", { name: "Save settings" });
    expect(save).toBeDisabled();
    fireEvent.change(select, { target: { value: "claude" } });
    fireEvent.click(save);
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    const put = calls("/sync/preferences").find(([, init]) => (init as RequestInit).method === "PUT");
    expect(JSON.parse((put![1] as RequestInit).body as string).preferences).toEqual({ assistant: "claude", theme: "kept" });
  });

  it("points the desktop app to Manage for usage sharing, and the web edition to the desktop app and the tools", async () => {
    const open = vi.fn();
    await mount(() => undefined, <Account edition="desktop" onOpenManage={open} />);
    expect(await screen.findByText(/Usage sharing is set per computer in Setup's Manage area/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go to Manage" }));
    expect(open).toHaveBeenCalled();
    cleanup();
    await mount(() => undefined, <Account edition="web" />);
    expect(await screen.findByText(/The desktop app and the tools ask for them/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Go to Manage" })).toBeNull();
  });

  it("signs out everywhere with the API's route", async () => {
    const out = vi.fn();
    const { controller, calls } = await mount(() => undefined, <Account onSignedOut={out} />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign out everywhere" }));
    await waitFor(() => expect(out).toHaveBeenCalled());
    expect(calls("/auth/signout-all")).toHaveLength(1);
    expect(controller.state.status).toBe("signed-out");
  });

  it("lists the synced projects with their mod folder and last change", async () => {
    await mount(() => undefined, <Account />);
    const list = within((await screen.findByText("Iron Dawn")).closest("ul")!);
    expect(list.getByText(/^iron_dawn\. Synced /)).toBeInTheDocument();
  });

  it("says when no project is synced yet", async () => {
    await mount((url) => url.endsWith("/sync/projects") ? json(200, { projects: [] }) : undefined, <Account />);
    expect(await screen.findByText(/^No projects synced yet\./)).toBeInTheDocument();
  });

  it("has no password form for an account that signs in with GitHub", async () => {
    await mount(() => undefined, <Account />, { ...base, has_password: false, github_linked: true });
    expect(await screen.findByText("You sign in with GitHub, so this account has no password.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Current password")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    const form = within(screen.getByRole("form", { name: "Delete account" }));
    expect(form.queryByLabelText("Password")).toBeNull();
  });

  it("offline: every action that needs the server waits and says why, and this device can still sign out", async () => {
    await mount((url) => url.endsWith("/auth/me") ? undefined : Promise.reject(new TypeError("offline")), <Account />);
    expect(await screen.findByText(/will sync when you're back online\.$/)).toBeInTheDocument();
    for (const name of ["Edit display name", "Change password", "Sign out everywhere", "Download my data", "Delete my account"]) {
      const button = screen.getByRole("button", { name });
      expect(button, name).toBeDisabled();
      expect(button, name).toHaveAccessibleDescription("Needs a connection.");
    }
    expect(screen.getByRole("button", { name: /^Sign out .*, this device$/ })).toBeEnabled();
    // The projects list falls back to this computer's copy.
    expect(screen.getByText("Offline. This list is this computer's copy.")).toBeInTheDocument();
  });
});

describe("rail Account entry", () => {
  it("shows the avatar and the display name, with the email address on hover", async () => {
    await mount(() => undefined, <AccountEntry />, { ...base, avatar_color: "teal" });
    const entry = await screen.findByRole("button", { name: "Mira Stone" });
    expect(entry).toHaveAttribute("title", base.email);
    expect(entry.querySelector(".account-avatar")).toHaveAttribute("data-color", "teal");
  });

  it("shows the first part of the email address when no display name is set", async () => {
    await mount(() => undefined, <AccountEntry />, { ...base, display_name: "" });
    expect(await screen.findByRole("button", { name: "mira" })).toBeInTheDocument();
  });
});
