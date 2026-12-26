// Setup defaults that a later screen applies (ACCOUNT-FIELDS.md): each is set on
// device A, synced, and the screen on device B pre-selects it once the setup
// source's manifest is loaded, says so in one line, and stays changeable.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import clientCatalog from "../crates/hoi4-setup-core/src/coding_environment.rs?raw";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentStart, CodingEnvironments, Components, ImageGenerationSetup, Workflows, initialState } from "./App";
import { flowDefaultsPatch, completeChoices, CODING_CLIENT_CHOICES, COMPONENT_CHOICES, IMAGEGEN_BACKEND_CHOICES, WORKFLOW_CHOICES, optionalComponentUniverse, workflowUniverse } from "./accounts/flowDefaults";
import { server } from "./accounts/sync-fixture";
import { documentationFixture } from "./documentation-fixtures";
import { commandPermissionsStatus, detectCodingEnvironments, previewSourceManifestResult, setCommandPermissions } from "./lib/tauri";
import { AccountDefaultsProvider } from "./ui/accounts/FromAccount";
import type { SourceManifestPreview, WizardState } from "./types";
import repoManifest from "../docs/source-manifest/hoi4-mod-setup.manifest.json";

vi.mock("./lib/tauri", async () => {
  const actual = await vi.importActual<typeof import("./lib/tauri")>("./lib/tauri");
  return { ...actual, previewSourceManifestResult: vi.fn(), commandPermissionsStatus: vi.fn(), setCommandPermissions: vi.fn(), detectCodingEnvironments: vi.fn(), agentFeatures: vi.fn() };
});

beforeEach(() => {
  vi.mocked(detectCodingEnvironments).mockResolvedValue(null);
});
afterEach(() => {
  window.history.replaceState({}, "", "/");
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  cleanup();
  vi.clearAllMocks();
});

/** Device A sets the key, device B syncs and reads it. */
async function accountOnDeviceB(changes: Record<string, unknown>): Promise<Record<string, unknown>> {
  const account = server();
  const a = account.device();
  const b = account.device();
  await a.init(); await b.init(); await a.sync();
  expect(await a.changePreferences(changes)).toBe("saved");
  await b.sync();
  return b.preferences();
}

const part = (id: string, optional: boolean) => ({
  id, display_name: id, description: id, category: "skill", optional, platforms: ["all"],
  source: { kind: "file", path: `${id}.md` }, destination: { path: `${id}.md`, ownership: "managed" },
  dependencies: [], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [],
  update: { strategy: "replace_if_unmodified", remove_obsolete: false, preserve_local_additions: true },
});
const manifest = {
  schema_version: "1.0.0", manifest_id: "defaults",
  source: { repository: "hoopsmc/Agentic-HOI4-Modding", mode: "latest", resolved_revision: "a".repeat(40), manifest_sha256: "b".repeat(64), manifest_origin: "remote" },
  repository: { provider: "github", owner: "hoopsmc", name: "Agentic-HOI4-Modding", default_branch: "main" },
  components: [part("core.skills", false), part("docs.source", true), part("workflow.3d", true), part("workflow.super_events", true), part("workflow.live_tools", true)],
  profiles: [{ id: "core", display_name: "Core", components: ["core.skills"], default: true }],
} as unknown as SourceManifestPreview;

const start = { ...initialState, screen: "components", mode: "new", aiProvider: "codex" } as WizardState;

/** A screen with its own state, inside the account's defaults, so the screen's choice and the line follow each other. */
function Screen({ preferences, children, initial = start }: { preferences: Record<string, unknown>; initial?: WizardState; children: (state: WizardState, update: (patch: Partial<WizardState>) => void) => React.ReactNode }) {
  const [state, setState] = useState(initial);
  const update = (patch: Partial<WizardState>) => setState((current) => ({ ...current, ...patch }));
  return <AccountDefaultsProvider value={{ preferences, keys: state.accountDefaultKeys, open: () => undefined }}>
    {children(state, update)}
    <output aria-label="ticked">{state.selectedComponents.join(",")}</output>
    <output aria-label="keys">{(state.accountDefaultKeys ?? []).join(",")}</output>
    <output aria-label="flags">{`${state.meshSelected}/${state.superEventsSelected}/${state.liveTesting?.provider}`}</output>
  </AccountDefaultsProvider>;
}

