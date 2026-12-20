import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import WebApp from "./WebApp";
import { createCoreClient } from "./core-client";
import type { CoreClient } from "./core-client";
import type { CoreOperations, Operation, SourcePreview, WorkerMessage } from "./protocol";

// The web edition's forward navigation: after Back, the steps already reached
// reopen from the step rail and Return to without asking the assistant or
// downloading again, until an input they were built from changes.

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


afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

beforeAll(() => {
  Object.defineProperty(HTMLInputElement.prototype, "webkitdirectory", { value: false, configurable: true, writable: true });
});

const rail = () => within(screen.getByRole("navigation", { name: "Setup steps" }));
/** A rail step the user can open now; one that is off is a disabled button with its reason as the tooltip. */
const railStep = (label: string) => rail().queryAllByRole("button", { name: new RegExp(`^${label}\\b`) }).find((button) => !(button as HTMLButtonElement).disabled) ?? null;
const continueButton = () => screen.getByRole("button", { name: "Continue" });
const count = (calls: Array<{ op: Operation }>, op: Operation) => calls.filter((call) => call.op === op).length;

/** A new mod up to its Workflows step, with an author typed on the details. */
async function reachWorkflows(core = fakeCore({ preview: () => integrationsPreview })) {
  stubGitHub();
  render(<WebApp client={core.client} />);
  await describeNewMod();
  fireEvent.change(screen.getByLabelText("Author (optional)"), { target: { value: "Hoops McCann" } });
  fireEvent.click(continueButton());
  await screen.findByRole("heading", { name: "Choose what to install" });
  fireEvent.click(continueButton());
  await screen.findByRole("heading", { name: "Choose integrations" });
  return core;
}

describe("web edition: forward navigation after Back", () => {
  it("goes forward two steps, Back once, and returns through the rail with the details kept", async () => {
    const { calls } = await reachWorkflows();
    expect(railStep("Project")).toBeInTheDocument();
    expect(railStep("Install")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByRole("heading", { name: "Choose what to install" });
    const workflows = railStep("Workflows");
    expect(workflows).toBeInTheDocument();
    expect(workflows?.closest("li")).toHaveClass("visited");
    fireEvent.click(workflows!);
    expect(await screen.findByRole("heading", { name: "Choose integrations" })).toBeInTheDocument();
    expect(rail().getByText("Workflows").closest("li")).toHaveAttribute("aria-current", "step");
    fireEvent.click(railStep("Project")!);
    await screen.findByRole("heading", { name: "Describe the mod" });
    // Continue goes on to the details already filled in: the assistant is not asked again.
    fireEvent.click(continueButton());
    await screen.findByRole("heading", { name: "Project identity" });
    expect(screen.getByLabelText("Author (optional)")).toHaveValue("Hoops McCann");
    expect(count(calls, "assistantReply")).toBe(1);
  });

  it("offers Return to the furthest step, and keeps the reviewed changes without downloading again", async () => {
    const { calls } = await reachWorkflows();
    fireEvent.click(screen.getByRole("button", { name: "Download and review" }));
    await screen.findByRole("heading", { name: "Review changes" });
    expect(count(calls, "download")).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByRole("heading", { name: "Choose integrations" });
    // One step back: Download and review leads there, without fetching again.
    expect(screen.queryByRole("button", { name: /^Return to/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByRole("heading", { name: "Choose what to install" });
    fireEvent.click(screen.getByRole("button", { name: "Return to Install" }));
    expect(await screen.findByRole("heading", { name: "Review changes" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByRole("heading", { name: "Choose integrations" });
    fireEvent.click(screen.getByRole("button", { name: "Download and review" }));
    await screen.findByRole("heading", { name: "Review changes" });
    expect(count(calls, "download")).toBe(1);
    expect(count(calls, "export")).toBe(1);
  });

  it("closes the later steps when the description they were built from changes", async () => {
    const { calls } = await reachWorkflows();
    fireEvent.click(railStep("Project")!);
    await screen.findByRole("heading", { name: "Describe the mod" });
    expect(railStep("Workflows")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("What the mod is about"), { target: { value: "A different mod about the Pacific." } });
    for (const label of ["Components", "Workflows"]) {
      expect(railStep(label)).toBeNull();
      expect(rail().getByText(label).closest("li")).not.toHaveClass("visited");
    }
    expect(screen.queryByRole("button", { name: /^Return to/ })).toBeNull();
    // Continue asks the assistant about the new description.
    fireEvent.click(continueButton());
    await screen.findByRole("heading", { name: "Project identity" });
    await waitFor(() => expect(count(calls, "assistantReply")).toBe(2));
    expect(railStep("Components")).toBeNull();
  });

  it("changes nothing to choices made after a step that is reopened from the rail", async () => {
    await reachWorkflows();
    fireEvent.click(railStep("Components")!);
    await screen.findByRole("heading", { name: "Choose what to install" });
    const codex = screen.getByRole("checkbox", { name: /Codex/ });
    fireEvent.click(codex);
    expect(codex).toBeChecked();
    fireEvent.click(railStep("Workflows")!);
    await screen.findByRole("heading", { name: "Choose integrations" });
    fireEvent.click(railStep("Components")!);
    expect(screen.getByRole("checkbox", { name: /Codex/ })).toBeChecked();
  });
});

describe("web edition: rail lock, shortcuts and focus", () => {
  it("locks the rail while the assistant is asked, and says so", async () => {
    stubGitHub(() => new Promise<Response>(() => undefined));
    const { client } = fakeCore({ preview: () => integrationsPreview });
    render(<WebApp client={client} />);
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    chooseAssistant();
    fireEvent.click(continueButton());
    fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Iron Dawn" } });
    fireEvent.change(screen.getByLabelText("What the mod is about"), { target: { value: "Balkan nations rise." } });
    fireEvent.click(continueButton());
    await screen.findByRole("status");
    await waitFor(() => expect(rail().getByRole("button", { name: /^Components/ }).getAttribute("title")).toMatch(/^Locked while this runs: /));
    fireEvent.keyDown(document.body, { key: "ArrowLeft", altKey: true });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Describe the mod");
  });

  it("goes back and forward with Alt+Left and Alt+Right, and continues with Enter", async () => {
    await reachWorkflows();
    fireEvent.keyDown(document.body, { key: "ArrowLeft", altKey: true });
    await screen.findByRole("heading", { name: "Choose what to install" });
    fireEvent.keyDown(document.body, { key: "ArrowRight", altKey: true });
    await screen.findByRole("heading", { name: "Choose integrations" });
    fireEvent.click(railStep("Project")!);
    await screen.findByRole("heading", { name: "Describe the mod" });
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(await screen.findByRole("heading", { name: "Project identity" })).toBeInTheDocument();
    // Cmd+[ is Back on a Mac, so it does nothing here.
    fireEvent.keyDown(document.body, { key: "[", metaKey: true });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Project identity");
  });

  it("moves focus to the new step's heading", async () => {
    await reachWorkflows();
    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Choose integrations" })).toHaveFocus());
  });
});
