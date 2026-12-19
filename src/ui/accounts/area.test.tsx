import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountController, MemorySessionStore } from "../../accounts/session";
import { ServerConfig } from "../../accounts/config";
import { MemorySyncStore, SyncEngine } from "../../accounts/sync";
import type { ProjectDraft } from "../../accounts/client";
import { AccountEntry, AccountsHost, AccountsProvider, useAccountSync } from ".";

afterEach(cleanup);

const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status });
const account = { id: "a", email: "me@example.test", email_verified: true };
const draft: ProjectDraft = { id: "iron_dawn", name: "Iron Dawn", mod_folder: "iron_dawn", git_remote: null, config: {}, preferences: {} };

async function services(signedIn: boolean, handler: (url: string, init: RequestInit) => Response = (url) => url.endsWith("/auth/me") ? json(200, { account }) : json(200, { projects: [], preferences: {}, version: 1 })) {
  const store = new MemorySessionStore();
  if (signedIn) await store.saveToken("tok");
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => handler(url, init));
  const controller = new AccountController({ store, config: new ServerConfig("https://accounts.example.test"), fetchImpl: fetchImpl as never });
  const sync = new SyncEngine({ client: controller.client, store: new MemorySyncStore(), isSignedIn: () => controller.state.status === "signed-in" });
  await controller.start();
  await sync.init();
  return { controller, sync, fetchImpl };
}