describe("Setup defaults a later screen applies", () => {
  it("components: set on device A, device B ticks it once the manifest is loaded, says so, and the person can untick it", async () => {
    vi.mocked(previewSourceManifestResult).mockResolvedValue({ value: manifest });
    const preferences = await accountOnDeviceB({ components: ["docs.source"] });
    render(<Screen preferences={preferences}>{(state, update) => <Components state={state} update={update} />}</Screen>);
    await waitFor(() => expect(screen.getByLabelText("ticked")).toHaveTextContent("docs.source"));
    expect(screen.getByLabelText("keys")).toHaveTextContent("components");
    expect(screen.getByText(/^Default from your account settings/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^✓?docs\.source/ }));
    expect(screen.getByLabelText("ticked")).not.toHaveTextContent("docs.source");
    expect(screen.queryByText(/Default from your account settings/)).toBeNull();
  });

  it("workflows: 3D and Live Tools from the account are ticked, Super Events stays off, and the flags follow", async () => {
    vi.mocked(previewSourceManifestResult).mockResolvedValue({ value: manifest });
    const preferences = await accountOnDeviceB({ workflows: ["workflow.3d", "workflow.live_tools"] });
    render(<Screen preferences={preferences}>{(state, update) => <Components state={state} update={update} />}</Screen>);
    await waitFor(() => expect(screen.getByLabelText("flags")).toHaveTextContent("true/false/hoi4_live_tools"));
    expect(screen.getByLabelText("ticked").textContent).toContain("workflow.3d");
    expect(screen.getByLabelText("ticked").textContent).toContain("workflow.live_tools");
    expect(screen.getByLabelText("ticked").textContent).not.toContain("workflow.super_events");
    expect(screen.getByLabelText("keys")).toHaveTextContent("workflows");
  });

  it("the Workflows screen says so in one line while the ticked workflows match", async () => {
    const preferences = await accountOnDeviceB({ workflows: ["workflow.super_events"] });
    const loaded = { ...start, screen: "workflows", manifestPreview: manifest, selectedComponents: ["workflow.super_events"], superEventsSelected: true, accountDefaultKeys: ["workflows"] } as WizardState;
    render(<Screen preferences={preferences} initial={loaded}>{(state, update) => <Workflows state={state} update={update} />}</Screen>);
    expect(screen.getByText(/^Default from your account settings/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: /Super Events workflow/ }));
    expect(screen.queryByText(/Default from your account settings/)).toBeNull();
  });

  it("applies once: a revisit keeps what the person changed, and a new mod without the keys is unchanged", async () => {
    vi.mocked(previewSourceManifestResult).mockResolvedValue({ value: manifest });
    const preferences = await accountOnDeviceB({ components: ["docs.source"] });
    const revisit = { ...start, manifestPreview: manifest, selectedComponents: ["core.skills"], accountDefaultKeys: ["components"] } as WizardState;
    render(<Screen preferences={preferences} initial={revisit}>{(state, update) => <Components state={state} update={update} />}</Screen>);
    await waitFor(() => expect(screen.getByText("Components loaded.")).toBeInTheDocument());
    expect(screen.getByLabelText("ticked")).not.toHaveTextContent("docs.source");
    cleanup();
    render(<Screen preferences={{}}>{(state, update) => <Components state={state} update={update} />}</Screen>);
    await waitFor(() => expect(screen.getByText("Components loaded.")).toBeInTheDocument());
    expect(screen.getByLabelText("keys").textContent).toBe("");
    expect(screen.queryByText(/Default from your account settings/)).toBeNull();
  });

  it("imagegen_route: the backend from the account is chosen when the package lists it, and the line says so", async () => {
    window.history.replaceState({}, "", "/?screenshot=image-generation");
    const preferences = await accountOnDeviceB({ imagegen_route: "openai" });
    const fixture = documentationFixture({ identity: { projectRoot: "C:\\mods\\x", displayName: "X" }, aiProvider: "codex", selectedComponents: [], primaryCodingEnvironment: "codex", additionalCodingEnvironments: [] } as unknown as WizardState);
    render(<Screen preferences={preferences} initial={{ ...fixture, mode: "new" } as WizardState}>{(state, update) => <><ImageGenerationSetup state={state} update={update} /><output aria-label="backend">{state.imageGeneration.route_settings.hoi4_imagegen?.backend}</output></>}</Screen>);
    await waitFor(() => expect(screen.getByLabelText("backend")).toHaveTextContent("openai"));
    expect(screen.getByLabelText("keys")).toHaveTextContent("imagegen_route");
    expect(screen.getByText(/^Default from your account settings/)).toBeInTheDocument();
    // An id the package does not list is ignored.
    cleanup();
    render(<Screen preferences={{ imagegen_route: "midjourney" }} initial={{ ...fixture, mode: "new" } as WizardState}>{(state, update) => <ImageGenerationSetup state={state} update={update} />}</Screen>);
    expect(screen.getByLabelText("keys").textContent).toBe("");
  });

  it.each([
    ["run_without_asking", false, true],
    ["ask_each_time", true, true],
    ["run_without_asking", true, false],
  ])("agent_permissions %s with the mod at %s: a new mod's command permissions follow the account, once", async (value, stored, written) => {
    const shown = value === "run_without_asking";
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    vi.mocked(commandPermissionsStatus).mockResolvedValue(stored);
    vi.mocked(setCommandPermissions).mockImplementation(async (_root, enabled) => enabled);
    const preferences = await accountOnDeviceB({ agent_permissions: value });
    const done = { ...start, screen: "ready", identity: { projectRoot: "C:\\mods\\x", projectId: "x", displayName: "X" }, primaryCodingEnvironment: "codex", additionalCodingEnvironments: [] } as unknown as WizardState;
    render(<Screen preferences={preferences} initial={done}>{(state, update) => <AgentStart state={state} update={update} onRepair={() => undefined} />}</Screen>);
    await waitFor(() => expect(screen.getByLabelText("keys")).toHaveTextContent("agent_permissions"));
    if (!written) expect(setCommandPermissions).not.toHaveBeenCalled();
    else await waitFor(() => expect(setCommandPermissions).toHaveBeenCalledWith("C:\\mods\\x", shown));
    act(() => { fireEvent.click(screen.getByText("Agent settings")); });
    await waitFor(() => expect((screen.getByRole("checkbox", { name: "Command permissions" }) as HTMLInputElement).checked).toBe(shown));
    expect(screen.getByText(/^Default from your account settings/)).toBeInTheDocument();
  });
});

