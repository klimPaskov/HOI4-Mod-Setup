import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App, { initialState } from "../../App";
import { AccountController, MemorySessionStore } from "../../accounts/session";
import { ServerConfig } from "../../accounts/config";
import { MemorySyncStore, SyncEngine } from "../../accounts/sync";
import { AccountsProvider } from "../accounts";
import { DESKTOP_ONLY_SURFACES } from "../parity";
import appSource from "../../App.tsx?raw";
import { SETTINGS_SECTIONS } from "./SettingsScreen";
import { AccountSettings, DefaultsGroup, RESETTABLE_DEFAULT_KEYS, AdvancedSettings } from "./sections";
import type { WizardState } from "../../types";
import { openProjectStep } from "../../test-home";

vi.mock("../../free-assistant.json", () => ({ default: { endpoint: null, model: "nvidia/nemotron-3-super-120b-a12b:free" } }));

afterEach(() => {
  delete window.__HOI4_DOCUMENTATION_STATE__;
  cleanup();
});

beforeEach(() => {
  delete window.__HOI4_DOCUMENTATION_STATE__;
});

function openSettings() {
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  return screen.getByRole("dialog", { name: "Settings" });
}

function goTo(dialog: HTMLElement, label: string) {
  fireEvent.click(within(within(dialog).getByRole("navigation", { name: "Settings sections" })).getByRole("button", { name: label }));
}

/** The Optional workflows step, where the two consent boxes are. */
function onWorkflows(patch: Partial<WizardState> = {}) {
  window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, mode: "new", screen: "workflows", ...patch };
}