describe("AccountEntry", () => {
  it("shows nothing where no account services are mounted, so signed-out use is unchanged", () => {
    const { container } = render(<AccountEntry />);
    expect(container).toBeEmptyDOMElement();
  });

  it("opens the sign-in screen in a labelled dialog and closes on Escape, giving focus back", async () => {
    const { controller, sync } = await services(false);
    render(<AccountsProvider controller={controller} sync={sync}><AccountEntry /></AccountsProvider>);
    const entry = screen.getByRole("button", { name: "Account" });
    fireEvent.click(entry);
    const dialog = screen.getByRole("dialog", { name: "Account" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create an account" }));
    expect(screen.getByRole("heading", { name: "Create an account" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(entry).toHaveFocus());
  });

  it("names the signed-in account and adopts this device's drafts right after sign-in", async () => {
    const puts: string[] = [];
    const { controller, sync } = await services(false, (url, init) => {
      if (url.endsWith("/auth/signin")) return json(200, { account, session_token: "tok" });
      if (init.method === "PUT") { puts.push(url); return json(200, url.includes("/sync/projects/") ? { ...draft, version: 1 } : { preferences: {}, version: 1 }); }
      return json(200, { projects: [], preferences: {}, version: 0 });
    });
    const adopt = vi.spyOn(sync, "adoptLocal");
    render(<AccountsProvider controller={controller} sync={sync}><AccountEntry localData={() => ({ drafts: [draft], preferences: { assistant: "free" } })} /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "me@example.test" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(adopt).toHaveBeenCalledWith([draft], { assistant: "free" }));
    expect(await screen.findByRole("button", { name: "me@example.test" })).toBeInTheDocument();
    await waitFor(() => expect(puts.some((url) => url.endsWith("/sync/projects/iron_dawn"))).toBe(true));
  });
});

function Syncing(props: { draft: ProjectDraft | null; preferences: Record<string, unknown> }) {
  useAccountSync(props);
  return null;
}

describe("useAccountSync", () => {
  it("does nothing while signed out", async () => {
    const { controller, sync, fetchImpl } = await services(false);
    const setProject = vi.spyOn(sync, "setProject");
    render(<AccountsProvider controller={controller} sync={sync}><Syncing draft={draft} preferences={{ assistant: "free" }} /></AccountsProvider>);
    expect(setProject).not.toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(0);
  });

  it("syncs at start and sends the open project and the preferences while signed in", async () => {
    const { controller, sync } = await services(true);
    const run = vi.spyOn(sync, "sync");
    const setProject = vi.spyOn(sync, "setProject");
    const setPreferences = vi.spyOn(sync, "setPreferences");
    const view = render(<AccountsProvider controller={controller} sync={sync}><Syncing draft={draft} preferences={{ assistant: "free" }} /></AccountsProvider>);
    expect(run).toHaveBeenCalled();
    expect(setProject).toHaveBeenCalledWith(draft);
    expect(setPreferences).toHaveBeenCalledWith({ assistant: "free" });
    view.rerender(<AccountsProvider controller={controller} sync={sync}><Syncing draft={{ ...draft, name: "Iron Dawn 2" }} preferences={{ assistant: "free" }} /></AccountsProvider>);
    expect(setProject).toHaveBeenLastCalledWith({ ...draft, name: "Iron Dawn 2" });
    expect(setPreferences).toHaveBeenCalledTimes(1);
  });

  it("clears the synced copy when another account signs in", async () => {
    const { controller, sync } = await services(true, (url) => url.endsWith("/auth/signin") ? json(200, { account: { ...account, id: "b", email: "other@example.test" }, session_token: "tok2" }) : url.endsWith("/auth/me") ? json(200, { account }) : json(200, { projects: [], preferences: {}, version: 1 }));
    const reset = vi.spyOn(sync, "reset");
    render(<AccountsProvider controller={controller} sync={sync}><Syncing draft={null} preferences={{}} /></AccountsProvider>);
    await act(async () => { await controller.signIn("other@example.test", "secret"); });
    expect(reset).toHaveBeenCalled();
  });
});

describe("AccountsHost", () => {
  it("renders the app at once and keeps it working when the services cannot start", async () => {
    const create = vi.fn(async () => { throw new Error("storage blocked"); });
    render(<AccountsHost create={create}><p>The app</p><AccountEntry /></AccountsHost>);
    expect(screen.getByText("The app")).toBeInTheDocument();
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Account" })).not.toBeInTheDocument();
  });

  it("mounts the entry once the services are ready", async () => {
    const ready = await services(false);
    render(<AccountsHost create={async () => ready}><AccountEntry /></AccountsHost>);
    expect(await screen.findByRole("button", { name: "Account" })).toBeInTheDocument();
  });
});

describe("review fixes", () => {
  it("offers the server address on the desktop sign-in only, never in the web edition", async () => {
    const desktop = await services(false);
    const { unmount } = render(<AccountsProvider controller={desktop.controller} sync={desktop.sync}><AccountEntry edition="desktop" /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(screen.getAllByText("Server address").length).toBeGreaterThan(0);
    unmount();
    const web = await services(false);
    render(<AccountsProvider controller={web.controller} sync={web.sync}><AccountEntry /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(screen.queryAllByText("Server address")).toHaveLength(0);
  });

  it("shows the password rule before submit and stops a short password without a request", async () => {
    const { controller, sync, fetchImpl } = await services(false);
    render(<AccountsProvider controller={controller} sync={sync}><AccountEntry /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(screen.getByLabelText("Email address")).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Create an account" }));
    // The new screen starts on its first field, as sign-in does.
    await waitFor(() => expect(screen.getByLabelText("Email address")).toHaveFocus());
    expect(screen.getByText("Use at least 10 characters.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "new@example.test" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "short" } });
    const calls = fetchImpl.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    // The problem sits under the password field, which turns red, and replaces the rule instead of repeating it.
    expect(await screen.findByText("This password is too short. Use at least 10 characters.")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("This password is too short. Use at least 10 characters.");
    expect(screen.queryByText("Use at least 10 characters.")).toBeNull();
    expect(fetchImpl.mock.calls.length).toBe(calls);
  });

  it("keeps Change password enabled, with one Show password box that says what is missing", async () => {
    const { controller, sync } = await services(true, (url) => url.endsWith("/auth/me") ? json(200, { account }) : url.endsWith("/account/sessions") ? json(200, { sessions: [] }) : json(200, { projects: [], preferences: {}, version: 1 }));
    render(<AccountsProvider controller={controller} sync={sync}><AccountEntry /></AccountsProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "me@example.test" }));
    const group = within(screen.getByRole("region", { name: "Change password" }));
    expect(group.getAllByLabelText("Show password")).toHaveLength(1);
    const button = group.getByRole("button", { name: "Change password" });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(await screen.findByText("Fill in your current password and the new password twice.")).toBeInTheDocument();
    fireEvent.click(group.getByLabelText("Show password"));
    expect(screen.getByLabelText("Current password")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("Type the new password again")).toHaveAttribute("type", "text");
  });
});

describe("the rail entry at rest", () => {
  it("never takes the focus on the first render, so it shows no focus ring until someone tabs to it", async () => {
    const { controller, sync } = await services(false);
    render(<AccountsProvider controller={controller} sync={sync}><AccountEntry /></AccountsProvider>);
    expect(screen.getByRole("button", { name: "Account" })).not.toHaveFocus();
  });
});
