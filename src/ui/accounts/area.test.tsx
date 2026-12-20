import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountController, MemorySessionStore } from "../../accounts/session";
import { ServerConfig } from "../../accounts/config";
import { MemorySyncStore, SyncEngine } from "../../accounts/sync";
import type { ProjectDraft } from "../../accounts/client";
import { AccountEntry, AccountsHost, AccountsProvider, useAccountSync } from ".";
import accountsCss from "./accounts.css?raw";
import { ACCOUNT_COPY } from "./copy";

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
    expect(await screen.findByRole("button", { name: "me" })).toBeInTheDocument();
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

  it("syncs at start and sends the open project, but never the untouched default preferences, and sends a change the person makes", async () => {
    const { controller, sync } = await services(true);
    const run = vi.spyOn(sync, "sync");
    const setProject = vi.spyOn(sync, "setProject");
    const setPreferences = vi.spyOn(sync, "setPreferences");
    const view = render(<AccountsProvider controller={controller} sync={sync}><Syncing draft={draft} preferences={{ assistant: "free" }} /></AccountsProvider>);
    expect(run).toHaveBeenCalled();
    expect(setProject).toHaveBeenCalledWith(draft);
    expect(setPreferences).not.toHaveBeenCalled();
    view.rerender(<AccountsProvider controller={controller} sync={sync}><Syncing draft={{ ...draft, name: "Iron Dawn 2" }} preferences={{ assistant: "free" }} /></AccountsProvider>);
    expect(setProject).toHaveBeenLastCalledWith({ ...draft, name: "Iron Dawn 2" });
    expect(setPreferences).not.toHaveBeenCalled();
    view.rerender(<AccountsProvider controller={controller} sync={sync}><Syncing draft={draft} preferences={{ assistant: "gemini" }} /></AccountsProvider>);
    expect(setPreferences).toHaveBeenCalledWith({ assistant: "gemini" });
  });

  it("clears the synced copy when another account signs in", async () => {
    const { controller, sync } = await services(true, (url) => url.endsWith("/auth/signin") ? json(200, { account: { ...account, id: "b", email: "other@example.test" }, session_token: "tok2" }) : url.endsWith("/auth/me") ? json(200, { account }) : json(200, { projects: [], preferences: {}, version: 1 }));
    const reset = vi.spyOn(sync, "reset");
    render(<AccountsProvider controller={controller} sync={sync}><Syncing draft={null} preferences={{}} /></AccountsProvider>);
    await act(async () => { await controller.signIn("other@example.test", "secret"); });
    expect(reset).toHaveBeenCalled();
  });
});

// A host that applies the account's assistant, as the desktop app and the web edition do.
function Host({ initial, apply = true, onOffer }: { initial: string; apply?: boolean; onOffer?: (preferences: Record<string, unknown>) => void }) {
  const [assistant, setAssistant] = useState(initial);
  const handle = useAccountSync({ draft: null, preferences: { assistant }, onRemotePreferences: (preferences) => {
    onOffer?.(preferences);
    if (apply && typeof preferences.assistant === "string") setAssistant(preferences.assistant);
  } });
  return <>
    <output aria-label="assistant">{assistant}</output>
    <button type="button" onClick={() => setAssistant("gemini")}>Pick Gemini</button>
    <AccountEntry localData={() => ({ drafts: [], preferences: handle.localPreferences() })} />
  </>;
}

function preferencesServer(stored: { preferences: Record<string, unknown>; version: number }) {
  const puts: unknown[] = [];
  return {
    puts,
    stored,
    handler: (url: string, init: RequestInit) => {
      if (url.endsWith("/auth/signin")) return json(200, { account, session_token: "tok" });
      if (url.endsWith("/auth/me")) return json(200, { account });
      if (url.endsWith("/account/sessions")) return json(200, { sessions: [] });
      if (url.endsWith("/sync/preferences") && init.method === "PUT") {
        const body = JSON.parse(init.body as string) as { preferences: Record<string, unknown>; base_version: number };
        puts.push(body.preferences);
        if (body.base_version !== stored.version) return json(409, { error: { code: "version_conflict", message: "changed", current: stored } });
        stored.preferences = body.preferences; stored.version += 1;
        return json(200, stored);
      }
      if (url.endsWith("/sync/preferences")) return json(200, stored);
      return json(200, { projects: [] });
    },
  };
}