describe("coding clients the setup package lists", () => {
  const withClients = { ...manifest, coding_environments: [
    { id: "claude_code", display_name: "Claude Code", default_primary: true },
    { id: "gemini_cli", display_name: "Gemini CLI" },
    { id: "codex", display_name: "Codex" },
  ] } as unknown as SourceManifestPreview;

  it("a client the package lists but the app never named (gemini_cli) set on device A is the main client on device B", async () => {
    const preferences = await accountOnDeviceB({ coding_client: "gemini_cli", extra_clients: ["codex", "gemini_cli"] });
    const patch = flowDefaultsPatch(preferences, { ...start, screen: "welcome" } as WizardState);
    expect(patch).toMatchObject({ primaryCodingEnvironment: "gemini_cli", additionalCodingEnvironments: ["codex"], codingEnvironmentsChosen: true });
    render(<Screen preferences={preferences} initial={{ ...start, screen: "environments", manifestPreview: withClients, primaryCodingEnvironment: "gemini_cli", additionalCodingEnvironments: ["codex"], accountDefaultKeys: ["coding_client", "extra_clients"] } as WizardState}>{(state, update) => <CodingEnvironments state={state} update={update} />}</Screen>);
    expect(screen.getByRole("checkbox", { name: /Gemini CLI/ })).toBeChecked();
    expect(screen.getByText(/^Default from your account settings/)).toBeInTheDocument();
  });

  it("an id the loaded manifest does not offer is dropped, and the flow's own main client takes its place", async () => {
    const preferences = await accountOnDeviceB({ coding_client: "notepad", extra_clients: ["codex"] });
    render(<Screen preferences={preferences} initial={{ ...start, screen: "environments", manifestPreview: withClients, primaryCodingEnvironment: "notepad", additionalCodingEnvironments: ["codex"], accountDefaultKeys: ["coding_client", "extra_clients"] } as WizardState}>{(state, update) => <><CodingEnvironments state={state} update={update} /><output aria-label="main">{state.primaryCodingEnvironment}</output></>}</Screen>);
    await waitFor(() => expect(screen.getByLabelText("main")).toHaveTextContent("claude_code"));
  });
});

describe("the offered ids match the setup package", () => {
  it("lists the components and workflows its manifest offers for a new mod", () => {
    const parts = (repoManifest as unknown as { components: Parameters<typeof optionalComponentUniverse>[0] }).components;
    expect(optionalComponentUniverse(parts).filter((id) => !id.startsWith("imagegen.")).sort()).toEqual(COMPONENT_CHOICES.map((choice) => choice.id).sort());
    // The stored copy of the package is older than the extender's part, so the app may know more, never less.
    const known = WORKFLOW_CHOICES.map((choice) => choice.id);
    expect(workflowUniverse(parts).filter((id) => !known.includes(id))).toEqual([]);
  });

  it("knows every client of the core's catalog, also before a package is loaded", () => {
    const table = clientCatalog.slice(0, clientCatalog.indexOf("#[cfg(test)]"));
    const constants = new Map(Array.from(table.matchAll(/const ([A-Z_]+): &str = "([a-z_]+)";/g), (match) => [match[1], match[2]]));
    const ids = Array.from(table.matchAll(/^ {8}id: (?:"([a-z_]+)"|([A-Z_]+)),$/gm), (match) => match[1] ?? constants.get(match[2]));
    expect(ids).toContain("antigravity");
    expect(CODING_CLIENT_CHOICES.map((choice) => choice.id).sort()).toEqual([...ids].sort());
  });

  it("adds a part of the loaded package that the app does not name yet", () => {
    expect(completeChoices(WORKFLOW_CHOICES, ["workflow.3d", "workflow.new"], [{ id: "workflow.new", display_name: "New workflow" }]).at(-1)).toEqual({ id: "workflow.new", label: "New workflow" });
  });

  it("names every backend the image-generation screen offers", () => {
    expect(IMAGEGEN_BACKEND_CHOICES.map((choice) => choice.id)).toEqual(["chatgpt_login", "openai", "gemini", "fal", "comfyui"]);
  });
});
