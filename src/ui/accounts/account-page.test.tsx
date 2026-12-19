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
  it("has the sections in the settings window's order, with a rail link to each", async () => {
    await mount(() => undefined, <Account />);
    const headings = (await screen.findAllByRole("heading", { level: 2 })).map((heading) => heading.textContent);
    expect(headings).toEqual(["Profile", "Setup defaults", "Security", "Your data"]);
    const nav = within(screen.getByRole("navigation", { name: "Account sections" }));
    expect(nav.getAllByRole("link").map((link) => link.textContent)).toEqual(["Profile", "Setup defaults", "Security", "Your data"]);
    fireEvent.click(nav.getByRole("link", { name: "Security" }));
    expect(screen.getByRole("heading", { name: "Security" })).toHaveFocus();
    expect(nav.getByRole("link", { name: "Security" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByText("Verified")).toBeInTheDocument();
  });

  it("the desktop app adds one This computer section, with the open mod's settings in it", async () => {
    const open = vi.fn();
    await mount(() => undefined, <Account edition="desktop" onOpenManage={open} thisComputer={<p>usage switch</p>} />);
    const headings = (await screen.findAllByRole("heading", { level: 2 })).map((heading) => heading.textContent);
    expect(headings).toEqual(["Profile", "Setup defaults", "This computer", "Security", "Your data"]);
    expect(screen.getByRole("heading", { level: 3, name: "This mod" })).toBeInTheDocument();
    expect(screen.getByText("usage switch")).toBeInTheDocument();
    // No mod is open in Manage: the section says so and offers the way there.
    expect(screen.getByText("Open a mod in Manage to change the settings of that mod.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go to Manage" }));
    expect(open).toHaveBeenCalled();
    cleanup();
    await mount(() => undefined, <Account edition="web" />);
    expect(await screen.findByText(/The desktop app and the tools ask for them/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "This computer" })).toBeNull();
  });

  it("saves one Setup default with a per-key PATCH, says so at the field, and undoes it", async () => {
    let stored: Record<string, unknown> = { assistant: "openrouter", theme: "kept" };
    const { calls, sync } = await mount((url, init) => {
      if (!url.endsWith("/sync/preferences") || init.method !== "PATCH") return undefined;
      const body = JSON.parse(init.body as string) as { set: Record<string, unknown>; remove: string[] };
      stored = { ...stored, ...body.set };
      for (const key of body.remove) delete stored[key];
      return json(200, { preferences: stored, version: 9 });
    }, <Account assistantOptions={options} setupDefaults={[{ key: "git_mode", options: [{ id: "initialize", label: "Start a new repository" }, { id: "skip", label: "Skip Git" }] }]} />);
    await act(async () => { await sync.sync(); });
    const select = await screen.findByLabelText("Setup assistant");
    await waitFor(() => expect(select).toHaveValue("openrouter"));
    fireEvent.change(select, { target: { value: "claude" } });
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    const patches = calls("/sync/preferences").filter(([, init]) => (init as RequestInit).method === "PATCH").map(([, init]) => JSON.parse((init as RequestInit).body as string));
    expect(patches).toEqual([{ set: { assistant: "claude" }, remove: [] }]);
    expect(stored).toEqual({ assistant: "claude", theme: "kept" });
    expect(select).toHaveAccessibleDescription(/Saved/);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(stored.assistant).toBe("openrouter"));
    expect(await screen.findByText("Undone")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Git"), { target: { value: "" } });
    await waitFor(() => expect(calls("/sync/preferences").filter(([, init]) => (init as RequestInit).method === "PATCH")).toHaveLength(3));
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
    await mount(() => undefined, <AccountEntry />);
    const entry = await screen.findByRole("button", { name: "Mira Stone" });
    expect(entry).toHaveAttribute("title", base.email);
    expect(entry.querySelector(".account-avatar")).toHaveTextContent(/^M$/);
  });

  it("shows the first part of the email address when no display name is set", async () => {
    await mount(() => undefined, <AccountEntry />, { ...base, display_name: "" });
    expect(await screen.findByRole("button", { name: "mira" })).toBeInTheDocument();
  });
});

describe("profile picture", () => {
  it("crops a square from the middle at zoom 1, and moves it with the position", async () => {
    const { cropSquare } = await import("./ProfilePicture");
    expect(cropSquare(400, 200, { zoom: 1, x: 50, y: 50 })).toEqual({ sx: 100, sy: 0, size: 200 });
    expect(cropSquare(400, 200, { zoom: 2, x: 0, y: 100 })).toEqual({ sx: 0, sy: 100, size: 100 });
  });

  it("sends the raw bytes to PUT /account/picture and shows the picture, read with the token, wherever the avatar shows", async () => {
    const created = vi.fn(() => "blob:picture-3");
    const original = URL.createObjectURL;
    URL.createObjectURL = created as never;
    try {
      const { controller, fetchImpl } = await mount((url, init) => {
        if (url.endsWith("/account/picture") && init.method === "PUT") return json(200, { picture_version: 3 });
        if (url.includes("/account/picture?v=3")) return new Response(new Blob(["png"], { type: "image/png" }), { status: 200 });
        return undefined;
      }, <AccountEntry />);
      await screen.findByRole("button", { name: "Mira Stone" });
      const picture = new Blob(["webp"], { type: "image/webp" });
      await act(async () => { await controller.setPicture(picture); });
      const put = fetchImpl.mock.calls.find(([url, init]) => String(url).endsWith("/account/picture") && (init as RequestInit).method === "PUT")!;
      expect((put[1] as RequestInit).body).toBe(picture);
      expect(((put[1] as RequestInit).headers as Record<string, string>)["Content-Type"]).toBe("image/webp");
      const read = await waitFor(() => fetchImpl.mock.calls.find(([url]) => String(url).includes("/account/picture?v=3"))!);
      expect(((read[1] as RequestInit).headers as Record<string, string>).Authorization).toBe("Bearer tok");
      await waitFor(() => expect(document.querySelector(".account-entry .account-avatar img")).toHaveAttribute("src", "blob:picture-3"));
    } finally {
      URL.createObjectURL = original;
    }
  });

  it("says plainly when the picture route is not live yet, and keeps the controls", async () => {
    const { controller } = await mount((url) => url.endsWith("/account/picture") ? json(404, { error: { code: "not_found", message: "Not found." } }) : undefined, <Account />);
    await screen.findByRole("button", { name: "Add a profile picture" });
    const result = await controller.setPicture(new Blob(["x"], { type: "image/png" }));
    expect(result.ok).toBe(false);
    cleanup();
    await mount((url) => url.includes("/account/picture") ? json(404, { error: { code: "not_found", message: "Not found." } }) : undefined, <Account />, { ...base, picture_version: 2 });
    fireEvent.click(await screen.findByRole("button", { name: "Change profile picture" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove picture" }));
    expect(await screen.findByText("Profile pictures are not available yet. Try again later.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change profile picture" })).toBeEnabled();
  });
});