describe("the Settings screen", () => {
  it("opens from the gear in the title bar, beside Help, as a labelled dialog that Back closes", () => {
    render(<App />);
    const header = document.querySelector(".titlebar") as HTMLElement;
    const gear = within(header).getByRole("button", { name: "Settings" });
    expect(within(header).getByRole("button", { name: "Help" }).nextElementSibling).toBe(gear);
    expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
    const dialog = openSettings();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    // It opens on the first section, with the focus on it in the list.
    const current = within(dialog).getByRole("button", { name: "Account" });
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current).toHaveFocus();
    fireEvent.click(within(dialog).getByRole("button", { name: /Back/ }));
    expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
    expect(gear).toHaveFocus();
  });

  it("shows every section, each with its own heading and rows", () => {
    render(<App />);
    const dialog = openSettings();
    const list = within(dialog).getByRole("navigation", { name: "Settings sections" });
    expect(within(list).getAllByRole("button").map((button) => button.textContent)).toEqual(SETTINGS_SECTIONS.map((section) => section.label));
    const expected: Record<string, () => HTMLElement> = {
      Account: () => within(dialog).getByText(/Accounts are not available right now/),
      "Setup assistant": () => within(dialog).getByRole("combobox", { name: "AI provider" }),
      "Image generation": () => within(dialog).getByText(/Defaults are kept in your account/),
      "Coding clients": () => within(dialog).getByRole("button", { name: "Check again" }),
      "New mods": () => within(dialog).getByText(/Defaults are kept in your account/),
      Privacy: () => within(dialog).getByRole("switch", { name: "Help improve these tools" }),
      Updates: () => within(dialog).getByRole("button", { name: "Check for updates" }),
      Advanced: () => within(dialog).getByRole("button", { name: "Copy diagnostics" }),
      About: () => within(dialog).getByText(/Apache License 2.0/),
    };
    for (const section of SETTINGS_SECTIONS) {
      goTo(dialog, section.label);
      expect(within(dialog).getByRole("heading", { level: 2, name: section.label })).toBeInTheDocument();
      expect(within(list).getByRole("button", { name: section.label })).toHaveAttribute("aria-current", "page");
      expect(expected[section.label](), section.label).toBeInTheDocument();
    }
  });

  it("says Not checked yet, not a bare dash, for clients this computer has not looked for", () => {
    render(<App />);
    const dialog = openSettings();
    goTo(dialog, "Coding clients");
    expect(within(dialog).getAllByText("Not checked yet").length).toBeGreaterThan(0);
    expect(within(dialog).queryByText("Not checked")).toBeNull();
  });

  it("moves between sections with the arrow keys, Home and End", () => {
    render(<App />);
    const dialog = openSettings();
    const list = within(dialog).getByRole("navigation", { name: "Settings sections" }).querySelector("ul") as HTMLElement;
    fireEvent.keyDown(list, { key: "ArrowDown" });
    expect(within(dialog).getByRole("heading", { level: 2, name: "Setup assistant" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Setup assistant" })).toHaveFocus();
    fireEvent.keyDown(list, { key: "End" });
    expect(within(dialog).getByRole("heading", { level: 2, name: "About" })).toBeInTheDocument();
    fireEvent.keyDown(list, { key: "Home" });
    expect(within(dialog).getByRole("heading", { level: 2, name: "Account" })).toBeInTheDocument();
  });

  it("closes with Escape and returns to the same step with its choices intact", () => {
    onWorkflows();
    render(<App />);
    const title = screen.getByRole("heading", { level: 1 }).textContent;
    // A choice made on the step before Settings opens.
    fireEvent.click(screen.getByRole("checkbox", { name: "Report tool faults" }));
    expect(screen.getByRole("checkbox", { name: "Report tool faults" })).not.toBeChecked();
    const dialog = openSettings();
    goTo(dialog, "Privacy");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title ?? "");
    expect(screen.getByRole("checkbox", { name: "Report tool faults" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Settings" })).toHaveFocus();
  });

  it("keeps the privacy switches and the Optional workflows boxes on the same answers", () => {
    onWorkflows({ shareUsageData: true });
    render(<App />);
    expect(screen.getByRole("checkbox", { name: "Report tool faults" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Help improve these tools" })).toBeChecked();
    let dialog = openSettings();
    goTo(dialog, "Privacy");
    const faults = within(dialog).getByRole("switch", { name: "Report tool faults" });
    const usage = within(dialog).getByRole("switch", { name: "Help improve these tools" });
    expect(faults).toHaveAttribute("aria-checked", "true");
    expect(usage).toHaveAttribute("aria-checked", "true");
    fireEvent.click(faults);
    fireEvent.click(usage);
    expect(faults).toHaveAttribute("aria-checked", "false");
    expect(usage).toHaveAttribute("aria-checked", "false");
    fireEvent.click(within(dialog).getByRole("button", { name: /Back/ }));
    // The step reads the same wizard state.
    expect(screen.getByRole("checkbox", { name: "Report tool faults" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Help improve these tools" })).not.toBeChecked();
    // And a change on the step shows in Settings.
    fireEvent.click(screen.getByRole("checkbox", { name: "Report tool faults" }));
    dialog = openSettings();
    goTo(dialog, "Privacy");
    expect(within(dialog).getByRole("switch", { name: "Report tool faults" })).toHaveAttribute("aria-checked", "true");
  });

  it("lists what is sent and what is never sent, in the contract's words", () => {
    render(<App />);
    const dialog = openSettings();
    goTo(dialog, "Privacy");
    expect(within(dialog).getByText("The kind of task, and whether it worked")).toBeInTheDocument();
    expect(within(dialog).getByText("Your prompts or conversations")).toBeInTheDocument();
    expect(within(dialog).getByText("~/.hoi4-agent/usage-data/sent.jsonl")).toBeInTheDocument();
  });

  it("shows the Home card's assistant picker itself, open, and changes the same choice", () => {
    render(<App />);
    openProjectStep();
    const dialog = openSettings();
    goTo(dialog, "Setup assistant");
    const picker = within(dialog).getByRole("combobox", { name: "AI provider" });
    // Only the assistant card: no start cards, no Manage card, no videos.
    expect(within(dialog).queryByRole("group", { name: "How to start" })).toBeNull();
    expect(within(dialog).queryByText("Manage a mod")).toBeNull();
    fireEvent.change(picker, { target: { value: "codex" } });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("combobox", { name: "AI provider" })).toHaveValue("codex");
  });

  it("is declared desktop-only in the parity list", () => {
    expect(DESKTOP_ONLY_SURFACES["Settings screen"]).toMatch(/usage report setting/);
    expect(appSource).toContain("<SettingsButton");
  });
});

// ---------- Sections that need the account ----------

const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status });
const account = { id: "a", email: "me@example.test", email_verified: true, display_name: "Modder", discord: { username: "modder" }, support_sharing: false };

async function services(signedIn: boolean, preferences: Record<string, unknown> = {}) {
  const store = new MemorySessionStore();
  if (signedIn) await store.saveToken("tok");
  let saved = { ...preferences };
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith("/auth/me")) return json(200, { account });
    if (url.endsWith("/sync/preferences")) {
      if (init.method === "PATCH") {
        const body = JSON.parse(init.body as string) as { set: Record<string, unknown>; remove: string[] };
        saved = { ...saved, ...body.set };
        for (const key of body.remove) delete saved[key];
      }
      return json(200, { preferences: saved, version: 2 });
    }
    return json(200, { projects: [] });
  });
  const controller = new AccountController({ store, config: new ServerConfig("https://accounts.example.test"), fetchImpl: fetchImpl as never });
  const sync = new SyncEngine({ client: controller.client, store: new MemorySyncStore(), isSignedIn: () => controller.state.status === "signed-in" });
  await controller.start();
  await sync.init();
  if (signedIn) await sync.sync();
  return { controller, sync, fetchImpl, saved: () => saved };
}

describe("the account rows", () => {
  it("signed out: Sign in, and the account server address that used to fold away under the sign-in form", async () => {
    const { controller, sync } = await services(false);
    const onOpenAccount = vi.fn();
    render(<AccountsProvider controller={controller} sync={sync}><AccountSettings desktop onOpenAccount={onOpenAccount} /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(onOpenAccount).toHaveBeenCalled();
    expect(screen.getByLabelText("Server address")).toHaveValue("https://accounts.example.test");
    expect(screen.getByRole("button", { name: "Save address" })).toBeInTheDocument();
  });

  it("signed in: the account, its page, sign out, Discord and the ChaosX Bot switch", async () => {
    const { controller, sync } = await services(true);
    render(<AccountsProvider controller={controller} sync={sync}><AccountSettings desktop onOpenAccount={vi.fn()} /></AccountsProvider>);
    expect(await screen.findByText("me@example.test")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open account page" })).toBeInTheDocument();
    expect(screen.getByText("Linked as modder.")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /Let ChaosX Bot see my setup state/ })).toHaveAttribute("aria-checked", "false");
    // The address cannot change while signed in, so it is shown, not edited.
    expect(screen.queryByLabelText("Server address")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(controller.state.status).toBe("signed-out"));
  });

  it("shows the app's default marked (default), saves another value, and choosing the default removes the key", async () => {
    const { controller, sync, saved } = await services(true);
    const fields = [{ key: "imagegen_route" as const, options: [{ id: "chatgpt_login", label: "ChatGPT sign-in" }, { id: "fal", label: "fal" }] }];
    render(<AccountsProvider controller={controller} sync={sync}><DefaultsGroup keys={["imagegen_route"]} labels={{ imagegen_route: "Picture service" }} fields={fields} onSignIn={vi.fn()} /></AccountsProvider>);
    const select = await screen.findByRole("combobox", { name: "Picture service" });
    await waitFor(() => expect(select).toHaveValue("chatgpt_login"));
    expect(select).toHaveAccessibleDescription(expect.stringContaining("(default)"));
    expect(screen.getByText("(default)")).toBeInTheDocument();
    expect(screen.queryByText("Not chosen yet")).toBeNull();
    fireEvent.change(select, { target: { value: "fal" } });
    await waitFor(() => expect(saved().imagegen_route).toBe("fal"));
    await screen.findByText(/^Saved/);
    expect(screen.queryByText("(default)")).toBeNull();
    fireEvent.change(select, { target: { value: "chatgpt_login" } });
    await waitFor(() => expect(saved().imagegen_route).toBeUndefined());
    expect(await screen.findByText("(default)")).toBeInTheDocument();
  });

  it("uses claude_account as the assistant default when the free relay is not configured", async () => {
    const { controller, sync } = await services(true);
    const fields = [{ key: "assistant" as const, options: [{ id: "free", label: "Free model" }, { id: "claude_account", label: "Claude" }] }];
    render(<AccountsProvider controller={controller} sync={sync}><DefaultsGroup keys={["assistant"]} fields={fields} onSignIn={vi.fn()} /></AccountsProvider>);
    const select = await screen.findByRole("combobox", { name: "Setup assistant" });
    expect(select).toHaveValue("claude_account");
    expect(screen.getByText("(default)")).toBeInTheDocument();
  });

  it("lists with nothing saved show None (default) and the short note for other clients", async () => {
    const { controller, sync } = await services(true);
    const fields = [{ key: "extra_clients" as const, multiple: true, options: [{ id: "codex", label: "Codex" }, { id: "cursor", label: "Cursor" }] }];
    render(<AccountsProvider controller={controller} sync={sync}><DefaultsGroup keys={["extra_clients"]} fields={fields} onSignIn={vi.fn()} /></AccountsProvider>);
    const button = await screen.findByRole("button", { name: /Other coding clients/ });
    expect(button).toHaveTextContent("None (default)");
    expect(screen.getByText("Setup adds the other clients it finds on your computer.")).toBeInTheDocument();
    expect(screen.queryByText("Not chosen yet")).toBeNull();
  });

  it("signed out: says the defaults are kept in an account", async () => {
    const { controller, sync } = await services(false);
    const onSignIn = vi.fn();
    const fields = [{ key: "git_mode" as const, options: [{ id: "initialize", label: "Initialize a Git repository" }, { id: "skip", label: "Skip Git setup" }] }];
    render(<AccountsProvider controller={controller} sync={sync}><DefaultsGroup keys={["git_mode"]} fields={fields} onSignIn={onSignIn} /></AccountsProvider>);
    expect(screen.getByText("Sign in to choose defaults")).toBeInTheDocument();
    expect(screen.getByText(/Defaults are kept in your account/)).toBeInTheDocument();
    expect(screen.queryByText("Not chosen yet")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(onSignIn).toHaveBeenCalled();
  });

  it("resets the defaults only after a confirm, and keeps the assistant", async () => {
    const { controller, sync, saved } = await services(true, { assistant: "codex", coding_client: "cursor", git_mode: "skip" });
    render(<AccountsProvider controller={controller} sync={sync}><AdvancedSettings /></AccountsProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Reset defaults" }));
    // The first press only asks.
    expect(saved().coding_client).toBe("cursor");
    const confirm = screen.getByRole("alertdialog", { name: "Reset defaults for new mods" });
    await act(async () => { fireEvent.click(within(confirm).getByRole("button", { name: "Reset defaults" })); });
    await waitFor(() => expect(saved().coding_client).toBeUndefined());
    expect(saved().git_mode).toBeUndefined();
    expect(saved().assistant).toBe("codex");
    expect(RESETTABLE_DEFAULT_KEYS).not.toContain("assistant");
  });
});
