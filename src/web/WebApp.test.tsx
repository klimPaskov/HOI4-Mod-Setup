import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RETIRED_LIVE_KEYS, RETIRED_LIVE_PROVIDER } from "../retired-live-testing";
import { afterEach, describe, expect, it, vi, beforeAll } from "vitest";
import WebApp, { countOf, withArticle } from "./WebApp";
import { componentName } from "./steps/ReviewStep";
import { BROWSER_PROVIDERS, FREE_PROVIDER } from "./assistant";
import { createCoreClient } from "./core-client";
import type { CoreClient } from "./core-client";
import type { CoreOperations, ExistingSetup, Operation, SourcePreview, WorkerMessage } from "./protocol";
import { AccountController, MemorySessionStore } from "../accounts/session";
import { ServerConfig } from "../accounts/config";
import { MemorySyncStore, SyncEngine } from "../accounts/sync";
import { server as accountServer, json as accountJson } from "../accounts/sync-fixture";
import { AccountsProvider } from "../ui/accounts";

const COMMIT = "0b124ad9d3121fda5eb3cc5ff365f74a28db0f8f";

const preview: CoreOperations["preview"]["result"] = {
  schema_version: "6.0.0",
  revision: COMMIT,
  components: [
    { id: "workflow.super_events", display_name: "Super Events workflow", description: null, category: "workflow", optional: true, coding_environment: null, platforms: ["all"], dependencies: [], file_count: 3, total_size: 10 },
    { id: "workflow.3d", display_name: "3D models workflow", description: null, category: "workflow", optional: true, coding_environment: null, platforms: ["windows"], dependencies: [], file_count: 3, total_size: 10 },
  ],
  profiles: [{ id: "core", display_name: "Core", default: true, components: ["core"] }],
  coding_environments: [
    { id: "claude_code", display_name: "Claude Code", description: null, default_primary: true },
    { id: "codex", display_name: "Codex", description: null, default_primary: false },
  ],
  unavailable_coding_environments: [],
};

/** A preview with the Integrations catalogs of manifest format 6. */
const integrationsPreview: SourcePreview = {
  ...preview,
  components: [
    ...preview.components,
    { id: "workflow.portraits.core", display_name: "Portrait contract", description: null, category: "workflow", optional: true, coding_environment: null, platforms: ["all"], dependencies: [], file_count: 1, total_size: 1 },
  ],
  image_generation: {
    default_provider: "hoi4_imagegen",
    providers: [
      { id: "hoi4_imagegen", display_name: "HOI4 image generation (hoi4-imagegen)", description: "One tool for every asset family.", route_kind: "release_binary", auth_method: "chatgpt_login", supported_coding_environments: ["claude_code", "codex"], backends: [
        { id: "chatgpt_login", display_name: "ChatGPT sign-in", default: true, credential_field: null, settings: [] },
        { id: "openai", display_name: "OpenAI", default: false, credential_field: "openai_api_key", settings: [] },
        { id: "comfyui", display_name: "ComfyUI", default: false, credential_field: "comfyui_api_key", settings: [{ key: "providers.comfyui.endpoint", kind: "url", required: true, default: "http://127.0.0.1:8188" }, { key: "providers.comfyui.workflow", kind: "project_path", required: false, default: null }] },
      ] },
      { id: "none", display_name: "No image provider", route_kind: "manual", supported_coding_environments: ["claude_code", "codex"] },
      { id: "openai_api", display_name: "OpenAI Images", route_kind: "stdio_adapter", auth_method: "api_key_vault", supported_models: ["gpt-image-2"], supported_coding_environments: ["claude_code", "codex"], replaced_by: { backend: "openai" } },
      { id: "codex_native", display_name: "Codex image generation", route_kind: "native", requires_primary_coding_environment: "codex", supported_coding_environments: ["codex"] },
    ],
  },
  live_testing: { providers: [{ id: "hoi4_live_tools", display_name: "HOI4 Live Tools", description: "Game interface, console, log and save tools.", requirements: ["Windows or macOS"] }, { id: "none", display_name: "None" }] },
};

const existingSetup: ExistingSetup = {
  valid: true,
  project_id: "demo_mod",
  installed_at: "2026-10-01T00:00:00Z",
  updated_at: null,
  source: { mode: "pinned_commit", revision: COMMIT, requested_ref: COMMIT },
  primary_coding_environment: "codex",
  additional_coding_environments: ["claude_code"],
  components: ["core", "workflow.super_events"],
  image_generation: null,
  live_testing: null,
  portrait_pipeline: null,
  file_count: 42,
};

type Answers = { [Op in Operation]: (args: CoreOperations[Op]["args"]) => CoreOperations[Op]["result"] };

/** A fake core that answers like the WebAssembly worker. */
function fakeCore(overrides: Partial<Answers> = {}) {
  const calls: Array<{ op: Operation; args: unknown }> = [];
  const answers: Answers = {
    reset: () => null,
    addFiles: (args: CoreOperations["addFiles"]["args"]) => args.files.length,
    scan: () => ({ findings: [], detected: [{ key: "primary_namespace", value: "demo", reason: "events" }], descriptor: { name: "Demo Mod" }, stats: { files_indexed: 2, directories_indexed: 1, samples_read: 2, bytes_read: 10, excluded_entries: 0, coverage: "complete" }, issues: [] }),
    openSource: () => null,
    preview: () => preview,
    select: () => ({ components: ["core"], unsupported: [], files: [{ component_id: "core", source_path: "AGENTS.md", destination: "AGENTS.md", expected_sha256: "a".repeat(64), expected_size: 1 }] }),
    download: () => 1,
    export: () => [
      { path: "AGENTS.md", component_id: "core", action: "create", incoming_sha256: "a".repeat(64), local_sha256: null, size: 1 },
      { path: "README.md", component_id: "project.readme", action: "conflict", incoming_sha256: "b".repeat(64), local_sha256: "c".repeat(64), size: 2 },
    ],
    exportRemoval: () => [
      { path: ".claude/skills/demo/SKILL.md", component_id: "core.skills", action: "remove", incoming_sha256: "a".repeat(64), local_sha256: "a".repeat(64), size: 1 },
      { path: "AGENTS.md", component_id: "core.agents", action: "release", incoming_sha256: "a".repeat(64), local_sha256: "b".repeat(64), size: 1 },
    ],
    compare: (args: CoreOperations["compare"]["args"]) => ({ path: args.path, incoming: "incoming text", local: "my text", binary: false }),
    fetchBases: () => ({ loaded: [], failed: [] }),
    merge: () => "merged text",
    readiness: () => [
      { id: "descriptor", label: "Descriptor", state: "pass", detail: "descriptor.mod names the mod for the launcher." },
      { id: "mcp.hoi4_agent_tools", label: "HOI4 Agent Tools", state: "action", detail: "Install the tools once." },
    ],
    launcher: () => "name=\"Demo Mod\"\npath=\"mod/demo_mod\"\n",
    zip: () => new ArrayBuffer(4),
    evidence: () => [],
    registry: () => ({ source_revision: COMMIT, manifest_sha256: "d".repeat(64), component_ids: ["workflow.super_events"] }),
    contextDocument: (args: CoreOperations["contextDocument"]["args"]) => ({ id: `doc-${args.number}`, name: args.name, size: 12, reference: `context-${args.number}`, evidence_path: `@context/${args.number}-${args.name.toLowerCase()}`, excerpt: "Lore notes.", excerpt_sha256: "f".repeat(64), truncated: false, redacted: false, copyable: true }),
    assistantTurn: () => ({ inputSha256: "e".repeat(64), headers: [["content-type", "application/json"]], body: { model: "claude-haiku-5-5" } }),
    assistantReply: () => ({
      analysis: {
        analysis_id: "f2a1c1de-0000-4000-8000-000000000000",
        project_summary: "A grand strategy overhaul of the Balkans.",
        proposals: [
          { key: "display_name", value: "Iron Dawn", confidence: 0.9, reason: "", evidence_refs: [] },
          { key: "project_id", value: "suggested_id", confidence: 0.9, reason: "", evidence_refs: [] },
          { key: "primary_namespace", value: "suggested_ns", confidence: 0.9, reason: "", evidence_refs: [] },
          { key: "localisation_convention", value: "English and German YAML with BOM.", confidence: 0.9, reason: "", evidence_refs: [] },
          { key: "project_description", value: "Balkan nations rise in 1936.", confidence: 0.8, reason: "", evidence_refs: [] },
          { key: "descriptor_tags", value: ["Events", "Not a tag"], confidence: 0.8, reason: "", evidence_refs: [] },
        ],
        component_recommendations: [{ component_id: "workflow.super_events", recommendation: "recommended", reason: "Story events." }],
        warnings: [],
      },
    }),
    ...overrides,
  } as never;
  const worker = {
    onmessage: null as ((event: MessageEvent<WorkerMessage>) => void) | null,
    postMessage(request: { id: number; op: Operation; args: never }) {
      calls.push({ op: request.op, args: request.args });
      queueMicrotask(() => {
        try {
          const result = (answers[request.op] as (args: never) => unknown)(request.args);
          worker.onmessage?.({ data: { kind: "result", id: request.id, ok: true, result } } as MessageEvent<WorkerMessage>);
        } catch (error) {
          worker.onmessage?.({ data: { kind: "result", id: request.id, ok: false, error: (error as Error).message } } as MessageEvent<WorkerMessage>);
        }
      });
    },
    terminate: vi.fn(),
  };
  return { client: createCoreClient(worker) as CoreClient, calls };
}