describe("synced assistant", () => {
  it("applies the account's value on a reload, and never pushes the untouched default over it", async () => {
    const server = preferencesServer({ preferences: { assistant: "openrouter" }, version: 3 });
    const { controller, sync } = await services(true, server.handler);
    render(<AccountsProvider controller={controller} sync={sync}><Host initial="free" /></AccountsProvider>);
    await waitFor(() => expect(screen.getByLabelText("assistant")).toHaveTextContent("openrouter"));
    await act(async () => { await sync.sync(); });
    expect(server.puts).toEqual([]);
    expect(sync.status().kind).not.toBe("conflict");
  });

  it("applies an old aiProvider value too", async () => {
    const server = preferencesServer({ preferences: { aiProvider: "claude" }, version: 2 });
    const { controller, sync } = await services(true, server.handler);
    render(<AccountsProvider controller={controller} sync={sync}><Host initial="free" /></AccountsProvider>);
    await waitFor(() => expect(screen.getByLabelText("assistant")).toHaveTextContent("claude"));
  });

  it("a fresh device takes the account's value quietly at its first sign-in, with no conflict", async () => {
    const server = preferencesServer({ preferences: { assistant: "openrouter" }, version: 4 });
    const { controller, sync } = await services(false, server.handler);
    const adopt = vi.spyOn(sync, "adoptLocal");
    render(<AccountsProvider controller={controller} sync={sync}><Host initial="free" /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "me@example.test" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(adopt).toHaveBeenCalledWith([], undefined));
    await waitFor(() => expect(screen.getByLabelText("assistant")).toHaveTextContent("openrouter"));
    expect(sync.status().kind).not.toBe("conflict");
    expect(screen.queryByText(/changed on two devices/)).toBeNull();
    expect(server.puts).toEqual([]);
  });

  it("a choice made on this device before sign-in is still offered for upload", async () => {
    const server = preferencesServer({ preferences: {}, version: 0 });
    const { controller, sync } = await services(false, server.handler);
    const adopt = vi.spyOn(sync, "adoptLocal");
    render(<AccountsProvider controller={controller} sync={sync}><Host initial="free" /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Pick Gemini" }));
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "me@example.test" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(adopt).toHaveBeenCalledWith([], { assistant: "gemini" }));
    await waitFor(() => expect(server.stored.preferences).toEqual({ assistant: "gemini" }));
  });

  it("a local change wins and goes up, and the old account value is not applied over it", async () => {
    const server = preferencesServer({ preferences: { assistant: "openrouter" }, version: 3 });
    const { controller, sync } = await services(true, server.handler);
    render(<AccountsProvider controller={controller} sync={sync}><Host initial="free" /></AccountsProvider>);
    await waitFor(() => expect(screen.getByLabelText("assistant")).toHaveTextContent("openrouter"));
    fireEvent.click(screen.getByRole("button", { name: "Pick Gemini" }));
    await waitFor(() => expect(server.stored).toEqual({ preferences: { assistant: "gemini" }, version: 4 }));
    await act(async () => { await sync.sync(); });
    expect(screen.getByLabelText("assistant")).toHaveTextContent("gemini");
  });

  it("offers a value the host cannot use once, and the host keeps its own quietly", async () => {
    const server = preferencesServer({ preferences: { assistant: "codex" }, version: 3 });
    const { controller, sync } = await services(true, server.handler);
    const offer = vi.fn();
    render(<AccountsProvider controller={controller} sync={sync}><Host initial="free" apply={false} onOffer={offer} /></AccountsProvider>);
    await waitFor(() => expect(offer).toHaveBeenCalledTimes(1));
    await act(async () => { await sync.sync(); });
    expect(offer).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("assistant")).toHaveTextContent("free");
    expect(server.puts).toEqual([]);
  });

  it("applies the value picked in Review", async () => {
    const server = preferencesServer({ preferences: { assistant: "openrouter" }, version: 3 });
    const { controller, sync } = await services(true, server.handler);
    render(<AccountsProvider controller={controller} sync={sync}><Host initial="free" /></AccountsProvider>);
    await waitFor(() => expect(screen.getByLabelText("assistant")).toHaveTextContent("openrouter"));
    // Another device changes the account while this one changes its own choice.
    server.stored.preferences = { assistant: "claude" }; server.stored.version = 9;
    fireEvent.click(screen.getByRole("button", { name: "Pick Gemini" }));
    await waitFor(() => expect(sync.status().kind).toBe("conflict"));
    await act(async () => { await sync.resolvePreferences("theirs"); });
    await waitFor(() => expect(screen.getByLabelText("assistant")).toHaveTextContent("claude"));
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
  it("links the desktop sign-in to the server address in Settings, and the web edition to nothing", async () => {
    const desktop = await services(false);
    const onServerSettings = vi.fn();
    const { unmount } = render(<AccountsProvider controller={desktop.controller} sync={desktop.sync}><AccountEntry edition="desktop" onServerSettings={onServerSettings} /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    // The address itself lives in Settings now: no fold-out and no field here, one small link instead.
    expect(screen.queryByText("Advanced settings")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Server address")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Server settings" }));
    expect(onServerSettings).toHaveBeenCalledTimes(1);
    // Following the link closes the account window, so Settings is in front.
    expect(screen.queryByRole("dialog", { name: "Account" })).not.toBeInTheDocument();
    unmount();
    const web = await services(false);
    render(<AccountsProvider controller={web.controller} sync={web.sync}><AccountEntry /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(screen.queryByRole("button", { name: "Server settings" })).not.toBeInTheDocument();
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

  it("keeps Change password enabled, with a Show button on each field, and says what is missing", async () => {
    const { controller, sync } = await services(true, (url) => url.endsWith("/auth/me") ? json(200, { account }) : url.endsWith("/account/sessions") ? json(200, { sessions: [] }) : json(200, { projects: [], preferences: {}, version: 1 }));
    render(<AccountsProvider controller={controller} sync={sync}><AccountEntry /></AccountsProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "me" }));
    const group = within(screen.getByRole("form", { name: "Password" }));
    for (const name of ["Show current password", "Show new password", "Show repeated new password"]) expect(group.getByRole("button", { name })).toHaveClass("input-action");
    const button = group.getByRole("button", { name: "Change password" });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(await screen.findByText("Fill in your current password and the new password twice.")).toBeInTheDocument();
    fireEvent.click(group.getByRole("button", { name: "Show current password" }));
    expect(screen.getByLabelText("Current password")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("New password (at least 10 characters)")).toHaveAttribute("type", "password");
    fireEvent.click(group.getByRole("button", { name: "Show repeated new password" }));
    expect(screen.getByLabelText("Type the new password again")).toHaveAttribute("type", "text");
  });
});

describe("review round: offline, used email, conflicts", () => {
  it("offline: one banner with the saved changes, and Change password waits with its reason", async () => {
    const { controller, sync } = await services(true, (url) => { if (url.endsWith("/auth/me")) return json(200, { account }); throw new TypeError("offline"); });
    render(<AccountsProvider controller={controller} sync={sync}><AccountEntry /></AccountsProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "me" }));
    expect(await screen.findByText(/^Offline\. .*will sync when you're back online\.$/)).toBeInTheDocument();
    const change = within(screen.getByRole("form", { name: "Password" })).getByRole("button", { name: "Change password" });
    expect(change).toBeDisabled();
    expect(change).toHaveAccessibleDescription("Needs a connection.");
  });

  it("words the offline line in singular and plural", () => {
    expect(ACCOUNT_COPY.sync.offline(1)).toBe("Offline. 1 change is saved here and will sync when you're back online.");
    expect(ACCOUNT_COPY.sync.offline(3)).toBe("Offline. 3 changes are saved here and will sync when you're back online.");
    expect(ACCOUNT_COPY.sync.offline(0)).toBe("Offline. Changes are saved here and will sync when you're back online.");
  });

  it("an email already used offers Sign in instead and Forgot your password, keeping the email", async () => {
    const { controller, sync } = await services(false, (url) => url.endsWith("/auth/signup") ? json(409, { error: { code: "email_taken", message: "That email address already has an account." } }) : url.endsWith("/auth/me") ? json(401, {}) : json(200, {}));
    render(<AccountsProvider controller={controller} sync={sync}><AccountEntry /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    fireEvent.click(screen.getByRole("button", { name: "Create an account" }));
    fireEvent.change(await screen.findByLabelText("Email address"), { target: { value: "used@example.test" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "long enough password" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("That email address already has an account.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Forgot your password?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sign in instead" }));
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toHaveValue("used@example.test");
  });

  it("an email already used can go to the password reset with the email kept", async () => {
    const { controller, sync } = await services(false, (url) => url.endsWith("/auth/signup") ? json(409, { error: { code: "email_taken", message: "Used." } }) : url.endsWith("/auth/me") ? json(401, {}) : json(200, {}));
    render(<AccountsProvider controller={controller} sync={sync}><AccountEntry /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    fireEvent.click(screen.getByRole("button", { name: "Create an account" }));
    fireEvent.change(await screen.findByLabelText("Email address"), { target: { value: "used@example.test" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "long enough password" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    fireEvent.click(await screen.findByRole("button", { name: "Forgot your password?" }));
    expect(await screen.findByRole("heading", { name: "Reset your password" })).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toHaveValue("used@example.test");
  });

  it("names the Keep both copy after this device and labels both choices by device", () => {
    expect(ACCOUNT_COPY.sync.keepMine).toBe("Keep this device's version");
    expect(ACCOUNT_COPY.sync.keepTheirs).toBe("Use the other device's version");
    expect(ACCOUNT_COPY.sync.keepBothHint("Atlantis", "Chrome on Windows")).toContain("\"Atlantis, copy from Chrome on Windows\"");
  });
});

describe("the dialog frame", () => {
  it("keeps the card's top edge fixed between screens: it hangs from the top, never centred on its own height", () => {
    const rule = /\.account-dialog-backdrop\s*\{([^}]*)\}/.exec(accountsCss)?.[1] ?? "";
    expect(rule).toMatch(/align-items:\s*flex-start/);
    expect(rule).not.toMatch(/align-items:\s*center/);
  });

  it("names the reset email's link and code the same way on every line", () => {
    const lines = [...Object.values(ACCOUNT_COPY.forgot), ...Object.values(ACCOUNT_COPY.reset)]
      .map((value) => typeof value === "function" ? (value as (arg: never) => string)("me@example.test" as never) : String(value));
    for (const line of lines) {
      expect(line).not.toMatch(/reset (link|code)|link or (a )?code|code or (a )?link/i);
      // A code is always "the code from the email", a link always "the link in the email" or "a link and a code".
      if (/\bcode\b/i.test(line) && !/a link and a code/.test(line)) expect(line).toMatch(/code from the email/i);
    }
  });
});

describe("the rail entry at rest", () => {
  it("never takes the focus on the first render, so it shows no focus ring until someone tabs to it", async () => {
    const { controller, sync } = await services(false);
    render(<AccountsProvider controller={controller} sync={sync}><AccountEntry /></AccountsProvider>);
    expect(screen.getByRole("button", { name: "Account" })).not.toHaveFocus();
  });
});