function stubGitHub(provider: (init: RequestInit) => Response | Promise<Response> = () => new Response("{}", { status: 200 })) {
  const providerCalls: RequestInit[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith("https://api.anthropic.com/")) {
      providerCalls.push(init!);
      return provider(init!);
    }
    if (url.endsWith("/Agentic-HOI4-Modding")) return new Response(JSON.stringify({ default_branch: "main" }), { status: 200 });
    if (url.includes("/commits/")) return new Response(JSON.stringify({ sha: COMMIT }), { status: 200 });
    if (url.includes("raw.githubusercontent.com")) return new Response("{}", { status: 200 });
    return new Response("not found", { status: 404 });
  }));
  return providerCalls;
}

function stubDownloads() {
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:zip"), revokeObjectURL: vi.fn() }));
  return vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
}

/** Fill in the setup assistant on the Project step. */
function chooseAssistant(key = "sk-ant-test") {
  fireEvent.change(screen.getByLabelText("AI provider"), { target: { value: "claude" } });
  fireEvent.change(screen.getByLabelText("API key"), { target: { value: key } });
}

/** A new mod through the assistant up to the reviewed details. */
async function describeNewMod() {
  fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
  chooseAssistant();
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(screen.getByRole("heading", { name: "Describe the mod" })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Iron Dawn" } });
  fireEvent.change(screen.getByLabelText("What the mod is about"), { target: { value: "Balkan nations rise in 1936 through events and decisions." } });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(await screen.findByRole("heading", { name: "Project identity" })).toBeInTheDocument();
}

/** The folder input, which the Import card opens. */
function folderInput(container: HTMLElement): HTMLInputElement {
  if (!container.querySelector("input[type=file]")) fireEvent.click(within(container).getByRole("button", { name: /Import existing mod/ }));
  return container.querySelector<HTMLInputElement>("input[type=file]")!;
}

function pickFolder(container: HTMLElement) {
  const file = new File(["name=\"Demo Mod\""], "descriptor.mod");
  Object.defineProperty(file, "webkitRelativePath", { value: "demo_mod/descriptor.mod" });
  fireEvent.change(folderInput(container), { target: { files: [file] } });
}

function scanWithSetup(): CoreOperations["scan"]["result"] {
  return { findings: [], detected: [], descriptor: { name: "Demo Mod" }, stats: null, issues: [], existing_setup: existingSetup };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// jsdom has no folder support; the supported browsers do.
beforeAll(() => {
  Object.defineProperty(HTMLInputElement.prototype, "webkitdirectory", { value: false, configurable: true, writable: true });
});

describe("web edition", () => {
  it("shows the ChaosX Bot chat launcher on the start screen", async () => {
    stubGitHub();
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    expect(await screen.findByRole("button", { name: "Chat with ChaosX Bot" })).toBeInTheDocument();
  });

  it("needs a setup assistant before the setup starts", () => {
    stubGitHub();
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    expect(screen.getByRole("button", { name: /Create new mod/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("AI provider")).toHaveValue(BROWSER_PROVIDERS[0].id);
    if (FREE_PROVIDER) {
      // The free route needs no account or key.
      expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
      expect(screen.queryByLabelText("API key")).toBeNull();
    } else {
      expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Continue" })).toHaveAttribute("title", "Sign in with OpenRouter or enter an API key.");
      expect(screen.getByRole("button", { name: "Sign in with OpenRouter" })).toBeInTheDocument();
    }
    fireEvent.change(screen.getByLabelText("AI provider"), { target: { value: "claude" } });
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Continue" })).toHaveAttribute("title", "Enter your Claude API key.");
    expect(screen.getByLabelText("Model")).toHaveValue("claude-haiku-5-5");
    chooseAssistant();
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "bad model" } });
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });

  it("expands a rough brief with the magic wand and can undo it", async () => {
    const providerCalls = stubGitHub(() => new Response('{"content":[]}', { status: 200 }));
    const { client, calls } = fakeCore({
      descriptionTurn: () => ({ headers: [["content-type", "application/json"]], body: { model: "claude-haiku-5-5" } }),
      descriptionReply: () => ({ description: "A thorough Balkans mod set in 1936." }),
    });
    render(<WebApp client={client} />);
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    chooseAssistant();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("heading", { name: "Describe the mod" })).toBeInTheDocument();
    const brief = screen.getByLabelText("What the mod is about");
    expect(screen.getByRole("button", { name: "Expand description" })).toBeDisabled();
    fireEvent.change(brief, { target: { value: "balkans 1936" } });
    fireEvent.click(screen.getByRole("button", { name: "Expand description" }));
    await waitFor(() => expect(brief).toHaveValue("A thorough Balkans mod set in 1936."));
    expect(screen.getByText(/Suggested by Claude/)).toBeInTheDocument();
    expect(providerCalls).toHaveLength(1);
    expect(calls.find((call) => call.op === "descriptionTurn")?.args).toMatchObject({ note: "balkans 1936" });
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(brief).toHaveValue("balkans 1936");
  });

  it("keeps the brief when the wand's draft is refused", async () => {
    stubGitHub(() => new Response('{"content":[]}', { status: 200 }));
    const { client } = fakeCore({
      descriptionTurn: () => ({ headers: [], body: {} }),
      descriptionReply: () => ({ error: "The draft attributes text to an AI tool" }),
    });
    render(<WebApp client={client} />);
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    chooseAssistant();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    const brief = screen.getByLabelText("What the mod is about");
    fireEvent.change(brief, { target: { value: "balkans 1936" } });
    fireEvent.click(screen.getByRole("button", { name: "Expand description" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("not usable");
    expect(brief).toHaveValue("balkans 1936");
  });

  it("prepares a new mod with the assistant and downloads a ZIP without uploading files", async () => {
    const providerCalls = stubGitHub();
    const click = stubDownloads();
    const { client, calls } = fakeCore();
    render(<WebApp client={client} />);
    await describeNewMod();

    // Every value comes from the assistant; the user only reviews.
    expect(screen.getByLabelText(/Mod name/)).toHaveValue("Iron Dawn");
    expect(screen.getByLabelText(/Mod ID/)).toHaveValue("suggested_id");
    expect(screen.getByLabelText(/Event namespace/)).toHaveValue("suggested_ns");
    expect(screen.getByLabelText(/^Description/)).toHaveValue("Balkan nations rise in 1936.");
    expect(screen.getByRole("checkbox", { name: "Events" })).toBeChecked();
    expect(screen.getByText("A grand strategy overhaul of the Balkans.")).toBeInTheDocument();
    expect(providerCalls).toHaveLength(1);
    expect((providerCalls[0].headers as Headers).get("x-api-key")).toBe("sk-ant-test");
    const turn = calls.find((call) => call.op === "assistantTurn")!.args as CoreOperations["assistantTurn"]["args"];
    expect(turn.request.brief).toBe("Balkan nations rise in 1936 through events and decisions.");
    expect(turn.request.constraints).toMatchObject({ requested_mod_name: "Iron Dawn", component_registry: { component_ids: ["workflow.super_events"] } });

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Choose what to install" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Claude Code/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Codex/ })).not.toBeChecked();
    // With one client ticked there is no main client to choose.
    expect(screen.queryByLabelText("Main client")).toBeNull();
    // The assistant's recommendation is preselected.
    expect(screen.getByRole("checkbox", { name: /Super Events workflow/ })).toBeChecked();
    expect(screen.getByText(/Recommended by Claude/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /3D models workflow/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Download and review" }));

    expect(await screen.findByRole("heading", { name: "Review changes" })).toBeInTheDocument();
    const exported = calls.find((call) => call.op === "export")!.args as CoreOperations["export"]["args"];
    expect(exported.existing).toBe(false);
    expect(exported.request.identity).toMatchObject({ displayName: "Iron Dawn", projectId: "suggested_id" });
    expect(exported.request.assistant).toMatchObject({ provider: "claude", endpoint: "https://api.anthropic.com/v1/messages" });
    const select = calls.find((call) => call.op === "select")!.args as CoreOperations["select"]["args"];
    expect(select.request.selectedComponents).toContain("workflow.super_events");
    expect(select.request.selectedComponents).not.toContain("workflow.3d");

    fireEvent.click(screen.getByRole("button", { name: "Download ZIP" }));
    expect(await screen.findByRole("heading", { name: /ZIP downloaded$/, level: 1 })).toBeInTheDocument();
    expect(click).toHaveBeenCalled();
    const zip = calls.find((call) => call.op === "zip")!.args as CoreOperations["zip"]["args"];
    expect(zip.decisions).toEqual({ "README.md": "keep" });
    // The checks the desktop's Ready screen would show.
    expect(screen.getByText("HOI4 Agent Tools", { ignore: "script, style, .video-subtitle" })).toBeInTheDocument();
    expect(screen.getAllByText("To do").length).toBeGreaterThan(0);
    const hosts = (vi.mocked(fetch).mock.calls as unknown as Array<[string]>).map(([url]) => new URL(url).host);
    expect(new Set(hosts)).toEqual(new Set(["api.github.com", "raw.githubusercontent.com", "api.anthropic.com"]));
    expect(JSON.stringify(calls)).not.toContain("sk-ant-test");
  });

  it("imports a folder, keeps what the folder decides, and lets the user choose per conflict", async () => {
    stubGitHub();
    const { client, calls } = fakeCore({
      scan: () => ({ findings: [], detected: [{ key: "display_name", value: "Demo Mod", reason: "descriptor" }, { key: "primary_namespace", value: "demo", reason: "events" }], descriptor: { name: "Demo Mod" }, stats: { files_indexed: 2, directories_indexed: 1, samples_read: 2, bytes_read: 10, excluded_entries: 0, coverage: "complete" }, issues: [] }),
      evidence: () => [{ reference: "profile.detected", path: "@scan/profile/detected", excerpt: "[]", excerpt_sha256: "0".repeat(64), confidence: 1 }],
    });
    const { container } = render(<WebApp client={client} />);
    pickFolder(container);
    expect(await screen.findByText("demo_mod")).toBeInTheDocument();
    expect(screen.getByText(/primary namespace/)).toBeInTheDocument();
    chooseAssistant();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("heading", { name: "Project identity" })).toBeInTheDocument();
    // An existing mod is described by its folder: the rail has no Describe step.
    expect(within(screen.getByRole("navigation", { name: "Setup steps" })).queryByText("Describe")).toBeNull();
    expect(screen.getByLabelText(/Mod name/)).toHaveValue("Demo Mod");
    expect(screen.getByLabelText(/Event namespace/)).toHaveValue("demo");
    expect(screen.getByLabelText(/Mod ID/)).toHaveValue("demo_mod");
    expect(screen.getByLabelText(/^Description/)).toHaveValue("Balkan nations rise in 1936.");
    expect(screen.getByText("English and German YAML with BOM.")).toBeInTheDocument();
    expect(screen.getByText(/What Claude received \(1 scan findings\)/)).toBeInTheDocument();
    const turn = calls.find((call) => call.op === "assistantTurn")!.args as CoreOperations["assistantTurn"]["args"];
    expect(turn.request.mode).toBe("existing_project_semantics");
    expect(turn.request.evidence.map((item) => item.reference)).toEqual(["profile.detected"]);

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { name: "Start a mod project" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Project identity" });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Download and review" }));
    expect(await screen.findByRole("button", { name: "Compare" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    expect(await screen.findByText("my text")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Use the setup's version" }));
    fireEvent.click(screen.getByRole("radio", { name: /A full copy/ }));

    stubDownloads();
    fireEvent.click(screen.getByRole("button", { name: "Download ZIP" }));
    await screen.findByRole("heading", { name: /ZIP downloaded$/, level: 1 });
    expect(calls.find((call) => call.op === "export")!.args).toMatchObject({ existing: true, request: { identity: { projectId: "demo_mod" } } });
    expect(calls.find((call) => call.op === "zip")!.args).toMatchObject({ decisions: { "README.md": "replace" }, layout: "full_copy" });
    // An existing mod can get its launcher file.
    fireEvent.click(screen.getByRole("button", { name: "Download launcher file" }));
    await waitFor(() => expect(calls.some((call) => call.op === "launcher")).toBe(true));
    expect(calls.find((call) => call.op === "launcher")!.args).toEqual({ folder: "demo_mod" });
  });

  it("leaves out excluded findings and sends included documents as context", async () => {
    stubGitHub();
    const { client, calls } = fakeCore({
      scan: () => ({ findings: [{ id: "profile.structure", key: "project_structure", value: "Events and decisions", status: "accepted" }, { id: "descriptor.name", key: "mod_name", value: "Demo Mod", status: "accepted" }], detected: [], descriptor: { name: "Demo Mod" }, stats: null, issues: [] }),
      evidence: (args) => [{ reference: "descriptor.name", path: "descriptor.mod", excerpt: "Demo Mod", excerpt_sha256: "0".repeat(64), confidence: 1 }].filter((item) => !(args.excluded ?? []).includes(item.reference)),
    });
    const { container } = render(<WebApp client={client} />);
    pickFolder(container);
    await screen.findByText("demo_mod");
    fireEvent.click(screen.getByRole("checkbox", { name: /Mod name/ }));
    const documents = container.querySelector<HTMLInputElement>("input[accept*='.md']")!;
    fireEvent.change(documents, { target: { files: [new File(["Lore notes."], "Lore.md")] } });
    expect(await screen.findByText("Lore.md")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /Keep a copy/ }));
    chooseAssistant();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Project identity" });
    const evidence = calls.find((call) => call.op === "evidence")!.args as CoreOperations["evidence"]["args"];
    expect(evidence.excluded).toEqual(["descriptor.name"]);
    const turn = calls.find((call) => call.op === "assistantTurn")!.args as CoreOperations["assistantTurn"]["args"];
    expect(turn.request.evidence.map((item) => item.reference)).toEqual(["context-1"]);
    expect(turn.request.evidence[0].path).toBe("@context/1-lore.md");

    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Download and review" }));
    await screen.findByRole("heading", { name: "Review changes" });
    const exported = calls.find((call) => call.op === "export")!.args as CoreOperations["export"]["args"];
    expect(exported.request.contextDocuments).toEqual([{ name: "Lore.md", data: btoa("Lore notes.") }]);
  });

  it("repairs an existing setup without the assistant, using the recorded choices", async () => {
    stubGitHub();
    const { client, calls } = fakeCore({ scan: scanWithSetup });
    const { container } = render(<WebApp client={client} />);
    pickFolder(container);
    expect(await screen.findByRole("heading", { name: "Existing setup found" })).toBeInTheDocument();
    // Maintenance keeps the recorded identity and needs no API key.
    expect(screen.queryByLabelText("API key")).toBeNull();
    expect(screen.getByRole("radio", { name: /^Update/ })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: /^Repair/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Review changes" })).toBeInTheDocument();
    const select = calls.find((call) => call.op === "select")!.args as CoreOperations["select"]["args"];
    expect(select.request).toMatchObject({ primaryCodingEnvironment: "codex", additionalCodingEnvironments: ["claude_code"] });
    expect(select.request.selectedComponents).toContain("workflow.super_events");
    const exported = calls.find((call) => call.op === "export")!.args as CoreOperations["export"]["args"];
    expect(exported.request.maintenance).toBe("repair");
    expect(exported.request.identity).toBeUndefined();
    const opened = calls.find((call) => call.op === "openSource")!.args as CoreOperations["openSource"]["args"];
    expect(opened).toMatchObject({ revision: COMMIT, mode: "pinned_commit" });
    expect(calls.some((call) => call.op === "assistantTurn")).toBe(false);
  });

  it("removes a setup by listing untouched files for deletion", async () => {
    stubGitHub();
    const { client, calls } = fakeCore({ scan: scanWithSetup });
    const { container } = render(<WebApp client={client} />);
    pickFolder(container);
    await screen.findByRole("heading", { name: "Existing setup found" });
    fireEvent.click(screen.getByRole("radio", { name: /Remove the setup/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Review changes" })).toBeInTheDocument();
    expect(screen.getByText(/To delete \(1\)/)).toBeInTheDocument();
    expect(screen.getByText(/Left alone \(1\)/)).toBeInTheDocument();
    stubDownloads();
    fireEvent.click(screen.getByRole("button", { name: "Download ZIP" }));
    await screen.findByRole("heading", { name: /ZIP downloaded$/, level: 1 });
    expect(calls.some((call) => call.op === "exportRemoval")).toBe(true);
    expect(calls.some((call) => call.op === "select")).toBe(false);
  });

  it("leaves setups with desktop-only workflows to the desktop app, except removal", async () => {
    stubGitHub();
    const { client } = fakeCore({ scan: () => ({ ...scanWithSetup(), existing_setup: { ...existingSetup, desktop_only: "This setup uses the 3D models workflow, which only the desktop app can maintain." } }) });
    const { container } = render(<WebApp client={client} />);
    pickFolder(container);
    await screen.findByRole("heading", { name: "Existing setup found" });
    expect(screen.getByText(/only the desktop app can maintain/)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^Update/ })).toBeDisabled();
    expect(screen.getByRole("radio", { name: /^Set up again/ })).toBeDisabled();
    expect(screen.getByRole("radio", { name: /Remove the setup/ })).toBeChecked();
  });

  it("previews a three-way merge before it can be chosen", async () => {
    stubGitHub();
    const { client, calls } = fakeCore({
      scan: scanWithSetup,
      export: () => [{ path: "CLAUDE.md", component_id: "core.claude.instructions", action: "conflict", incoming_sha256: "b".repeat(64), local_sha256: "c".repeat(64), size: 2, mergeable: true }],
      compare: (args) => ({ path: args.path, incoming: "incoming text", local: "my text", base: "base text", merged: "merged text", binary: false }),
    });
    const { container } = render(<WebApp client={client} />);
    pickFolder(container);
    await screen.findByRole("heading", { name: "Existing setup found" });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Choose what to install" })).toBeInTheDocument();
    expect(screen.getByLabelText("Main client")).toHaveValue("codex");
    expect(screen.getByRole("checkbox", { name: /Claude Code/ })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Download and review" }));
    await screen.findByRole("heading", { name: "Review changes" });
    expect(calls.some((call) => call.op === "fetchBases")).toBe(true);
    expect(screen.getByRole("radio", { name: "Merge" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Preview merge" }));
    expect(await screen.findByText("merged text")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Merge" }));
    stubDownloads();
    fireEvent.click(screen.getByRole("button", { name: "Download ZIP" }));
    await screen.findByRole("heading", { name: /ZIP downloaded$/, level: 1 });
    expect(calls.find((call) => call.op === "zip")!.args).toMatchObject({ decisions: { "CLAUDE.md": "merge" } });
    const exported = calls.find((call) => call.op === "export")!.args as CoreOperations["export"]["args"];
    expect(exported.request.maintenance).toBe("update");
  });

  /** An existing mod through the assistant to the change review. */
  async function existingToReview(overrides: Parameters<typeof fakeCore>[0]) {
    stubGitHub();
    const core = fakeCore({ evidence: () => [{ reference: "profile.detected", path: "@scan/profile/detected", excerpt: "[]", excerpt_sha256: "0".repeat(64), confidence: 1 }], ...overrides });
    const rendered = render(<WebApp client={core.client} />);
    pickFolder(rendered.container);
    await screen.findByText("demo_mod");
    chooseAssistant();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Project identity" });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Download and review" }));
    await screen.findByRole("heading", { name: "Review changes" });
    return core;
  }

  const countItem = (text: string) => screen.getByText((_, element) => element?.tagName === "LI" && element.textContent === text);
  const entry = (path: string, component_id: string, action: CoreOperations["export"]["result"][number]["action"]) => ({ path, component_id, action, incoming_sha256: "b".repeat(64), local_sha256: action === "create" ? null : "c".repeat(64), size: 2 });

  it("keeps the mod's own descriptor and README without asking, and still asks about anything else", async () => {
    const { calls } = await existingToReview({
      export: () => [
        entry("AGENTS.md", "core.agents", "create"),
        entry("descriptor.mod", "project.descriptor", "conflict"),
        entry("README.md", "project.readme", "conflict"),
        entry("thumbnail.png", "project.thumbnail", "conflict"),
      ],
    });
    // Only the thumbnail the user chose needs a decision.
    expect(countItem("Conflicts: 1 file differs from the setup's version. Choose for each one.")).toBeInTheDocument();
    expect(countItem("Skip: 2 files already in your mod stay as they are.")).toBeInTheDocument();
    expect(screen.getByText("Your own files, kept as they are (2)")).toBeInTheDocument();
    expect(screen.getByText(/The setup's version is a new descriptor/)).toBeInTheDocument();
    // Every file defaults to keeping the user's version.
    expect(screen.getAllByRole("radio", { name: "Keep mine" }).every((radio) => (radio as HTMLInputElement).checked)).toBe(true);
    stubDownloads();
    fireEvent.click(screen.getByRole("button", { name: "Download ZIP" }));
    await screen.findByRole("heading", { name: /ZIP downloaded$/, level: 1 });
    expect(calls.find((call) => call.op === "zip")!.args).toMatchObject({ decisions: { "descriptor.mod": "keep", "README.md": "keep", "thumbnail.png": "keep" } });
  });

  it("asks about an unreadable descriptor and carries the mod's own version into the one it offers", async () => {
    const { calls } = await existingToReview({
      scan: () => ({ findings: [], detected: [{ key: "primary_namespace", value: "demo", reason: "events" }], descriptor: null, stats: null, issues: [] }),
      export: () => [entry("descriptor.mod", "project.descriptor", "conflict")],
    });
    expect(countItem("Conflicts: 1 file differs from the setup's version. Choose for each one.")).toBeInTheDocument();
    expect(screen.queryByText(/already in your mod stay/)).toBeNull();
    expect((calls.find((call) => call.op === "export")!.args as CoreOperations["export"]["args"]).request.identity).not.toHaveProperty("version");
  });

  it("offers the descriptor's version and game version, not new defaults", async () => {
    const { calls } = await existingToReview({
      scan: () => ({ findings: [], detected: [{ key: "primary_namespace", value: "demo", reason: "events" }], descriptor: { name: "Demo Mod", version: "1.2", supported_version: "1.12.*" }, stats: null, issues: [] }),
      export: () => [entry("AGENTS.md", "core.agents", "create")],
    });
    const request = (calls.find((call) => call.op === "export")!.args as CoreOperations["export"]["args"]).request;
    expect(request.identity).toMatchObject({ version: "1.2", supportedGameVersion: "1.12.*" });
  });

  it("explains a merge that cannot be done in plain words", async () => {
    stubGitHub();
    const { client } = fakeCore({
      scan: scanWithSetup,
      export: () => [{ ...entry("CLAUDE.md", "core.claude.instructions", "conflict"), mergeable: true }],
      merge: () => { throw new Error("merge error: non-overlapping line merge could not be proven safe"); },
    });
    const { container } = render(<WebApp client={client} />);
    pickFolder(container);
    await screen.findByRole("heading", { name: "Existing setup found" });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Choose what to install" });
    fireEvent.click(screen.getByRole("button", { name: "Download and review" }));
    await screen.findByRole("heading", { name: "Review changes" });
    fireEvent.click(screen.getByRole("button", { name: "Preview merge" }));
    expect(await screen.findByText(/too close together to combine safely/)).toBeInTheDocument();
    expect(screen.queryByText(/proven safe/)).toBeNull();
  });

  it("names the file that could not be read when a folder is imported", async () => {
    stubGitHub();
    const { client } = fakeCore();
    const { container } = render(<WebApp client={client} />);
    const file = new File(["x"], "locked.txt");
    Object.defineProperty(file, "webkitRelativePath", { value: "demo_mod/common/locked.txt" });
    Object.defineProperty(file, "arrayBuffer", { value: () => Promise.reject(new Error("The requested file could not be read.")) });
    fireEvent.change(folderInput(container), { target: { files: [file] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("common/locked.txt could not be read");
  });

  it("says when the dropped folder has no descriptor.mod", async () => {
    stubGitHub();
    const { client } = fakeCore({ scan: () => ({ findings: [], detected: [], descriptor: null, stats: null, issues: [] }) });
    const { container } = render(<WebApp client={client} />);
    pickFolder(container);
    expect(await screen.findByRole("heading", { name: /descriptor.mod could not be read/ })).toBeInTheDocument();
    expect(screen.getByText(/The setup offers a new one/)).toBeInTheDocument();
    cleanup();
    const other = render(<WebApp client={fakeCore({ scan: () => ({ findings: [], detected: [], descriptor: null, stats: null, issues: [] }) }).client} />);
    const file = new File(["x"], "events.txt");
    Object.defineProperty(file, "webkitRelativePath", { value: "mods/events/events.txt" });
    fireEvent.change(folderInput(other.container), { target: { files: [file] } });
    expect(await screen.findByText(/no descriptor.mod at its top level/)).toBeInTheDocument();
  });

  it("warns before a reload discards work in progress, and not otherwise", async () => {
    stubGitHub();
    const { client } = fakeCore();
    const { container } = render(<WebApp client={client} />);
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    pickFolder(container);
    await screen.findByText("demo_mod");
    // The handler is registered by an effect that runs just after the page updates.
    await waitFor(() => expect(leave()).toBe(true));
  });

  it("starts the next mod from a clean page, keeping only the assistant choice", async () => {
    await existingToReview({ export: () => [entry("AGENTS.md", "core.agents", "create")] });
    stubDownloads();
    fireEvent.click(screen.getByRole("button", { name: "Download ZIP" }));
    await screen.findByRole("heading", { name: /ZIP downloaded$/, level: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Prepare another mod" }));
    expect(screen.getByRole("heading", { name: "Start a mod project" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Scan result" })).toBeNull();
    expect(screen.queryByText("demo_mod")).toBeNull();
    expect(screen.getByRole("button", { name: /Create new mod/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByLabelText("AI provider")).toHaveValue("claude");
  });

  it("chooses image, portrait, and live-testing integrations", async () => {
    stubGitHub();
    const { client, calls } = fakeCore({ preview: () => integrationsPreview });
    render(<WebApp client={client} />);
    await describeNewMod();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Choose what to install" });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Choose integrations" })).toBeInTheDocument();
    // One checkbox installs hoi4-imagegen; the ChatGPT sign-in is the default backend; older providers are not listed.
    expect(screen.getByRole("checkbox", { name: /Install hoi4-imagegen/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /ChatGPT sign-in/ })).toBeChecked();
    expect(screen.queryByText("Codex image generation")).toBeNull();
    expect(screen.queryByText(/More image providers/)).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "OpenAI" }));
    expect(screen.getByText(/credential store, which a browser cannot reach/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Get the desktop app/ }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("radio", { name: "ComfyUI on this computer" }));
    // The browser cannot install a server, so live testing offers HOI4 Live Tools as a desktop-only choice.
    expect(screen.getByRole("radio", { name: /HOI4 Live Tools/ })).toBeDisabled();
    expect(within(screen.getByRole("radiogroup", { name: /live testing/i })).getByRole("radio", { name: "Off" })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: /Linux game/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Download and review" }));
    await screen.findByRole("heading", { name: "Review changes" });
    const select = calls.find((call) => call.op === "select")!.args as CoreOperations["select"]["args"];
    expect(select.request.imageGeneration).toEqual({ primary_provider: "hoi4_imagegen", additional_providers: [], route_settings: { hoi4_imagegen: { backend: "chatgpt_login", also: "openai" } } });
    expect(select.request.portrait).toMatchObject({ provider: "local" });
    expect(select.request.liveTesting).toEqual({ provider: "none" });
  });

  it("repairs a setup that an earlier release recorded with a live testing option that no longer exists", async () => {
    stubGitHub();
    const recorded = { ...existingSetup, live_testing: { provider: RETIRED_LIVE_PROVIDER, ...RETIRED_LIVE_KEYS } };
    const { client, calls } = fakeCore({ scan: () => ({ ...scanWithSetup(), existing_setup: recorded }) });
    const { container } = render(<WebApp client={client} />);
    pickFolder(container);
    expect(await screen.findByRole("heading", { name: "Existing setup found" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /^Repair/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Review changes" })).toBeInTheDocument();
    const select = calls.find((call) => call.op === "select")!.args as CoreOperations["select"]["args"];
    expect(select.request.liveTesting).toEqual({ provider: "none" });
  });

  it("refuses an unsafe local image server address before downloading", async () => {
    stubGitHub();
    const comfy: SourcePreview = integrationsPreview;
    const { client, calls } = fakeCore({ preview: () => comfy });
    render(<WebApp client={client} />);
    await describeNewMod();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Choose what to install" });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Choose integrations" });
    fireEvent.click(screen.getByRole("checkbox", { name: "ComfyUI" }));
    fireEvent.change(screen.getByLabelText("ComfyUI: Endpoint"), { target: { value: "http://192.168.1.4:8188" } });
    expect(screen.getByRole("button", { name: "Download and review" })).toBeDisabled();
    expect(calls.some((call) => call.op === "select")).toBe(false);
  });

  it("asks again without overriding what the user changed", async () => {
    const providerCalls = stubGitHub();
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    await describeNewMod();
    fireEvent.change(screen.getByLabelText(/Mod ID/), { target: { value: "my_id" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask Claude again" }));
    await waitFor(() => expect(providerCalls).toHaveLength(2));
    await screen.findByRole("heading", { name: "Project identity" });
    expect(screen.getByLabelText(/Mod ID/)).toHaveValue("my_id");
    expect(screen.getByLabelText(/Event namespace/)).toHaveValue("suggested_ns");
  });

  it("keeps the user on the step when the assistant refuses the key", async () => {
    stubGitHub(() => new Response("{}", { status: 401 }));
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    chooseAssistant("wrong-key");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Iron Dawn" } });
    fireEvent.change(screen.getByLabelText("What the mod is about"), { target: { value: "Balkan nations rise." } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("did not accept the API key");
    expect(screen.getByRole("heading", { name: "Describe the mod" })).toBeInTheDocument();
    expect(screen.getByLabelText("What the mod is about")).toHaveValue("Balkan nations rise.");
  });

  const byHand = () => screen.queryByRole("button", { name: "Fill in myself" });
  const scanned = () => [{ reference: "profile.detected", path: "@scan/profile/detected", excerpt: "[]", excerpt_sha256: "0".repeat(64), confidence: 1 }];

  it("never offers to fill in by hand before the assistant has failed", async () => {
    let respond!: (response: Response) => void;
    const providerCalls = stubGitHub(() => new Promise<Response>((resolve) => { respond = resolve; }));
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    expect(byHand()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    expect(byHand()).toBeNull();
    chooseAssistant("");
    expect(byHand()).toBeNull();
    chooseAssistant();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(byHand()).toBeNull();
    fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Iron Dawn" } });
    fireEvent.change(screen.getByLabelText("What the mod is about"), { target: { value: "Balkan nations rise." } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(providerCalls).toHaveLength(1));
    // Still waiting for the answer.
    expect(byHand()).toBeNull();
    respond(new Response("{}", { status: 429 }));
    await screen.findByRole("alert");
    expect(byHand()).toBeInTheDocument();
    // Asking again takes the offer away until that attempt fails too.
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(providerCalls).toHaveLength(2));
    expect(byHand()).toBeNull();
    respond(new Response("{}", { status: 429 }));
    await screen.findByRole("alert");
    expect(byHand()).toBeInTheDocument();
  });

  it("offers to fill in the details when the assistant fails, and goes on to the review without one", async () => {
    const providerCalls = stubGitHub(() => new Response("{}", { status: 429 }));
    stubDownloads();
    const { client, calls } = fakeCore();
    render(<WebApp client={client} />);
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    chooseAssistant();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Iron Dawn" } });
    fireEvent.change(screen.getByLabelText("What the mod is about"), { target: { value: "Balkan nations rise." } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    const row = (await screen.findByRole("alert")).parentElement!;
    fireEvent.click(within(row).getByRole("button", { name: "Fill in myself" }));

    expect(screen.getByRole("heading", { name: "Fill in the details" })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Setup steps" })).queryByText("Describe")).toBeNull();
    expect(screen.getByLabelText(/Mod ID/)).toHaveValue("iron_dawn");
    expect(screen.getByLabelText(/^Description/)).toHaveValue("Balkan nations rise.");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Choose what to install" })).toBeInTheDocument();
    // Nothing is preselected on a recommendation nobody made.
    expect(screen.getByRole("checkbox", { name: /Super Events workflow/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Download and review" }));
    expect(await screen.findByRole("heading", { name: "Review changes" })).toBeInTheDocument();
    const exported = calls.find((call) => call.op === "export")!.args as CoreOperations["export"]["args"];
    expect(exported.request).toMatchObject({ filledByHand: true, description: "Balkan nations rise.", identity: { projectId: "iron_dawn" }, assistant: { provider: "claude" } });
    expect(providerCalls).toHaveLength(1);
    expect(calls.some((call) => call.op === "assistantReply")).toBe(false);
  });

  it("offers the same for an existing mod only after the assistant fails there", async () => {
    const providerCalls = stubGitHub(() => new Response("{}", { status: 429 }));
    stubDownloads();
    let findings: ReturnType<typeof scanned> = [];
    const { client, calls } = fakeCore({ evidence: () => findings });
    const { container } = render(<WebApp client={client} />);
    pickFolder(container);
    expect(await screen.findByText("demo_mod")).toBeInTheDocument();
    chooseAssistant();
    expect(byHand()).toBeNull();
    // Nothing to read is not the assistant failing: it was never asked.
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Include at least one scan finding");
    expect(byHand()).toBeNull();
    expect(providerCalls).toHaveLength(0);

    findings = scanned();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(byHand()).toBeInTheDocument());
    fireEvent.click(byHand()!);
    expect(screen.getByRole("heading", { name: "Fill in the details" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Mod name/)).toHaveValue("Demo Mod");
    expect(screen.getByLabelText(/Mod ID/)).toHaveValue("demo_mod");
    expect(screen.getByLabelText(/Event namespace/)).toHaveValue("demo");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Choose what to install" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download and review" }));
    expect(await screen.findByRole("heading", { name: "Review changes" })).toBeInTheDocument();
    expect(calls.find((call) => call.op === "export")!.args).toMatchObject({ existing: true, request: { filledByHand: true } });
    expect(providerCalls).toHaveLength(1);
  });

  it("says what a kept CLAUDE.md leaves out, and how to install the tools", async () => {
    stubGitHub();
    stubDownloads();
    const { client, calls } = fakeCore({
      // An existing mod goes to the assistant only with something to read.
      evidence: () => [{ reference: "profile.detected", path: "@scan/profile/detected", excerpt: "[]", excerpt_sha256: "0".repeat(64), confidence: 1 }],
      export: () => [
        { path: "AGENTS.md", component_id: "core", action: "create", incoming_sha256: "a".repeat(64), local_sha256: null, size: 1 },
        { path: "CLAUDE.md", component_id: "core", action: "conflict", incoming_sha256: "b".repeat(64), local_sha256: "c".repeat(64), size: 2 },
      ],
    });
    const { container } = render(<WebApp client={client} />);
    pickFolder(container);
    expect(await screen.findByText("demo_mod")).toBeInTheDocument();
    chooseAssistant();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Project identity" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(await screen.findByLabelText("Your computer"), { target: { value: "linux" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Download and review" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Download and review" }));
    expect(await screen.findByText(/AGENTS.md repeats CLAUDE.md/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download ZIP" }));
    expect(await screen.findByRole("heading", { name: /ZIP downloaded$/, level: 1 })).toBeInTheDocument();

    const zip = calls.find((call) => call.op === "zip")!.args as CoreOperations["zip"]["args"];
    expect(zip.nextSteps).toContain("## Next steps");
    expect(zip.nextSteps).toContain("bootstrap_hoi4_agent_tools.py");
    expect(calls.filter((call) => call.op === "readiness").at(-1)!.args).toEqual({ decisions: { "CLAUDE.md": "keep" } });
    expect(screen.getByRole("heading", { name: "Install HOI4 Agent Tools" })).toBeInTheDocument();
    expect(screen.getByText("python3 -I .tools/mcp/bootstrap_hoi4_agent_tools.py")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to review" }));
    expect(screen.getByRole("heading", { name: "Review changes" })).toBeInTheDocument();
  });

  it("says what to do when the assistant is rate limited, and leads back to the choice", async () => {
    stubGitHub(() => new Response("{}", { status: 429 }));
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    chooseAssistant();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Iron Dawn" } });
    fireEvent.change(screen.getByLabelText("What the mod is about"), { target: { value: "Balkan nations rise." } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Try again later, or choose another assistant on the first step");
    expect(alert).toHaveTextContent("your own API key");
    fireEvent.click(screen.getByRole("button", { name: "Choose another assistant" }));
    expect(screen.getByLabelText("AI provider")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(byHand()).toBeNull();
    // What was typed is still there on the way back.
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByLabelText("What the mod is about")).toHaveValue("Balkan nations rise.");
  });

  it("shows a core error and keeps the user on the same step", async () => {
    stubGitHub();
    const { client } = fakeCore({ download: () => { throw new Error("SHA-256 mismatch for AGENTS.md"); } });
    render(<WebApp client={client} />);
    await describeNewMod();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Download and review" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("SHA-256 mismatch");
    // An error that is not the assistant's offers nothing about it.
    expect(screen.queryByRole("button", { name: "Fill in myself" })).toBeNull();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Choose what to install" })).toBeInTheDocument());
  });
  it("says what to do where the browser cannot open a folder, instead of offering the button", () => {
    stubGitHub();
    const prototype = HTMLInputElement.prototype as unknown as Record<string, unknown>;
    const supported = prototype.webkitdirectory;
    delete prototype.webkitdirectory;
    try {
      const { client } = fakeCore();
      render(<WebApp client={client} />);
      fireEvent.click(screen.getByRole("button", { name: /Import existing mod/ }));
      expect(screen.queryByText("Choose folder")).toBeNull();
      expect(screen.getByText(/This browser cannot open a folder/)).toBeInTheDocument();
    } finally {
      Object.defineProperty(HTMLInputElement.prototype, "webkitdirectory", { value: supported, configurable: true, writable: true });
    }
  });

  it("shows the free model as text, not as a field that cannot be typed in", () => {
    if (!FREE_PROVIDER) return;
    stubGitHub();
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    // The relay picks the model, so its fixed route ID is never shown.
    expect(screen.getByText("Best free model, chosen for you")).toBeInTheDocument();
    expect(screen.queryByText(BROWSER_PROVIDERS[0].defaultModel)).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Model" })).toBeNull();
  });
});

describe("web edition, audit fixes", () => {
  const steps = () => screen.getAllByRole("listitem").filter((item) => item.classList.contains("phase-item"));

  it("offers Try again after the step's main button failed, and repeats that action", async () => {
    stubGitHub();
    let attempts = 0;
    const { client } = fakeCore({ download: () => { attempts += 1; if (attempts === 1) throw new Error("GitHub stopped answering."); return 1; } });
    render(<WebApp client={client} />);
    await describeNewMod();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Download and review" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("GitHub stopped answering.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Review changes" })).toBeInTheDocument();
    expect(attempts).toBe(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("offers Try again after the GitHub rate limit, which has no other way forward", async () => {
    let limited = true;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.endsWith("/Agentic-HOI4-Modding") || url.includes("/commits/")) {
        if (limited) return new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0" } });
        return new Response(JSON.stringify(url.includes("/commits/") ? { sha: COMMIT } : { default_branch: "main" }), { status: 200 });
      }
      if (url.includes("raw.githubusercontent.com")) return new Response("{}", { status: 200 });
      return new Response("{}", { status: 200 });
    }));
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Iron Dawn" } });
    fireEvent.change(screen.getByLabelText("What the mod is about"), { target: { value: "Balkan nations rise." } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("GitHub has stopped answering");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy details" })).toBeInTheDocument();
  });

  it("drops an error when the user leaves the step it belongs to", async () => {
    stubGitHub();
    const { client } = fakeCore({ download: () => { throw new Error("SHA-256 mismatch for AGENTS.md"); } });
    render(<WebApp client={client} />);
    await describeNewMod();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Download and review" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("heading", { name: "Project identity" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("names the steps as the desktop does, keeps their number fixed, and marks the current one", async () => {
    stubGitHub();
    const { client } = fakeCore({ preview: () => integrationsPreview });
    render(<WebApp client={client} />);
    const names = () => steps().map((item) => item.textContent?.replace(/^[0-9✓]+/, "").replace(" (done)", ""));
    expect(names()).toEqual(["Project", "Components", "Workflows", "Install", "Ready"]);
    // Home is the start, not a step.
    expect(steps().some((item) => item.getAttribute("aria-current") === "step")).toBe(false);
    // The compact step line is there on Home too, counted from the same list.
    expect(screen.getByText("Start: 5 steps follow")).toBeInTheDocument();
    await describeNewMod();
    expect(steps()).toHaveLength(5);
    expect(screen.getByText("Step 1 of 5: Project")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Choose what to install" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Choose integrations" })).toBeInTheDocument();
    expect(steps()).toHaveLength(5);
    expect(screen.getByText("Step 3 of 5: Workflows")).toBeInTheDocument();
    // The eyebrow above the title is the rail's current step.
    expect(document.querySelector(".eyebrow")).toHaveTextContent("WORKFLOWS");
  });

  it("ends the page with the source and privacy rows, a labelled request list, and no Help strip", () => {
    stubGitHub();
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    const info = screen.getByRole("region", { name: "About this page" });
    expect(info.parentElement?.lastElementChild).toBe(info);
    expect(within(info).getByText("Source")).toBeInTheDocument();
    expect(within(info).getByText("Privacy")).toBeInTheDocument();
    expect(within(info).getByText(/^What this page sent: \d+ requests?$/)).toBeInTheDocument();
    const toggle = within(info).getByRole("button", { name: "Show the list" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const list = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
    expect(list).not.toBeNull();
    expect(list).not.toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveTextContent("Hide the list");
    expect(list).toBeVisible();
    expect(within(list as HTMLElement).getByText(/Your mod files are never sent/)).toBeInTheDocument();
    // The old strip is gone: no Help heading, no summary toggle, and the website link is not repeated.
    expect(screen.queryByRole("heading", { name: "Help" })).toBeNull();
    expect(screen.queryByText(/What this page sent \(/)).toBeNull();
    expect(within(info).queryByRole("link", { name: /hoi4factory\.app/ })).toBeNull();
    // Outside the website build there is no site footer.
    expect(document.querySelector("footer.hf-site-footer")).toBeNull();
  });

  it("ends with the website's own footer on hoi4factory.app/setup/, and renders nothing after it", () => {
    vi.stubEnv("VITE_WEB_EMBEDDED", "1");
    try {
      stubGitHub();
      const { client } = fakeCore();
      render(<WebApp client={client} />);
      const footer = document.querySelector("footer.hf-site-footer") as HTMLElement;
      expect(footer).not.toBeNull();
      // The last element of the scrolling content, right after the page's own rows.
      expect(footer.parentElement?.classList.contains("content-scroll")).toBe(true);
      expect(footer.nextElementSibling).toBeNull();
      expect(footer.previousElementSibling).toBe(screen.getByRole("region", { name: "About this page" }));
      const nav = within(footer).getByRole("navigation", { name: "Footer" });
      expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(expect.arrayContaining(["Docs", "Releases", "Showcase", "Community", "Discord (opens in a new tab)", "Sign in"]));
      for (const a of footer.querySelectorAll("a")) expect(a.getAttribute("href")).toMatch(/^(https:\/\/|mailto:)/);
      // No link appears twice between the page's rows and the footer.
      const bottom = [...document.querySelectorAll(".web-page-info a, footer.hf-site-footer a")].map((a) => a.getAttribute("href"));
      expect(new Set(bottom).size).toBe(bottom.length);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("links the third-party licence texts from the rail and from the page's source row, as the desktop sidebar does", () => {
    stubGitHub();
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    const links = screen.getAllByRole("link", { name: /^Third-party licences/ });
    expect(links.length).toBe(2);
    for (const link of links) expect(link).toHaveAttribute("href", expect.stringContaining("THIRD_PARTY_LICENSES.txt"));
    expect(links.some((link) => link.classList.contains("rail-licences"))).toBe(true);
  });

  it("picks coding clients as checkbox cards, keeps one ticked and asks for the main one only with two", async () => {
    stubGitHub();
    const { client, calls } = fakeCore();
    render(<WebApp client={client} />);
    await describeNewMod();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Choose what to install" })).toBeInTheDocument();
    const claude = screen.getByRole("checkbox", { name: /Claude Code/ });
    expect(claude).toBeChecked();
    expect(claude).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /Codex/ }));
    expect(screen.getByLabelText("Main client")).toHaveValue("claude_code");
    fireEvent.change(screen.getByLabelText("Main client"), { target: { value: "codex" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Claude Code/ }));
    expect(screen.getByRole("checkbox", { name: /Codex/ })).toBeChecked();
    expect(screen.queryByLabelText("Main client")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Continue|Download and review/ }));
    if (screen.queryByRole("heading", { name: "Choose integrations" })) fireEvent.click(screen.getByRole("button", { name: "Download and review" }));
    await screen.findByRole("heading", { name: "Review changes" });
    const select = calls.find((call) => call.op === "select")!.args as CoreOperations["select"]["args"];
    expect(select.request).toMatchObject({ primaryCodingEnvironment: "codex", additionalCodingEnvironments: [] });
  });

  it("shows the first five coding clients and the rest behind Show more, keeping a ticked one visible", async () => {
    stubGitHub();
    const many = ["claude_code", "codex", "cursor", "qoder", "opencode", "github_copilot", "gemini_cli", "antigravity"].map((id, index) => ({ id, display_name: `Client ${id}`, description: null, default_primary: index === 0 }));
    const { client } = fakeCore({ preview: () => ({ ...preview, coding_environments: many }) });
    render(<WebApp client={client} />);
    await describeNewMod();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Choose what to install" });
    const group = within(screen.getByRole("group", { name: "Coding clients" }));
    expect(group.getAllByRole("checkbox")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Show 3 more clients" }));
    expect(group.getAllByRole("checkbox")).toHaveLength(8);
    fireEvent.click(group.getByRole("checkbox", { name: /Client antigravity/ }));
    fireEvent.click(screen.getByRole("button", { name: "Show fewer clients" }));
    expect(group.getAllByRole("checkbox")).toHaveLength(6);
    expect(group.getByRole("checkbox", { name: /Client antigravity/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "Show 2 more clients" })).toHaveAttribute("aria-expanded", "false");
  });

  it("lists an import's Scan step, and the Manage steps for an existing setup", async () => {
    const { webRail } = await import("./rail");
    expect(webRail({ step: "start", kind: "existing", maintenance: null, hasIntegrations: true }).items.map((item) => item.label)).toEqual(["Project", "Scan", "Components", "Workflows", "Install", "Ready"]);
    expect(webRail({ step: "details", kind: "existing", maintenance: null, hasIntegrations: true }).active).toBe(1);
    const update = webRail({ step: "components", kind: "existing", maintenance: "update", hasIntegrations: true });
    expect(update).toMatchObject({ manage: true, active: 1 });
    expect(update.items.map((item) => item.label)).toEqual(["Overview", "Update", "Review", "Result"]);
    expect(webRail({ step: "review", kind: "existing", maintenance: "remove", hasIntegrations: true }).items.map((item) => item.label)).toEqual(["Overview", "Review", "Result"]);
  });

  it("summarises the ZIP of a new mod and leaves out counters that mean nothing for it", async () => {
    stubGitHub();
    const { client } = fakeCore({
      export: () => [
        { path: "AGENTS.md", component_id: "core", action: "create", incoming_sha256: "a".repeat(64), local_sha256: null, size: 2048 },
        { path: "events/super.txt", component_id: "workflow.super_events", action: "create", incoming_sha256: "b".repeat(64), local_sha256: null, size: 100 },
      ],
    });
    render(<WebApp client={client} />);
    await describeNewMod();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Download and review" }));
    expect(await screen.findByRole("heading", { name: "Review changes" })).toBeInTheDocument();
    const summary = screen.getByLabelText("What the ZIP holds");
    expect(summary).toHaveTextContent("Iron Dawn");
    expect(summary).toHaveTextContent("suggested_id");
    expect(summary).toHaveTextContent("2 files, 2.1 KB");
    // The components are named, by their display names.
    expect(summary).toHaveTextContent("Setup components2 components");
    const named = [...summary.querySelectorAll(".web-component-names li")].map((item) => item.textContent);
    expect(named).toEqual(["Core", "Super Events workflow"]);
    // The summary already counts the files, so no card stands alone under it, and the file list is its last row.
    for (const label of ["Create", "Update", "Skip", "Conflicts"]) expect(screen.queryByText(label)).toBeNull();
    expect(within(summary).getByText("All files (2)")).toBeInTheDocument();
  });

  it("shows and hides the API key on request", async () => {
    stubGitHub();
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    chooseAssistant("sk-ant-secret");
    const field = screen.getByLabelText("API key");
    expect(field).toHaveAttribute("type", "password");
    const toggle = screen.getByRole("button", { name: "Show API key" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    // The same eye as the desktop key fields and the account password fields, inside the input.
    expect(toggle).toHaveClass("input-reveal");
    expect(toggle.closest(".secret-input")).toContainElement(field);
    fireEvent.click(toggle);
    expect(field).toHaveAttribute("type", "text");
    expect(field).toHaveValue("sk-ant-secret");
    fireEvent.click(screen.getByRole("button", { name: "Hide API key" }));
    expect(field).toHaveAttribute("type", "password");
  });

  it("shows the Linux command to put the tools on the PATH in a block with a Copy button", async () => {
    const written: string[] = [];
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { written.push(text); } }, configurable: true });
    const { default: DoneStep } = await import("./steps/DoneStep");
    const { nextSteps } = await import("./next-steps");
    render(<DoneStep kind="new" removal={false} layout="overlay" projectId="iron_dawn" folderName={null} checks={[{ id: "mcp.hoi4_agent_tools", label: "Tools", state: "action", detail: "" }]} platform="linux" steps={nextSteps("linux", [{ id: "mcp.hoi4_agent_tools", label: "Tools", state: "action", detail: "" }])} onBack={() => undefined} onDownloadAgain={() => undefined} onLauncher={null} modName="Iron Dawn" clientId="cursor" clientLabel="Cursor" />);
    const copyButtons = screen.getAllByRole("button", { name: "Copy" });
    expect(copyButtons.length).toBeGreaterThan(0);
    const block = copyButtons[copyButtons.length - 1].parentElement!;
    fireEvent.click(copyButtons[copyButtons.length - 1]);
    await waitFor(() => expect(written).toHaveLength(1));
    expect(written[0]).toBe(block.querySelector("code")!.textContent);
    expect(written[0]).toContain("export PATH");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("ends on the shared completion screen: the client command, the folder, the first message, the community and the checks", async () => {
    const written: string[] = [];
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { written.push(text); } }, configurable: true });
    const { default: DoneStep } = await import("./steps/DoneStep");
    const { nextSteps } = await import("./next-steps");
    const checks = [{ id: "client.claude_code", label: "Claude Code", state: "action" as const, detail: "Open the folder." }];
    render(<DoneStep kind="new" removal={false} layout="overlay" projectId="iron_dawn" folderName={null} checks={checks} platform="macos" steps={nextSteps("macos", checks)} onBack={() => undefined} onDownloadAgain={() => undefined} onLauncher={null} modName="Iron Dawn" clientId="claude_code" clientLabel="Claude Code" />);
    expect(screen.getByRole("heading", { name: "Iron Dawn is ready" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download ZIP" })).toHaveClass("primary");
    expect(screen.getByRole("heading", { name: "Start Claude Code in the mod" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Install Claude Code/ })).toHaveAttribute("href", "https://code.claude.com/docs/en/setup");
    fireEvent.click(screen.getByRole("button", { name: "Copy command" }));
    // One command enters the mod folder and starts the client, in the shell of the visitor's system.
    await waitFor(() => expect(written).toEqual(['cd "$HOME/Documents/Paradox Interactive/Hearts of Iron IV/mod/iron_dawn" && claude']));
    fireEvent.click(screen.getByRole("button", { name: "Copy mod folder" }));
    await waitFor(() => expect(written[1]).toBe("~/Documents/Paradox Interactive/Hearts of Iron IV/mod/iron_dawn"));
    fireEvent.click(screen.getByRole("button", { name: "Copy the first message" }));
    await waitFor(() => expect(written).toHaveLength(3));
    expect(screen.getByText(/The desktop app can open Claude Code/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Get the desktop app/ })).toHaveAttribute("href", expect.stringContaining("/releases/latest"));
    expect(within(screen.getByRole("list", { name: "Community" })).getByRole("link", { name: /^Discord/ })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Videos" })).toBeInTheDocument();
    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
    // The checks are there, folded under Readiness details.
    expect(screen.getByText("Readiness details")).toBeInTheDocument();
    expect(screen.getByText("1 item is still to do.")).toBeInTheDocument();
  });

  it("keeps Continue off, and says why, when a source version is chosen without its commit or release", () => {
    stubGitHub();
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    chooseAssistant();
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
    fireEvent.click(screen.getByText("Setup source"));
    fireEvent.click(screen.getByRole("radio", { name: "A release" }));
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Continue" })).toHaveAttribute("title", expect.stringContaining("release tag"));
    fireEvent.change(screen.getByLabelText("Release tag"), { target: { value: "v1.0.0" } });
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });
});

describe("web edition wording", () => {
  it("counts, picks the article and never shows a raw component id", () => {
    expect(countOf(1, "file")).toBe("1 file");
    expect(countOf(2, "file")).toBe("2 files");
    expect(withArticle("OpenRouter")).toBe("an OpenRouter");
    expect(withArticle("Claude")).toBe("a Claude");
    expect(componentName("git.ignore")).toBe("Git ignore rules");
    expect(componentName("image_generation.guidance")).toBe("Image generation guide");
    expect(componentName("core.skills", { "core.skills": "HOI4 workflow skills" })).toBe("HOI4 workflow skills");
    expect(componentName("runtime.new_client.config")).toBe("Runtime new client config");
  });
});

describe("web edition: Setup defaults from the account", () => {
  // Device A sets the keys on the account server, then this page (device B) signs in and syncs them.
  async function deviceB(changes: Record<string, unknown>) {
    const account = accountServer();
    const a = account.device();
    await a.init(); await a.sync();
    expect(await a.changePreferences(changes)).toBe("saved");
    const store = new MemorySessionStore();
    await store.saveToken("tok");
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => url.endsWith("/auth/me")
      ? accountJson(200, { account: { id: "a", email: "me@example.test", email_verified: true } })
      : account.fetchImpl(url, init ?? {}));
    const controller = new AccountController({ store, config: new ServerConfig("https://accounts.example.test"), fetchImpl: fetchImpl as never });
    const sync = new SyncEngine({ client: controller.client, store: new MemorySyncStore(), isSignedIn: () => controller.state.status === "signed-in" });
    await controller.start();
    await sync.init();
    await sync.sync();
    return { controller, sync };
  }
  const withoutRecommendation = {
    assistantReply: () => ({ analysis: { analysis_id: "f2a1c1de-0000-4000-8000-000000000000", project_summary: "A mod.", proposals: [
      { key: "display_name", value: "Iron Dawn", confidence: 0.9, reason: "", evidence_refs: [] },
      { key: "project_id", value: "suggested_id", confidence: 0.9, reason: "", evidence_refs: [] },
      { key: "primary_namespace", value: "suggested_ns", confidence: 0.9, reason: "", evidence_refs: [] },
    ], component_recommendations: [], warnings: [] } }),
  } as Partial<Answers>;

  it("pre-selects the coding clients, the workflows, the picture service and the portrait route, each with its one line, and stays changeable", async () => {
    stubGitHub();
    const { controller, sync } = await deviceB({ coding_client: "codex", extra_clients: ["claude_code"], workflows: ["workflow.super_events"], imagegen_route: "openai", portraits_route: "runpod" });
    const { client, calls } = fakeCore({ preview: () => integrationsPreview, ...withoutRecommendation });
    render(<AccountsProvider controller={controller} sync={sync}><WebApp client={client} /></AccountsProvider>);
    await describeNewMod();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Choose what to install" });
    expect(screen.getByRole("checkbox", { name: /Super Events workflow/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Codex/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Claude Code/ })).toBeChecked();
    expect(screen.getByLabelText("Main client")).toHaveValue("codex");
    expect(screen.getAllByText(/^Default from your account settings/)).toHaveLength(2);
    // Another choice here removes the line of what it changed.
    fireEvent.click(screen.getByRole("checkbox", { name: /Super Events workflow/ }));
    expect(screen.getAllByText(/^Default from your account settings/)).toHaveLength(1);
    fireEvent.click(screen.getByRole("checkbox", { name: /Super Events workflow/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Choose integrations" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "OpenAI" })).toBeChecked();
    expect(screen.getByRole("radio", { name: /RunPod/ })).toBeChecked();
    expect(screen.getAllByText(/^Default from your account settings/)).toHaveLength(1);
    // A second service leaves the account's first choice; making it first does not.
    fireEvent.click(screen.getByRole("checkbox", { name: /ChatGPT sign-in/ }));
    expect(screen.getByText(/^Default from your account settings/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Make ChatGPT sign-in the first choice" }));
    expect(screen.queryByText(/Default from your account settings/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Make OpenAI the first choice" }));
    expect(screen.getByText(/^Default from your account settings/)).toBeInTheDocument();
    const portraits = screen.getByRole("radiogroup", { name: "Portrait provider" });
    fireEvent.click(within(portraits).getByRole("radio", { name: "Off" }));
    expect(screen.queryByText(/Default from your account settings/)).toBeNull();
    fireEvent.click(within(portraits).getByRole("radio", { name: /RunPod/ }));
    stubDownloads();
    fireEvent.click(screen.getByRole("button", { name: "Download and review" }));
    await screen.findByRole("heading", { name: "Review changes" });
    const select = calls.find((call) => call.op === "select")!.args as CoreOperations["select"]["args"];
    expect(select.request).toMatchObject({ primaryCodingEnvironment: "codex", additionalCodingEnvironments: ["claude_code"], portrait: { provider: "runpod" } });
    expect(select.request.imageGeneration?.route_settings).toEqual({ hoi4_imagegen: { backend: "openai", also: "chatgpt_login" } });
  });

  it("signed out, the same flow starts from its own defaults and shows no line", async () => {
    stubGitHub();
    const { client } = fakeCore({ preview: () => integrationsPreview, ...withoutRecommendation });
    render(<WebApp client={client} />);
    await describeNewMod();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByRole("heading", { name: "Choose what to install" });
    expect(screen.getByRole("checkbox", { name: /Claude Code/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Super Events workflow/ })).not.toBeChecked();
    expect(screen.queryByText(/Default from your account settings/)).toBeNull();
  });
});

describe("web edition, waiting for the assistant", () => {
  /** A provider that never answers until the request is dropped. */
  const silent = (init: RequestInit) => new Promise<Response>((_, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))));

  async function askAbout(name: string, brief: string) {
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    chooseAssistant();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: name } });
    fireEvent.change(screen.getByLabelText("What the mod is about"), { target: { value: brief } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  }

  it("counts the seconds, changes its line and cancels the request without losing an entry", async () => {
    const providerCalls = stubGitHub(silent);
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    let clock = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => clock);
    await askAbout("Iron Dawn", "Balkan nations rise.");
    await waitFor(() => expect(providerCalls).toHaveLength(1));
    expect(screen.getByText("Asking Claude. This can take a minute or two.")).toBeInTheDocument();
    clock += 25_000;
    expect(await screen.findByText("Still working. This can take a minute or two.", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText("25 seconds so far")).toBeInTheDocument();
    clock += 40_000;
    expect(await screen.findByText("Still working. Claude has not answered yet.", {}, { timeout: 3000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect((providerCalls[0].signal as AbortSignal).aborted).toBe(true);
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    expect(screen.getByLabelText("Mod name")).toHaveValue("Iron Dawn");
    expect(screen.getByLabelText("What the mod is about")).toHaveValue("Balkan nations rise.");
  });

  it("lets the user fill in the details instead of waiting", async () => {
    const providerCalls = stubGitHub(silent);
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    await askAbout("Iron Dawn", "Balkan nations rise.");
    await waitFor(() => expect(providerCalls).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Fill in the details myself" }));
    expect((providerCalls[0].signal as AbortSignal).aborted).toBe(true);
    expect(await screen.findByRole("heading", { name: "Fill in the details" })).toBeInTheDocument();
    expect(screen.getByLabelText("Mod name")).toHaveValue("Iron Dawn");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("names the free model in short in sentences and says how long it takes", () => {
    if (!FREE_PROVIDER) return;
    stubGitHub();
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByText("The free model fills in the ID, namespace, prefix, tags, and starter folders from this.")).toBeInTheDocument();
    expect(screen.getByText("After Continue, the free model fills in the details. This usually takes less than a minute.")).toBeInTheDocument();
  });

  it("marks a filled field with the word Suggested only", async () => {
    stubGitHub();
    const { client } = fakeCore();
    render(<WebApp client={client} />);
    await describeNewMod();
    expect(screen.getAllByText("· Suggested").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Suggested by/)).not.toBeInTheDocument();
  });
});
