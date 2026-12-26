import { backendSettingsProblem } from "./lib/imageSettings";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { USAGE_PARAGRAPH } from "./ui/usage-copy";
import App, { undoneSentence, installedAssistantPatch, unavailableHereSentence, recoveryNextStep, recoveryFailureHeadline, maintenanceResultHeading, navigationSteps, CopyDiagnosticsButton, analysisBrief, CodingEnvironments, Components, ContextAttachments, contextEvidence, Conflict, DryRun, Findings, Git, Identity, ImageGenerationSetup, LiveTestingSetup, AcceleratorEntry, EXTENDER_COMPONENT, ExtenderEntry, extenderChoice, extenderWanted, acceleratorChoice, offeredLiveTesting, Mcp, Mesh, Ready, Scan, Update, UpdateSourceOptions, Welcome, Workflows, buildAnalysisConfirmationValues, dynamicMaintenanceOptionalComponentIds, estimatePlanPreparationProgress, estimateRemainingTime, estimateSemanticPlanningProgress, keptOnRemoval, imageGenerationComponentIds, imageGenerationSummary, initialState, integrationReviewNeeded, maintenanceReviewScreen, maintenanceTaskStart, nextScreen, previousScreen, manifestComponentSupportsPlatform, normalizeCodingEnvironmentSelection, codingEnvironmentOptions, recoveryProgress, RetiredCloudPortraitNotice, RETIRED_CLOUD_PORTRAIT_NOTICE, displayPath } from "./App";
import { RETIRED_LIVE_KEYS, RETIRED_LIVE_PROVIDER } from "./retired-live-testing";
import { applyInstallationResult, approveInstallation, runAgentSetupResult, approveScanEvidence, buildInstallationPlanResult, buildMaintenancePlanResult, cancelClaudeLogin, cancelCodexLogin, checkForAppUpdate, checkInstallationRequirements, installMissingTools, confirmCodexAnalysis, draftModDescription, findInterruptedTransaction, forgetContextAttachment, installAppUpdate, moveImageGenerationCredential, logoutClaudeResult, logoutCodexResult, openCodexLoginUrlResult, openExternalUrlResult, openInCodingEnvironment, pickContextDocuments, pickContextImages, pickProjectFolder, previewDescriptorsResult, previewInstallationConflict, previewSourceManifestResult, readAiAccount, readAiModels, readCodexAccount, readTransactionJournal, removeImageGenerationCredential, rollbackInstallationResult, runCodexAnalysisResult, scanProject, startClaudeLogin, startCodexLogin, storeImageGenerationCredential, suggestProjectPaths, waitForClaudeLoginResult, waitForCodexLoginResult, readDiagnostics, checkProjectLocation, openThirdPartyLicensesResult, detectCodingEnvironments, commandPermissionsStatus, setCommandPermissions, agentFeatures } from "./lib/tauri";
import type { TransactionJournal, AcceleratorStatus, AiAccountStatus, AiProviderId, CodexAnalysisResult, ContextDocument, ContextImage, FolderSelection, InstallationPlan, ScanFinding, ScanProgress, SourceManifestPreview, WizardState } from "./types";
import { renderCoverPng, renderReferenceJpeg } from "./lib/images";
import { documentationFixture, isDocumentationScreenshot } from "./documentation-fixtures";

// These tests describe the app before the free relay is set; the free default has its own file.
vi.mock("./free-assistant.json", () => ({ default: { endpoint: null, model: "nvidia/nemotron-3-super-120b-a12b:free" } }));

vi.mock("./lib/tauri", async () => {
  const actual = await vi.importActual<typeof import("./lib/tauri")>("./lib/tauri");
  return { ...actual, checkToolsBeforeStart: vi.fn().mockResolvedValue([]), installMissingTools: vi.fn(), applyInstallationResult: vi.fn(), approveInstallation: vi.fn(), approveScanEvidence: vi.fn(), buildInstallationPlanResult: vi.fn(), buildMaintenancePlanResult: vi.fn(), cancelClaudeLogin: vi.fn(), cancelCodexLogin: vi.fn(), checkForAppUpdate: vi.fn(), checkInstallationRequirements: vi.fn(), runAgentSetupResult: vi.fn(), confirmCodexAnalysis: vi.fn(), draftModDescription: vi.fn(), findInterruptedTransaction: vi.fn(), forgetContextAttachment: vi.fn(), installAppUpdate: vi.fn(), moveImageGenerationCredential: vi.fn(), logoutClaudeResult: vi.fn(), logoutCodexResult: vi.fn(), openCodexLoginUrlResult: vi.fn(), openExternalUrlResult: vi.fn(), openInCodex: vi.fn(), openInCodingEnvironment: vi.fn(), pickContextDocuments: vi.fn(), pickContextImages: vi.fn(), pickProjectFolder: vi.fn(), readDiagnostics: vi.fn(), previewDescriptorsResult: vi.fn(), previewInstallationConflict: vi.fn(), previewSourceManifestResult: vi.fn(), readAiAccount: vi.fn(), readAiModels: vi.fn(), readCodexAccount: vi.fn(), readTransactionJournal: vi.fn(), removeImageGenerationCredential: vi.fn(), rollbackInstallationResult: vi.fn(), runCodexAnalysisResult: vi.fn(), scanProject: vi.fn(), startClaudeLogin: vi.fn(), startCodexLogin: vi.fn(), storeImageGenerationCredential: vi.fn(), suggestProjectPaths: vi.fn(), checkProjectLocation: vi.fn(), waitForClaudeLoginResult: vi.fn(), waitForCodexLoginResult: vi.fn(), openThirdPartyLicensesResult: vi.fn(), detectCodingEnvironments: vi.fn(), commandPermissionsStatus: vi.fn(), setCommandPermissions: vi.fn(), agentFeatures: vi.fn() };
});

// jsdom has no canvas; the context image rendering is exercised in images.test.ts.
vi.mock("./lib/images", async () => {
  const actual = await vi.importActual<typeof import("./lib/images")>("./lib/images");
  return { ...actual, renderCoverPng: vi.fn(), renderReferenceJpeg: vi.fn() };
});

afterEach(() => {
  window.history.replaceState({}, "", "/");
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  delete window.__HOI4_DOCUMENTATION_STATE__;
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.mocked(detectCodingEnvironments).mockResolvedValue(null);
  vi.mocked(commandPermissionsStatus).mockResolvedValue(null);
  vi.mocked(agentFeatures).mockResolvedValue(null);
  vi.mocked(setCommandPermissions).mockResolvedValue(null);
  vi.mocked(readCodexAccount).mockResolvedValue({ available: false, authenticated: false, auth_mode: "none", usage_limited: false });
  vi.mocked(readAiModels).mockResolvedValue([]);
  vi.mocked(readAiAccount).mockImplementation(async (provider, model) => ({ available: true, authenticated: false, provider: provider as AiProviderId, model, auth_mode: provider === "claude_account" ? "claude_account" : "api_key", usage_limited: false, error: provider === "claude_account" ? "Sign in to Claude to continue." : "the selected provider credential is not available" }));
  vi.mocked(readTransactionJournal).mockResolvedValue(null);
  vi.mocked(rollbackInstallationResult).mockResolvedValue({ value: null, error: "Undo is unavailable." });
  vi.mocked(logoutCodexResult).mockResolvedValue({ value: null });
  vi.mocked(openCodexLoginUrlResult).mockResolvedValue({ value: undefined });
  vi.mocked(openExternalUrlResult).mockResolvedValue({ value: undefined });
  vi.mocked(cancelCodexLogin).mockResolvedValue(true);
  vi.mocked(cancelClaudeLogin).mockResolvedValue(true);
  vi.mocked(startClaudeLogin).mockResolvedValue({ value: "claude-login" });
  vi.mocked(waitForClaudeLoginResult).mockResolvedValue({ value: null, error: "Claude sign-in did not finish." });
  vi.mocked(logoutClaudeResult).mockResolvedValue({ value: undefined });
  vi.mocked(pickProjectFolder).mockResolvedValue(null);
  vi.mocked(previewDescriptorsResult).mockResolvedValue({ value: null });
  vi.mocked(previewSourceManifestResult).mockResolvedValue({ value: null });
  vi.mocked(runCodexAnalysisResult).mockResolvedValue({ value: null });
  vi.mocked(previewInstallationConflict).mockResolvedValue(null);
  vi.mocked(approveScanEvidence).mockResolvedValue(true);
  vi.mocked(scanProject).mockResolvedValue(null);
  vi.mocked(buildMaintenancePlanResult).mockResolvedValue({ value: null, error: "Plan fixture stopped." });
  vi.mocked(startCodexLogin).mockResolvedValue(null);
  vi.mocked(suggestProjectPaths).mockResolvedValue(null);
  vi.mocked(checkProjectLocation).mockResolvedValue({ value: { project_exists: false, launcher_descriptor_exists: false, parent_exists: true, parent: "C:/mods" } });
  vi.mocked(waitForCodexLoginResult).mockResolvedValue({ value: null });
  vi.mocked(checkForAppUpdate).mockResolvedValue({ value: null });
  vi.mocked(installAppUpdate).mockResolvedValue({ value: undefined });
  vi.mocked(findInterruptedTransaction).mockResolvedValue(null);
  vi.mocked(approveInstallation).mockResolvedValue(true);
  vi.mocked(checkInstallationRequirements).mockResolvedValue([]);
  vi.mocked(applyInstallationResult).mockResolvedValue({ value: null });
});

function readyState(): WizardState {
  return {
    identity: { projectRoot: "C:\\mods\\cold-war-curtain", displayName: "Cold War Curtain" },
    aiProvider: "codex",
    aiModel: "gpt-5.6-luna",
    aiReasoningEffort: "xhigh",
    readiness: { openInCodex: true, coreReady: true, blockingCheckIds: [], checks: [] },
    selectedComponents: [],
    meshSelected: false,
    primaryCodingEnvironment: "codex",
    additionalCodingEnvironments: [],
  } as unknown as WizardState;
}

function welcomeState(account: WizardState["codexAccount"], codexLogin?: WizardState["codexLogin"]): WizardState {
  return { mode: "new", aiProvider: "codex", aiModel: "gpt-5.6-luna", aiReasoningEffort: "xhigh", aiEndpoint: "", selectedComponents: ["codex.config", "mcp.hoi4_agent_tools", "workflow.3d"], meshSelected: true, codexAccount: account, codexLogin } as unknown as WizardState;
}

function selectCodexProvider() {
  fireEvent.change(screen.getByLabelText("AI provider"), { target: { value: "codex" } });
}

// Most wizard-flow tests exercise the Codex App Server path so its coverage is
// retained now that the Claude account route is the default.
/** A new mod starts empty, so a test that goes past Describe types both fields first. */
function nameTheMod() {
  fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Atlantis Rising" } });
  fireEvent.change(screen.getByLabelText("Mod description"), { target: { value: "An Atlantis total conversion with a new Atlantic island, naval expansion, custom units, national focuses, and original mechanics." } });
}

async function renderAuthenticatedApp() {
  vi.mocked(readCodexAccount).mockResolvedValue({
    available: true,
    authenticated: true,
    auth_mode: "chatgpt",
    usage_limited: false,
  });
  render(<App />);
  selectCodexProvider();
  await waitFor(() => expect(screen.getByRole("button", { name: /continue/i })).toBeEnabled());
}

function enableTauriRuntime() {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
}

function semanticAnalysisFixture() {
  return {
    schema_version: "1.0.0",
    analysis_id: "semantic-analysis",
    mode: "new_project_identity" as const,
    input_sha256: "a".repeat(64),
    project_summary: "A focused project summary.",
    proposals: [
      ["display_name", "Iron Dawn"],
      ["project_id", "iron_dawn"],
      ["script_prefix", "id"],
      ["primary_namespace", "id"],
      ["project_description", "A focused alternate-history project."],
      ["descriptor_tags", ["Alternative History", "Events"]],
      ["folder_profile", ["common", "events"]],
      ["agents_profile", "default"],
      ["localisation_convention", "english"],
      ["documentation_convention", "markdown"],
    ].map(([key, value]) => ({ key, value, confidence: 0.9, reason: `Reason for ${String(key)}.`, evidence_refs: ["brief:1"] })),
    component_recommendations: [{ component_id: "core.skills", recommendation: "recommended", reason: "The brief calls for repeated HOI4 workflow support." }],
    warnings: [],
  };
}

describe("HOI4 Agentic Setup wizard", () => {
  it("shows the ChaosX Bot chat launcher on the welcome screen", async () => {
    render(<App />);
    expect(await screen.findByRole("button", { name: "Chat with ChaosX Bot" })).toBeInTheDocument();
  });

  it("keeps Continue in the footer and says on Describe why Next is grey", async () => {
    enableTauriRuntime();
    await renderAuthenticatedApp();
    const footer = document.querySelector(".footer-bar") as HTMLElement;
    expect(within(footer).getByText("Choose Continue to begin.")).toBeInTheDocument();
    fireEvent.click(within(footer).getByRole("button", { name: "Continue" }));
    expect(screen.getByLabelText("Mod name")).toHaveValue("");
    expect(screen.getByLabelText("Mod name")).toHaveAttribute("placeholder", "For example, Atlantis Rising");
    expect(screen.getByLabelText("Mod description")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(screen.getByText("Enter the mod name.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Iron Dawn" } });
    expect(screen.getByText("Describe the mod in a sentence or two.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Mod description"), { target: { value: "Balkan nations rise." } });
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("starts a new mod with an empty name and description", () => {
    expect(initialState.sourceMode).toBe("latest");
    expect(initialState.pinnedRef).toBe("");
    expect(initialState.identity.displayName).toBe("");
    expect(initialState.description).toBe("");
    expect(initialState.aiProvider).toBe("claude_account");
    expect(initialState.aiModel).toBe("claude-haiku-5-5");
    expect(initialState.aiReasoningEffort).toBe("medium");
    // No name yet, so nothing is derived from one: no new_mod folder or prefix.
    expect(initialState.identity.projectId).toBe("");
    expect(initialState.identity.scriptPrefix).toBe("");
    expect(initialState.identity.primaryNamespace).toBe("");
    expect(initialState.gitHubRepository).toBe("");
    expect(initialState.primaryCodingEnvironment).toBe("claude_code");
    expect(initialState.additionalCodingEnvironments).toEqual([]);
  });

  it("never sends a new mod's description as an imported project's brief", () => {
    const brief = analysisBrief("existing_project_semantics", "An Atlantis total conversion.");
    expect(brief).not.toContain("Atlantis");
    expect(brief).toMatch(/approved scan evidence/);
    expect(analysisBrief("new_project_identity", "My own mod idea.")).toBe("My own mod idea.");
  });

  it("normalizes coding-environment choices to one primary and unique additional clients", () => {
    expect(normalizeCodingEnvironmentSelection("cursor", ["cursor", "codex", "cursor", "unknown"])).toEqual({
      primary: "cursor",
      additional: ["codex"],
    });
    expect(normalizeCodingEnvironmentSelection(undefined, undefined)).toEqual({ primary: "claude_code", additional: [] });
    const declared = codingEnvironmentOptions({ coding_environments: [{ id: "windsurf", display_name: "Windsurf" }, { id: "codex", display_name: "Codex", default_primary: true }] } as never);
    expect(declared.map((environment) => environment.id)).toEqual(["windsurf", "codex"]);
    expect(normalizeCodingEnvironmentSelection(undefined, ["windsurf"], declared)).toEqual({ primary: "codex", additional: ["windsurf"] });
  });

  it("lists every client once and asks for the main client only when more than one is ticked", () => {
    for (const environment of ["codex", "claude_code", "cursor", "qoder", "opencode"] as const) {
      const update = vi.fn();
      const state = { ...initialState, primaryCodingEnvironment: environment, additionalCodingEnvironments: [] };
      render(<CodingEnvironments state={state} update={update} />);
      const name = new RegExp(environment === "claude_code" ? "^Claude Code" : `^${environment}`, "i");
      expect(screen.getByRole("checkbox", { name })).toBeChecked();
      // The only ticked client cannot be unticked, and no main-client choice is needed.
      expect(screen.getByRole("checkbox", { name })).toBeDisabled();
      expect(screen.getAllByRole("checkbox")).toHaveLength(5);
      expect(screen.queryByRole("radio")).not.toBeInTheDocument();
      expect(screen.queryByRole("combobox", { name: "Main client" })).not.toBeInTheDocument();
      cleanup();
    }
  });

  it("moves the main client when it is unticked and lets the user choose another", () => {
    function ControlledEnvironmentStep() {
      const [state, setState] = useState<WizardState>({ ...initialState, primaryCodingEnvironment: "codex", additionalCodingEnvironments: ["cursor", "qoder"] });
      return <CodingEnvironments state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
    }

    render(<ControlledEnvironmentStep />);
    const main = screen.getByRole("combobox", { name: "Main client" });
    expect(main).toHaveValue("codex");
    expect(within(main).getAllByRole("option").map((option) => option.textContent)).toEqual(["Codex", "Cursor", "Qoder"]);
    fireEvent.change(main, { target: { value: "cursor" } });
    expect(screen.getByRole("combobox", { name: "Main client" })).toHaveValue("cursor");
    expect(screen.getByRole("checkbox", { name: /^Codex/ })).toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: /^Cursor/ }));
    expect(screen.getByRole("checkbox", { name: /^Cursor/ })).not.toBeChecked();
    expect(screen.getByRole("combobox", { name: "Main client" })).toHaveValue("codex");
    fireEvent.click(screen.getByRole("checkbox", { name: /^Qoder/ }));
    expect(screen.queryByRole("combobox", { name: "Main client" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /^Codex/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /^Claude Code/ }));
    expect(screen.getByRole("combobox", { name: "Main client" })).toHaveValue("codex");
  });

  it("keeps client names and differing descriptions in bounded layout cells, and states the shared one once", () => {
    const { container } = render(<CodingEnvironments state={initialState} update={vi.fn()} />);
    const group = screen.getByRole("group", { name: "Coding clients" });

    expect(group).toHaveClass("coding-environment-options");
    expect(container.querySelectorAll(".coding-environment-option")).toHaveLength(5);
    expect(container.querySelectorAll(".coding-environment-copy")).toHaveLength(5);
    expect(screen.getByText(/Each one gets: Project instructions, skills, agents, and MCP./)).toBeInTheDocument();
    expect(within(group).queryByText("Project instructions, skills, agents, and MCP")).not.toBeInTheDocument();
    expect(container.querySelector(".coding-environment-option")).toHaveTextContent(/Claude Code/);
  });

  const formatSixPreview = {
    schema_version: "6.0.0",
    coding_environments: [
      { id: "claude_code", display_name: "Claude Code", default_primary: true, mcp_support: "project" },
      { id: "gemini_cli", display_name: "Gemini CLI", description: "GEMINI.md, .gemini agents, shared .agents skills, and MCP", mcp_support: "project", documentation_url: "https://geminicli.com/docs/tools/mcp-server/" },
      { id: "cline", display_name: "Cline", description: "AGENTS.md, a Cline rule, and Claude-format skills", mcp_support: "manual", documentation_url: "https://docs.cline.bot/mcp/configuring-mcp-servers" },
      { id: "aider", display_name: "Aider", description: "An .aider.conf.yml that reads AGENTS.md", mcp_support: "none" },
    ],
    unavailable_coding_environments: [{ id: "augment", display_name: "Augment (Auggie CLI)", reason: "This client is not supported on Windows." }],
  } as unknown as SourceManifestPreview;

  it("labels manual and absent MCP routes and lists clients this version cannot install", () => {
    const state = { ...initialState, manifestPreview: formatSixPreview, primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: [] } as WizardState;
    render(<CodingEnvironments state={state} update={vi.fn()} />);
    const clients = screen.getByRole("group", { name: "Coding clients" });
    expect(within(clients).getAllByRole("checkbox")).toHaveLength(4);
    expect(within(clients).getByText("Gemini CLI").closest(".coding-environment-copy")).toHaveTextContent(/\.gemini agents/);
    expect(within(clients).getByText("Gemini CLI").closest(".coding-environment-copy")).not.toHaveTextContent(/set up in the client/);
    expect(within(clients).getByText("Cline").closest(".coding-environment-copy")).toHaveTextContent("MCP is set up in the client");
    expect(within(clients).getByText("Aider").closest(".coding-environment-copy")).toHaveTextContent("No MCP support");
    // A client this system cannot run is neither selectable nor listed.
    expect(screen.queryByRole("checkbox", { name: /Augment/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Augment/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Not available/)).not.toBeInTheDocument();
  });

  it("mentions in one line a client that only a newer Setup can install", () => {
    const preview = { ...formatSixPreview, unavailable_coding_environments: [{ id: "kiro", display_name: "Kiro", reason: "This client needs a newer version of HOI4 Agentic Setup." }] } as unknown as SourceManifestPreview;
    const state = { ...initialState, manifestPreview: preview, primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: [] } as WizardState;
    render(<CodingEnvironments state={state} update={vi.fn()} />);
    expect(screen.getByText("Kiro needs a newer version of HOI4 Agentic Setup.")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Kiro/ })).not.toBeInTheDocument();
  });

  it("keeps the development-client selection independent from the setup assistant", () => {
    for (const aiProvider of ["gemini_account", "grok_account", "claude_account", "codex"]) {
      const update = vi.fn();
      const state = { ...initialState, aiProvider, manifestPreview: formatSixPreview, primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: [] } as unknown as WizardState;
      render(<CodingEnvironments state={state} update={update} />);
      expect(screen.getByRole("checkbox", { name: /^Claude Code/ })).toBeChecked();
      expect(screen.getByRole("checkbox", { name: /^Gemini CLI/ })).not.toBeChecked();
      expect(update).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("checkbox", { name: /^Gemini CLI/ }));
      expect(update).toHaveBeenCalledWith(expect.objectContaining({ primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: ["gemini_cli"] }));
      expect(update.mock.calls[0][0]).not.toHaveProperty("aiProvider");
      cleanup();
    }
  });

  it("shows a manual MCP to-do with the reviewed guide only for selected manual clients", () => {
    const state = { ...readyState(), manifestPreview: formatSixPreview, selectedComponents: ["mcp.hoi4_agent_tools"], primaryCodingEnvironment: "gemini_cli", additionalCodingEnvironments: ["cline", "aider"] } as WizardState;
    render(<Ready state={state} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.getByText(/To-do: add HOI4 Agent Tools in Cline's own MCP settings/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cline MCP guide" })).toHaveAttribute("href", "https://docs.cline.bot/mcp/configuring-mcp-servers");
    expect(screen.queryByText(/in Gemini CLI's own MCP settings/)).not.toBeInTheDocument();
    expect(screen.queryByText(/in Aider's own MCP settings/)).not.toBeInTheDocument();
    cleanup();
    render(<Ready state={{ ...state, selectedComponents: [] }} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.queryByText(/To-do: add HOI4 Agent Tools/)).not.toBeInTheDocument();
  });

  it("is one checkbox that installs hoi4-imagegen, with every picture service shown under it", () => {
    window.history.replaceState({}, "", "/?screenshot=image-generation");
    const fixture = documentationFixture(readyState());
    function ControlledImageStep() {
      const [state, setState] = useState(fixture);
      return <><ImageGenerationSetup state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} /><output aria-label="image choice">{state.imageGeneration.primary_provider}</output></>;
    }
    render(<ControlledImageStep />);
    const install = screen.getByRole("checkbox", { name: /Install hoi4-imagegen/ });
    expect(install).toBeChecked();
    expect(screen.queryByRole("radio", { name: /^None, I make art myself/ })).toBeNull();
    // The step is its own screen, so its one other choice, the picture service, is shown open: nothing is folded away.
    expect(document.querySelector("details")).toBeNull();
    const services = screen.getByRole("radiogroup", { name: "Picture service" });
    expect(services).toBeVisible();
    const backends = within(services).getAllByRole("radio");
    expect(backends.map((radio) => radio.getAttribute("value"))).toEqual(["chatgpt_login", "openai", "gemini", "fal", "comfyui"]);
    expect(backends[0]).toBeChecked();
    expect(screen.queryByRole("radio", { name: /OpenAI Images API/ })).toBeNull();
    fireEvent.click(within(services).getByRole("radio", { name: /^OpenAI/ }));
    expect(within(services).getByRole("radio", { name: /^OpenAI/ })).toBeChecked();
    expect(screen.getByLabelText("OpenAI API key")).toBeInTheDocument();
    expect(screen.queryByLabelText("Gemini API key")).toBeNull();
    fireEvent.click(install);
    expect(screen.getByLabelText("image choice")).toHaveTextContent("none");
    expect(screen.queryByRole("radiogroup", { name: "Picture service" })).toBeNull();
  });

  it("selects the hoi4-imagegen component with the checkbox and leaves no image component behind for none", () => {
    window.history.replaceState({}, "", "/?screenshot=image-generation");
    const fixture = documentationFixture(readyState());
    function ControlledImageStep() {
      const [state, setState] = useState({ ...fixture, selectedComponents: [] as string[] });
      return <><ImageGenerationSetup state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} /><output aria-label="selected image components">{state.selectedComponents.join(",")}</output><output aria-label="image choice">{state.imageGeneration.primary_provider}</output></>;
    }
    render(<ControlledImageStep />);
    expect(imageGenerationComponentIds(fixture.imageGeneration, fixture.manifestPreview)).toContain("imagegen.hoi4_imagegen");
    expect(screen.getByLabelText("selected image components")).toHaveTextContent("imagegen.hoi4_imagegen");
    fireEvent.click(screen.getByRole("checkbox", { name: /Install hoi4-imagegen/ }));
    expect(screen.getByLabelText("image choice")).toHaveTextContent("none");
    expect(screen.getByLabelText("selected image components")).not.toHaveTextContent("imagegen");
    expect(screen.queryByRole("radiogroup", { name: "Picture service" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /Install hoi4-imagegen/ }));
    expect(screen.getByLabelText("selected image components")).toHaveTextContent("imagegen.hoi4_imagegen");
  });

  it("keeps a recorded older provider working and moves it, with its key, only when asked", async () => {
    window.history.replaceState({}, "", "/?screenshot=image-generation");
    const fixture = documentationFixture(readyState());
    vi.mocked(moveImageGenerationCredential).mockResolvedValue({ name: "IMAGE_GENERATION_API_KEY", provider: "windows_credential_manager", reference: "credential://image_generation_api_key/hoi4_imagegen_openai_api_key", provider_id: "hoi4_imagegen_openai_api_key" });
    function ControlledImageStep() {
      const [state, setState] = useState<WizardState>({ ...fixture, imageGeneration: { primary_provider: "openai_api", additional_providers: [], route_settings: { openai_api: { model: "gpt-image-2" } }, credential_references: { "openai_api.api_key": "credential://image_generation_api_key/openai_api_api_key" } } });
      return <><ImageGenerationSetup state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} /><output aria-label="selection">{JSON.stringify(state.imageGeneration)}</output></>;
    }
    render(<ControlledImageStep />);
    expect(screen.getByText(/It keeps working/)).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Use hoi4-imagegen/ })).toBeNull();
    expect(moveImageGenerationCredential).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Move to hoi4-imagegen \(OpenAI\)/ }));
    await waitFor(() => expect(moveImageGenerationCredential).toHaveBeenCalledWith("openai_api", "api_key", "openai_api_key"));
    await waitFor(() => expect(JSON.parse(screen.getByLabelText("selection").textContent!)).toEqual({
      primary_provider: "hoi4_imagegen",
      additional_providers: [],
      route_settings: { hoi4_imagegen: { backend: "openai" } },
      credential_references: { "hoi4_imagegen.openai_api_key": "credential://image_generation_api_key/hoi4_imagegen_openai_api_key" },
    }));
  });

  it("asks for the settings the chosen backend declares and drops them when the backend changes", () => {
    window.history.replaceState({}, "", "/?screenshot=image-generation");
    const fixture = documentationFixture(readyState());
    function ControlledImageStep() {
      const [state, setState] = useState(fixture);
      return <><ImageGenerationSetup state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} /><output aria-label="route settings">{JSON.stringify(state.imageGeneration.route_settings)}</output></>;
    }
    render(<ControlledImageStep />);
    expect(screen.queryByLabelText(/^Endpoint/)).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /^ComfyUI/ }));
    fireEvent.change(screen.getByLabelText("Endpoint"), { target: { value: "http://127.0.0.1:9000" } });
    fireEvent.change(screen.getByLabelText("Workflow (optional)"), { target: { value: "workflows/portrait.json" } });
    expect(JSON.parse(screen.getByLabelText("route settings").textContent!)).toEqual({ hoi4_imagegen: { backend: "comfyui", "providers.comfyui.endpoint": "http://127.0.0.1:9000", "providers.comfyui.workflow": "workflows/portrait.json" } });
    // An address outside this computer over plain http is flagged before anything is planned.
    fireEvent.change(screen.getByLabelText("Endpoint"), { target: { value: "http://192.168.1.4:8188" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/must use https/);
    fireEvent.click(screen.getByRole("radio", { name: /^OpenAI/ }));
    expect(JSON.parse(screen.getByLabelText("route settings").textContent!)).toEqual({ hoi4_imagegen: { backend: "openai" } });
  });

  it("marks an untested backend and asks for a required setting before continuing", () => {
    window.history.replaceState({}, "", "/?screenshot=image-generation");
    const fixture = structuredClone(documentationFixture(readyState()));
    const imagegen = fixture.manifestPreview!.image_generation!.providers.find((provider) => provider.route.kind === "release_binary")!;
    imagegen.route.backends = [
      ...imagegen.route.backends!,
      { id: "openai_compatible", display_name: "OpenAI-compatible", default: false, live_verified: false, credential_field: null, replaces_providers: [], settings: [{ key: "providers.openai_compatible.base_url", kind: "url", required: true, default: null }] },
    ];
    function ControlledImageStep() {
      const [state, setState] = useState(fixture);
      return <><ImageGenerationSetup state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} /><output aria-label="settings problem">{backendSettingsProblem(imagegen.route.backends!, state.imageGeneration.route_settings.hoi4_imagegen) ?? "none"}</output></>;
    }
    render(<ControlledImageStep />);
    expect(screen.getByLabelText("settings problem")).toHaveTextContent("none");
    expect(screen.getAllByText("Untested with the real service.")).toHaveLength(1);
    fireEvent.click(screen.getByRole("radio", { name: /^OpenAI-compatible/ }));
    expect(screen.getByLabelText("settings problem")).toHaveTextContent("Base url is required.");
    fireEvent.change(screen.getByLabelText("Base url"), { target: { value: "https://api.example.com/v1" } });
    expect(screen.getByLabelText("settings problem")).toHaveTextContent("none");
  });

  it("changes nothing when the key move fails", async () => {
    window.history.replaceState({}, "", "/?screenshot=image-generation");
    const fixture = documentationFixture(readyState());
    vi.mocked(moveImageGenerationCredential).mockResolvedValue(null);
    const selection = { primary_provider: "openai_api", additional_providers: [] as string[], route_settings: {}, credential_references: { "openai_api.api_key": "credential://image_generation_api_key/openai_api_api_key" } };
    function ControlledImageStep() {
      const [state, setState] = useState<WizardState>({ ...fixture, imageGeneration: selection });
      return <><ImageGenerationSetup state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} /><output aria-label="selection">{JSON.stringify(state.imageGeneration)}</output></>;
    }
    render(<ControlledImageStep />);
    fireEvent.click(screen.getByRole("button", { name: /Move to hoi4-imagegen/ }));
    expect(await screen.findByText(/Nothing was changed/)).toBeInTheDocument();
    expect(JSON.parse(screen.getByLabelText("selection").textContent!)).toEqual(selection);
  });

  it("leaves a provider no backend covers yet exactly as recorded", () => {
    window.history.replaceState({}, "", "/?screenshot=image-generation");
    const fixture = documentationFixture(readyState());
    render(<ImageGenerationSetup state={{ ...fixture, imageGeneration: { primary_provider: "replicate", additional_providers: [], route_settings: {}, credential_references: {} } }} update={vi.fn()} />);
    expect(screen.getByText(/does not cover it yet/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Move to hoi4-imagegen/ })).toBeNull();
  });

  it("cannot install hoi4-imagegen with a client the provider table does not list", () => {
    window.history.replaceState({}, "", "/?screenshot=image-generation");
    const fixture = { ...documentationFixture(readyState()), primaryCodingEnvironment: "aider", additionalCodingEnvironments: [] as string[] };
    render(<ImageGenerationSetup state={fixture} update={vi.fn()} />);
    expect(screen.getByRole("checkbox", { name: /Install hoi4-imagegen/ })).toBeDisabled();
  });

  it("copies recent diagnostics for a failure report", async () => {
    vi.mocked(readDiagnostics).mockResolvedValue("HOI4 Agentic Setup 0.6.2 on Windows\nanalysis proposal \"script_prefix\" is invalid");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<CopyDiagnosticsButton />);
    fireEvent.click(screen.getByRole("button", { name: "Copy diagnostics" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining("script_prefix")));
    expect(await screen.findByRole("status")).toHaveTextContent("Diagnostics copied.");
  });

  it("sends image API keys to the OS vault bridge and clears the password draft", async () => {
    window.history.replaceState({}, "", "/?screenshot=image-generation");
    const fixture = documentationFixture(readyState());
    vi.mocked(storeImageGenerationCredential).mockResolvedValue({ name: "IMAGE_GENERATION_API_KEY", provider: "windows_credential_manager", reference: "credential://image_generation_api_key/openai_api_api_key", provider_id: "openai_api_api_key" });
    function ControlledImageStep() {
      const [state, setState] = useState({ ...fixture, imageGenerationCredentialDrafts: {} });
      return <ImageGenerationSetup state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
    }
    render(<ControlledImageStep />);
    fireEvent.click(screen.getByRole("radio", { name: /^OpenAI/ }));
    const input = screen.getByLabelText("OpenAI API key");
    fireEvent.change(input, { target: { value: "sk-test-image-key" } });
    fireEvent.click(screen.getByRole("button", { name: "Store" }));
    await waitFor(() => expect(storeImageGenerationCredential).toHaveBeenCalledWith("hoi4_imagegen", "openai_api_key", "sk-test-image-key"));
    expect(await screen.findByText(/credential stored on this computer/i)).toBeInTheDocument();
    expect(input).toHaveValue("");
  });

  it("provides sanitized development-only states for public screenshots", () => {
    const base = readyState();
    window.history.replaceState({}, "", "/?screenshot=ready");
    const fixture = documentationFixture(base);

    expect(isDocumentationScreenshot()).toBe(true);
    expect(fixture.screen).toBe("ready");
    expect(fixture.identity.displayName).toBe("Atlantis Rising");
    expect(fixture.codexAccount?.email).toBeUndefined();
    expect(fixture.meshKeyDraft).toBeFalsy();
    expect(fixture.manifestPreview?.components.find((item) => item.id === "mcp.hoi4_agent_tools")?.platforms).toEqual(["windows"]);
    expect(fixture.manifestPreview?.components.find((item) => item.id === "workflow.3d")?.platforms).toEqual(["all"]);
  });

  it("says why each file stays after a removal", () => {
    const operations = [
      { action: "skip", destination: "AGENTS.md", local_state: "modified", local_sha256: "a", resolution: "keep_user_modification" },
      { action: "skip", destination: "CLAUDE.md", local_state: "unmodified", local_sha256: "b", resolution: "reverse_merge_required" },
      // The mod's own files are released whether or not the person edited them.
      { action: "skip", destination: "descriptor.mod", local_state: "modified", local_sha256: "c", resolution: "mcp_route_release" },
      { action: "skip", destination: "gone.md", local_state: "modified", local_sha256: null, resolution: "keep_user_modification" },
      { action: "delete_managed", destination: "x.md", local_state: "unmodified", local_sha256: "d", resolution: "managed_remove" },
    ] as never;
    expect(keptOnRemoval(operations)).toEqual({ changed: ["AGENTS.md"], modFiles: ["CLAUDE.md", "descriptor.mod"] });

    render(<Ready state={{ ...readyState(), readiness: null, removalSummary: { removed: 2, changed: [], modFiles: ["CLAUDE.md", "descriptor.mod", "README.md", "thumbnail.png"] } }} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.getByText("Kept 4 files that belong to your mod.")).toBeInTheDocument();
    expect(screen.queryByText(/you changed/)).not.toBeInTheDocument();
    expect(screen.getByText("Show files")).toBeInTheDocument();
    cleanup();

    render(<DryRun state={{ ...readyState(), screen: "dry-run", maintenanceMode: "remove", plan: { plan_id: "p", operations: [
      { id: "1", action: "skip", destination: "CLAUDE.md", local_state: "unmodified", local_sha256: "b", resolution: "reverse_merge_required" },
      { id: "2", action: "delete_managed", destination: "x.md", local_state: "unmodified", local_sha256: "d" },
    ], conflicts: [], external_actions: [], generated_artifacts: [] } } as never} update={vi.fn()} />);
    expect(screen.getByText("Kept, part of your mod")).toBeInTheDocument();
    expect(screen.queryByText("Already up to date")).not.toBeInTheDocument();
    // The list holds kept files too, so it is not called "Files to change".
    expect(screen.getByText("All files · 2", { selector: "summary" })).toBeInTheDocument();
  });

  it("provides a sanitized coding-environment visual regression state", () => {
    window.history.replaceState({}, "", "/?screenshot=environments");
    const fixture = documentationFixture(readyState());

    expect(fixture.screen).toBe("environments");
    expect(fixture.primaryCodingEnvironment).toBe("codex");
    expect(fixture.additionalCodingEnvironments).toEqual(["claude_code"]);
    expect(fixture.identity.projectRoot).toContain("C:\\Users\\Player\\");
  });

  it("provides a sanitized interrupted-installation screenshot state", () => {
    window.history.replaceState({}, "", "/?screenshot=recovery");
    const fixture = documentationFixture(readyState());

    expect(fixture.screen).toBe("recovery");
    expect(fixture.identity.projectRoot).toContain("C:\\Users\\Player\\");
    expect(fixture.transaction?.last_checkpoint).toBe("validation");
    expect(fixture.transaction?.operations).toHaveLength(1146);
    expect(fixture.transaction?.error?.message).not.toMatch(/klimp|token|secret/i);
  });

  it("ignores unknown documentation screenshot routes", () => {
    const base = readyState();
    window.history.replaceState({}, "", "/?screenshot=unknown");
    expect(isDocumentationScreenshot()).toBe(false);
    expect(documentationFixture(base)).toBe(base);
  });

  it("does not offer ChatGPT source packaging from findings or update", () => {
    const finding = {
      id: "skill.inventory",
      label: "Skills",
      value: JSON.stringify({ count: 1 }),
      confidence: 1,
      status: "accepted",
      evidence: "A direct project skill was detected.",
    } as ScanFinding;
    render(<Findings
      state={readyState()}
      findings={[finding]}
      selected={finding.id}
      setSelected={vi.fn()}
      setFindings={vi.fn()}
      onConfirmAnalysis={vi.fn().mockResolvedValue(undefined)}
      onManageExisting={vi.fn()}
    />);

    expect(screen.queryByRole("button", { name: /ChatGPT/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/ChatGPT/)).not.toBeInTheDocument();
    cleanup();

    render(<Update
      state={readyState()}
      update={vi.fn()}
      findings={[]}
      setFindings={vi.fn()}
      onMaintenance={vi.fn()}
      onStartMaintenance={vi.fn()}
      onReanalyze={vi.fn().mockResolvedValue(true)}
    />);

    expect(screen.queryByRole("button", { name: /ChatGPT/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/ChatGPT/)).not.toBeInTheDocument();
  });

  it("shows blocking core scan conflicts in the review surface", () => {
    const conflict = {
      id: "conflict.git.inspection",
      category: "conflict",
      label: "Blocking conflict · unsafe git configuration",
      value: "Git configuration changed during inspection.",
      evidenceExcerpt: "Git configuration changed during inspection.",
      confidence: 1,
      status: "blocking",
      evidence: ".git - Git configuration changed during inspection.",
      evidencePath: ".git",
      origin: "deterministic",
      recommendation: "Resolve this blocking conflict before planning.",
    } as ScanFinding;
    render(<Findings
      state={readyState()}
      findings={[conflict]}
      selected={conflict.id}
      setSelected={vi.fn()}
      setFindings={vi.fn()}
      onConfirmAnalysis={vi.fn().mockResolvedValue(undefined)}
      onManageExisting={vi.fn()}
    />);

    expect(screen.getAllByText("Blocking conflict · unsafe git configuration").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Git configuration changed during inspection.").length).toBeGreaterThan(0);
  });

  it("keeps semantic planning estimates bounded within each real stage", () => {
    const startedAt = Date.parse("2026-08-02T12:00:00Z");
    expect(estimateSemanticPlanningProgress("preparing", startedAt, startedAt)).toEqual({ percent: 5, remaining: "About 2 minutes remaining" });
    expect(estimateSemanticPlanningProgress("analyzing", startedAt, startedAt + 45_000)).toEqual({ percent: 54, remaining: "About 50 seconds remaining" });
    expect(estimateSemanticPlanningProgress("validating", startedAt, startedAt + 120_000)).toEqual({ percent: 98, remaining: "Less than 10 seconds remaining" });
  });

  it("shows a bounded live estimate while preparing the installation review", () => {
    const startedAt = Date.parse("2026-08-02T12:00:00Z");
    expect(estimatePlanPreparationProgress(startedAt, startedAt)).toEqual({ percent: 4, remaining: "About 30 seconds remaining" });
    expect(estimatePlanPreparationProgress(startedAt, startedAt + 15_000)).toEqual({ percent: 50, remaining: "About 15 seconds remaining" });
    expect(estimatePlanPreparationProgress(startedAt, startedAt + 60_000)).toEqual({ percent: 96, remaining: "a first install can take a few minutes", overdue: true });
  });

  it("lets the returned update reanalysis be confirmed from the Update screen", async () => {
    const record = { analysis_id: "maintenance", confirmed_fields: [] } as unknown as WizardState["codexAnalysisRecord"];
    const onConfirmAnalysis = vi.fn().mockResolvedValue(undefined);
    render(<Update
      state={{
        ...initialState,
        aiProvider: "claude_account",
        maintenanceEvidenceReady: true,
        codexAnalysis: semanticAnalysisFixture() as unknown as WizardState["codexAnalysis"],
        codexAnalysisRecord: record,
        maintenanceCodexAnalysisRecord: record,
      } as WizardState}
      update={vi.fn()}
      findings={[]}
      setFindings={vi.fn()}
      onMaintenance={vi.fn()}
      onStartMaintenance={vi.fn()}
      onReanalyze={vi.fn().mockResolvedValue(true)}
      onConfirmAnalysis={onConfirmAnalysis}
    />);

    const review = screen.getByRole("region", { name: /proposal review/i });
    fireEvent.click(within(review).getByRole("button", { name: /^Confirm/ }));
    await waitFor(() => expect(onConfirmAnalysis).toHaveBeenCalledTimes(1));
  });

  it("shows Update and repair as three tasks, each on its own short page", () => {
    const onStartMaintenance = vi.fn();
    const onMaintenance = vi.fn();
    render(<Update
      state={{ ...readyState(), aiProvider: "codex", existingInstallationDetected: true, maintenanceEvidenceReady: false, findings: [] } as unknown as WizardState}
      update={vi.fn()}
      findings={[]}
      setFindings={vi.fn()}
      onMaintenance={onMaintenance}
      onStartMaintenance={onStartMaintenance}
      onReanalyze={vi.fn().mockResolvedValue(true)}
    />);
    expect(screen.getByRole("region", { name: "Installed state" })).toBeInTheDocument();
    for (const task of ["Update everything", "Repair installation", "Add or remove parts"]) expect(screen.getByRole("button", { name: new RegExp(task) })).toBeInTheDocument();
    // The picker holds no settings: those live on the task pages.
    expect(screen.queryByRole("combobox", { name: "Target version" })).not.toBeInTheDocument();
    expect(screen.queryByText("Live testing")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Recover interrupted setup" }));
    expect(onMaintenance).toHaveBeenCalledWith("recovery");

    fireEvent.click(screen.getByRole("button", { name: /Update everything/ }));
    expect(screen.getByRole("combobox", { name: "Target version" })).toBeInTheDocument();
    // The task page has no button of its own: the footer primary starts it, and Back returns to the task list.
    expect(screen.queryByRole("button", { name: "Check for updates" })).not.toBeInTheDocument();
    expect(maintenanceTaskStart({ maintenanceTask: "update" })).toBe("update");
    cleanup();
    render(<Update
      state={{ ...readyState(), aiProvider: "codex", existingInstallationDetected: true, maintenanceEvidenceReady: false, findings: [], maintenanceTask: "pick" } as unknown as WizardState}
      update={vi.fn()}
      findings={[]}
      setFindings={vi.fn()}
      onMaintenance={onMaintenance}
      onStartMaintenance={onStartMaintenance}
      onReanalyze={vi.fn().mockResolvedValue(true)}
    />);
    expect(screen.queryByRole("combobox", { name: "Target version" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove components" }));
    expect(onStartMaintenance).toHaveBeenCalledWith("remove");
  });

  it("opens every prepared maintenance plan in a visible review step", () => {
    expect(maintenanceReviewScreen({ conflicts: [] })).toBe("dry-run");
    expect(maintenanceReviewScreen({ conflicts: [{ selected: undefined }] as never })).toBe("conflict");
  });

  it("prevents duplicate maintenance analysis and discards a late response after retargeting", async () => {
    enableTauriRuntime();
    vi.mocked(readCodexAccount).mockResolvedValue({ available: true, authenticated: true, auth_mode: "chatgpt", usage_limited: false });
    window.__HOI4_DOCUMENTATION_STATE__ = {
      ...initialState, ...readyState(), identity: { ...initialState.identity, ...readyState().identity },
      screen: "update", projectPathsOverridden: true,
    };
    vi.mocked(scanProject).mockResolvedValue({
      findings: [{ id: "descriptor.name", category: "descriptor", label: "Name", value: "Example", status: "accepted", confidence: 1, evidencePath: "descriptor.mod", evidenceExcerpt: "name=\"Example\"" }],
      scanId: "update-scan", projectRoot: "C:\\mods\\cold-war-curtain", partial: false, cancelled: false, limitsHit: [], completedAt: "2026-10-15T00:00:00Z",
    } as never);
    let finish: ((response: Awaited<ReturnType<typeof runCodexAnalysisResult>>) => void) | undefined;
    vi.mocked(runCodexAnalysisResult).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Update everything/ }));
    fireEvent.click(screen.getByRole("button", { name: "Scan the project" }));
    const run = await screen.findByRole("button", { name: "Run Codex reanalysis" });
    fireEvent.click(run);
    await waitFor(() => expect(runCodexAnalysisResult).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("combobox", { name: "Target version" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Review in progress…" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Review in progress…" }));
    expect(runCodexAnalysisResult).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runCodexAnalysisResult).mock.calls[0][0].constraints).toMatchObject({ update_source: { mode: "latest" } });
    // Programmatic state change models navigation or a late external update.
    fireEvent.change(screen.getByRole("combobox", { name: "Target version" }), { target: { value: "pinned_release" } });
    await act(async () => finish?.({ value: { analysis: semanticAnalysisFixture(), record: { analysis_id: "stale", confirmed_fields: [] } } as unknown as CodexAnalysisResult }));
    expect(screen.queryByRole("button", { name: "Confirm Codex suggestions" })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Target version" })).toHaveValue("pinned_release");
  });

  it("confirms an update of an opened mod with the values of its analysis, never with empty ones", async () => {
    // The app starts with an empty description and empty names. The core refuses empty values, so an update after a
    // restart could not be confirmed. What was read from the mod stays.
    enableTauriRuntime();
    vi.mocked(readCodexAccount).mockResolvedValue({ available: true, authenticated: true, auth_mode: "chatgpt", usage_limited: false });
    window.__HOI4_DOCUMENTATION_STATE__ = {
      ...initialState, ...readyState(), description: "", folderProfile: [],
      identity: { ...initialState.identity, ...readyState().identity, displayName: "Read From The Mod", projectId: "", scriptPrefix: "", primaryNamespace: "", descriptorTags: [] },
      screen: "update", projectPathsOverridden: true,
    };
    vi.mocked(scanProject).mockResolvedValue({
      findings: [{ id: "descriptor.name", category: "descriptor", label: "Name", value: "Example", status: "accepted", confidence: 1, evidencePath: "descriptor.mod", evidenceExcerpt: "name=\"Example\"" }],
      scanId: "update-scan", projectRoot: "C:\\mods\\cold-war-curtain", partial: false, cancelled: false, limitsHit: [], completedAt: "2026-10-15T00:00:00Z",
    } as never);
    const record = { analysis_id: "semantic-analysis", confirmed_fields: [] };
    vi.mocked(runCodexAnalysisResult).mockResolvedValue({ value: { analysis: semanticAnalysisFixture(), record } as unknown as CodexAnalysisResult });
    vi.mocked(confirmCodexAnalysis).mockResolvedValue({ ...record, confirmed_fields: ["display_name"] } as never);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Update everything/ }));
    fireEvent.click(screen.getByRole("button", { name: "Scan the project" }));
    fireEvent.click(await screen.findByRole("button", { name: "Run Codex reanalysis" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirm Codex suggestions" }));
    await waitFor(() => expect(confirmCodexAnalysis).toHaveBeenCalledTimes(1));
    expect(vi.mocked(confirmCodexAnalysis).mock.calls[0][2]).toMatchObject({
      description: "A focused alternate-history project.", folderProfile: ["common", "events"],
      identity: { displayName: "Read From The Mod", projectId: "iron_dawn", scriptPrefix: "id", primaryNamespace: "id", descriptorTags: ["Alternative History", "Events"] },
    });
  });

  it("estimates remaining installation time from measured elapsed progress", () => {
    const now = Date.parse("2026-08-02T12:01:00Z");
    expect(estimateRemainingTime(50, "2026-08-02T12:00:00Z", now)).toBe("About 1 minute remaining");
    expect(estimateRemainingTime(0, "2026-08-02T12:00:00Z", now)).toBe("Calculating time remaining");
    expect(estimateRemainingTime(100, "2026-08-02T12:00:00Z", now)).toBe("Complete");
  });
  it("reports truthful rollback backup progress from the child journal", () => {
    expect(recoveryProgress({
      transaction_kind: "rollback",
      state: "preflight",
      operations: [
        { id: "rollback-1", action: "replace", status: "pending", destination: "AGENTS.md", backup_path: "backup/1.bak" },
        { id: "rollback-2", action: "replace", status: "pending", destination: "README.md", backup_path: null, after_exists: null },
        { id: "rollback-3", action: "skip", status: "rolled_back", destination: "kept.txt" },
      ],
    } as never)).toMatchObject({
      complete: 1,
      total: 2,
      percent: 50,
      current: "README.md",
      label: "Saving file 1 of 2",
    });
  });
  it("offers an available signed update and installs it only when asked", async () => {
    enableTauriRuntime();
    vi.mocked(checkForAppUpdate).mockResolvedValue({
      value: { currentVersion: "0.1.1", availableVersion: "0.2.0", available: true },
    });

    render(<StrictMode><App /></StrictMode>);

    expect(await screen.findByText("Version 0.2.0 is available.")).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(installAppUpdate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Update now" }));
    expect(await screen.findByText(/Installing version 0\.2\.0\. The app restarts when it is done/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Update now" })).not.toBeInTheDocument();
    await waitFor(() => expect(installAppUpdate).toHaveBeenCalledTimes(1));
  });

  it("keeps Update now off while a step runs, because installing restarts the app", async () => {
    enableTauriRuntime();
    vi.mocked(checkForAppUpdate).mockResolvedValue({
      value: { currentVersion: "0.1.1", availableVersion: "0.2.0", available: true },
    });
    window.__HOI4_DOCUMENTATION_STATE__ = {
      ...initialState, ...readyState(), identity: { ...initialState.identity, ...readyState().identity },
      screen: "update", projectPathsOverridden: true,
    };
    vi.mocked(scanProject).mockResolvedValue({
      findings: [{ id: "descriptor.name", category: "descriptor", label: "Name", value: "Example", status: "accepted", confidence: 1, evidencePath: "descriptor.mod", evidenceExcerpt: "name=\"Example\"" }],
      scanId: "update-scan", projectRoot: "C:\\mods\\cold-war-curtain", partial: false, cancelled: false, limitsHit: [], completedAt: "2026-10-15T00:00:00Z",
    } as never);
    let finish: ((response: Awaited<ReturnType<typeof runCodexAnalysisResult>>) => void) | undefined;
    vi.mocked(runCodexAnalysisResult).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(<App />);
    expect(await screen.findByRole("button", { name: "Update now" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: /Update everything/ }));
    fireEvent.click(screen.getByRole("button", { name: "Scan the project" }));
    fireEvent.click(await screen.findByRole("button", { name: "Run Codex reanalysis" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Update now" })).toBeDisabled();
      expect(document.querySelector(".app-update-message")).toHaveTextContent("Version 0.2.0 is available. Update after the current step finishes.");
    });
    await act(async () => finish?.({ value: null, error: "stopped" } as never));
    await waitFor(() => expect(screen.getByRole("button", { name: "Update now" })).toBeEnabled());
    expect(installAppUpdate).not.toHaveBeenCalled();
  });

  it("puts an update off for this session with Later", async () => {
    enableTauriRuntime();
    vi.mocked(checkForAppUpdate).mockResolvedValue({
      value: { currentVersion: "0.1.1", availableVersion: "0.2.0", available: true },
    });

    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Later" }));
    expect(screen.queryByText("Version 0.2.0 is available.")).not.toBeInTheDocument();
    expect(installAppUpdate).not.toHaveBeenCalled();
  });

  it("does not interrupt setup when the background update check is offline", async () => {
    enableTauriRuntime();
    vi.mocked(checkForAppUpdate).mockResolvedValue({ value: null, error: "offline" });

    render(<App />);

    await waitFor(() => expect(checkForAppUpdate).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("button", { name: "Update now" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create new mod/i })).toBeInTheDocument();
  });

  it("does not queue duplicate Codex account checks during a pending startup", async () => {
    enableTauriRuntime();
    let resolveAccount: ((value: Awaited<ReturnType<typeof readCodexAccount>>) => void) | undefined;
    vi.mocked(readCodexAccount).mockReturnValue(new Promise((resolve) => { resolveAccount = resolve; }));

    render(<StrictMode><App /></StrictMode>);
    selectCodexProvider();

    await waitFor(() => expect(readCodexAccount).toHaveBeenCalledTimes(1));
    await act(async () => resolveAccount?.({ available: false, authenticated: false, auth_mode: "none", usage_limited: false }));
    expect(await screen.findByRole("button", { name: "Sign in with ChatGPT" })).toBeInTheDocument();
  });

  it("shows a retryable Codex usage-check failure and keeps Continue disabled", async () => {
    enableTauriRuntime();
    vi.mocked(readCodexAccount).mockResolvedValue({
      available: false,
      authenticated: false,
      auth_mode: "",
      usage_limited: false,
      error: "Codex usage could not be checked. Choose Check again to retry.",
    });

    render(<App />);
    selectCodexProvider();

    expect(await screen.findByText("Codex usage could not be checked. Choose Check again to retry.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check again" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });

  it("keeps the wizard usable and offers retry when update installation fails", async () => {
    enableTauriRuntime();
    vi.mocked(checkForAppUpdate).mockResolvedValue({
      value: { currentVersion: "0.1.1", availableVersion: "0.2.0", available: true },
    });
    vi.mocked(installAppUpdate).mockResolvedValue({ value: null, error: "signature rejected" });

    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Update now" }));
    expect(await screen.findByText("Update failed. Try again.")).toBeInTheDocument();
    expect(installAppUpdate).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Retry update" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry update" }));
    await waitFor(() => expect(installAppUpdate).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("button", { name: /create new mod/i })).toBeInTheDocument();
  });

  it("lists only the steps a new mod will see, named like their pages", () => {
    render(<App />);
    const rail = () => within(screen.getByRole("navigation", { name: "Setup phases" }));
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    expect(rail().queryByText("Scan")).not.toBeInTheDocument();
    for (const label of ["Project", "Components", "Workflows", "Git", "Install", "Ready"]) expect(rail().getByText(label)).toBeInTheDocument();
    expect(rail().getAllByRole("listitem")).toHaveLength(6);
    fireEvent.click(screen.getByRole("button", { name: /import existing mod/i }));
    expect(rail().getByText("Scan")).toBeInTheDocument();
    expect(rail().getAllByRole("listitem")).toHaveLength(7);
  });

  it("starts in the Project phase and exposes the two supported entry routes", () => {
    render(<App />);
    expect(screen.getAllByText("HOI4 Agentic Setup").length).toBeGreaterThan(0);
    expect(screen.getByText("Project")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create new mod/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /import existing mod/i })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Setup phases" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create new mod/i })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps Continue disabled until the selected provider is ready", () => {
    render(<App />);

    const continueButton = screen.getByRole("button", { name: "Continue" });
    expect(continueButton).toBeDisabled();
    fireEvent.change(screen.getByLabelText("AI provider"), { target: { value: "claude" } });
    expect(continueButton).toBeDisabled();
  });

  describe("Claude account setup assistant", () => {
    const signedInClaude: AiAccountStatus = { available: true, authenticated: true, provider: "claude_account", model: "claude-haiku-5-5", auth_mode: "claude_account", usage_limited: false };

    it("defaults to Claude with Haiku 5.5 and asks the user to sign in through Claude Code", async () => {
      enableTauriRuntime();
      render(<App />);

      expect(screen.getByLabelText("AI provider")).toHaveValue("claude_account");
      expect(screen.getByLabelText("Model")).toHaveValue("claude-haiku-5-5");
      expect(screen.getByLabelText("Claude model ID")).toHaveValue("claude-haiku-5-5");
      expect(screen.getByLabelText("Reasoning effort")).toHaveValue("medium");
      expect(await screen.findByRole("button", { name: "Sign in to Claude" })).toBeEnabled();
      expect(screen.getByText(/never sees your Claude credentials/i)).toBeInTheDocument();
      expect(screen.queryByLabelText(/API key/i)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
      expect(readAiAccount).toHaveBeenCalledWith("claude_account", "claude-haiku-5-5", "medium", "");
      expect(readCodexAccount).not.toHaveBeenCalled();
    });

    it("allows a Claude Code model ID under Advanced without a live-catalog block", () => {
      function ControlledWelcome() {
        const [state, setState] = useState<WizardState>({
          ...initialState,
          aiModel: "claude-haiku-5-5",
          aiReasoningEffort: "medium",
          aiModelCatalogStatus: "live-missing",
          aiAccount: { ...signedInClaude },
        });
        return <Welcome state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
      }

      render(<ControlledWelcome />);
      fireEvent.click(screen.getByText("Advanced", { selector: "summary" }));
      const model = screen.getByLabelText("Claude model ID");
      fireEvent.change(model, { target: { value: "claude-experimental-6" } });

      expect(model).toHaveValue("claude-experimental-6");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.queryByRole("combobox", { name: "Reasoning effort" })).not.toBeInTheDocument();
    });

    it("offers the official installer page when Claude Code is missing", async () => {
      enableTauriRuntime();
      vi.mocked(readAiAccount).mockResolvedValue({ available: false, authenticated: false, provider: "claude_account", model: "claude-haiku-5-5", auth_mode: "claude_account", usage_limited: false, error: "Claude Code is not installed. Install it, then choose Check again." });
      render(<App />);

      expect(await screen.findByText("Claude Code is not installed. Install it, then choose Check again.")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /Install Claude Code/ }));
      await waitFor(() => expect(openExternalUrlResult).toHaveBeenCalledWith("https://code.claude.com/docs/en/setup"));
      expect(screen.queryByRole("button", { name: "Sign in to Claude" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
      // Continue says in one line what it waits for; the choice itself is never blocked.
      expect(screen.getByText("Continue needs a working setup assistant: install Claude Code, or choose another one above.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Continue" })).toHaveAccessibleDescription(/install Claude Code/);
      const picker = screen.getByLabelText("AI provider");
      expect(picker).toBeEnabled();
      expect(screen.getByRole("button", { name: "Check again" })).toBeEnabled();
      fireEvent.change(picker, { target: { value: "deepseek" } });
      expect(picker).toHaveValue("deepseek");
      // Changing back to the missing client is allowed too.
      fireEvent.change(picker, { target: { value: "claude_account" } });
      expect(picker).toHaveValue("claude_account");
    });

    it("links to the official Codex page when Codex is not on this computer, and keeps every provider choosable", async () => {
      enableTauriRuntime();
      vi.mocked(readCodexAccount).mockResolvedValue({ available: false, authenticated: false, auth_mode: "none", usage_limited: false, error: "Codex is not installed or could not be found. Install or update Codex, then choose Check again." });
      render(<App />);
      selectCodexProvider();
      expect(await screen.findByText(/Codex is not installed or could not be found/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Get Codex/ })).toHaveAttribute("href", "https://developers.openai.com/codex/cli");
      expect(screen.getByRole("button", { name: "Check again" })).toBeEnabled();
      expect(screen.getByLabelText("AI provider")).toBeEnabled();
      expect(screen.getByText(/^Continue needs a working setup assistant: sign in with ChatGPT through Codex, or choose another one above\.$/)).toBeInTheDocument();
    });

    it("runs Claude Code sign-in and enables Continue once the account is signed in", async () => {
      enableTauriRuntime();
      vi.mocked(waitForClaudeLoginResult).mockResolvedValue({ value: signedInClaude });
      render(<App />);

      fireEvent.click(await screen.findByRole("button", { name: "Sign in to Claude" }));

      expect(await screen.findByText("Signed in to Claude")).toBeInTheDocument();
      expect(startClaudeLogin).toHaveBeenCalledTimes(1);
      expect(waitForClaudeLoginResult).toHaveBeenCalledWith("claude-login", "claude-haiku-5-5");
      await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
    });

    it("shows one busy sign-in state and cancels the pending Claude Code login", async () => {
      enableTauriRuntime();
      vi.mocked(waitForClaudeLoginResult).mockReturnValue(new Promise(() => undefined));
      render(<App />);

      fireEvent.click(await screen.findByRole("button", { name: "Sign in to Claude" }));
      const pending = await screen.findByRole("button", { name: "Waiting for browser sign-in…" });
      expect(pending).toBeDisabled();
      expect(pending).toHaveAttribute("aria-busy", "true");
      expect(screen.getByText(/claude auth login/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Cancel sign-in" }));

      await waitFor(() => expect(cancelClaudeLogin).toHaveBeenCalledWith("claude-login"));
      expect(await screen.findByRole("button", { name: "Sign in to Claude" })).toBeEnabled();
      expect(screen.getAllByText("Claude sign-in cancelled. You can try again.").length).toBeGreaterThan(0);
    });

    it("cancels a pending Claude sign-in when another provider is selected", async () => {
      enableTauriRuntime();
      let finishLogin: ((result: { value: AiAccountStatus }) => void) | undefined;
      vi.mocked(waitForClaudeLoginResult).mockReturnValue(new Promise((resolve) => { finishLogin = resolve; }));
      render(<App />);

      fireEvent.click(await screen.findByRole("button", { name: "Sign in to Claude" }));
      await screen.findByRole("button", { name: "Waiting for browser sign-in…" });
      fireEvent.change(screen.getByLabelText("AI provider"), { target: { value: "kimi" } });

      await waitFor(() => expect(cancelClaudeLogin).toHaveBeenCalledWith("claude-login"));
      await act(async () => finishLogin?.({ value: signedInClaude }));
      expect(screen.getByLabelText("AI provider")).toHaveValue("kimi");
      expect(screen.queryByText("Signed in to Claude")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    });

    it("keeps the draft usable when Claude sign-in does not finish", async () => {
      enableTauriRuntime();
      render(<App />);

      fireEvent.click(await screen.findByRole("button", { name: "Sign in to Claude" }));

      expect((await screen.findAllByText("Claude sign-in did not finish.")).length).toBeGreaterThan(0);
      expect(screen.getByRole("button", { name: "Sign in to Claude" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    });

    it("signs out through Claude Code and clears provider-bound analysis", async () => {
      enableTauriRuntime();
      const update = vi.fn();
      vi.mocked(readAiAccount).mockResolvedValue({ ...signedInClaude, authenticated: false, error: "Sign in to Claude to continue." });
      render(<Welcome state={{ ...initialState, aiAccount: signedInClaude, codexAnalysisRecord: { analysis_id: "a" } as never }} update={update} />);

      fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

      await waitFor(() => expect(logoutClaudeResult).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(update).toHaveBeenCalledWith(expect.objectContaining({ codexAnalysisRecord: undefined, codexAnalysis: undefined, aiAccount: expect.objectContaining({ authenticated: false }) })));
    });

    it("lets the user switch to an Anthropic API key without losing the Haiku default", () => {
      function ControlledWelcome() {
        const [state, setState] = useState<WizardState>({ ...initialState, aiAccount: { available: true, authenticated: false, provider: "claude_account", model: "claude-haiku-5-5", auth_mode: "claude_account", usage_limited: false, error: "Sign in to Claude to continue." } });
        return <Welcome state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
      }
      render(<ControlledWelcome />);

      fireEvent.click(screen.getByRole("button", { name: "Use an Anthropic API key instead" }));

      expect(screen.getByLabelText("AI provider")).toHaveValue("claude");
      expect(screen.getByLabelText("Model")).toHaveValue("claude-haiku-5-5");
      expect(screen.getByLabelText("Anthropic API key")).toHaveAttribute("type", "password");
    });
  });

  it("selects a setup assistant without presenting it as the future development client", () => {
    function ControlledWelcome() {
      const [state, setState] = useState(welcomeState({ available: false, authenticated: false, auth_mode: "none", usage_limited: false }));
      return <Welcome state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
    }

    render(<ControlledWelcome />);
    fireEvent.change(screen.getByLabelText("AI provider"), { target: { value: "claude" } });

    expect(screen.getByLabelText("Model")).toBeInTheDocument();
    expect(screen.getByLabelText("Provider address")).toBeInTheDocument();
    expect(screen.getByLabelText("Model")).toHaveValue("claude-haiku-5-5");
    expect(screen.getByLabelText("Reasoning effort")).toHaveValue("medium");
    expect(screen.getByLabelText("Provider address")).toHaveValue("https://api.anthropic.com/v1/messages");
    expect(screen.getByLabelText("Anthropic API key")).toHaveAttribute("type", "password");
    expect(screen.getByText("Advanced")).toBeInTheDocument();
    expect(screen.getByText("Only used to prepare the mod. It does not choose the AI you build the mod with.")).toBeInTheDocument();
    expect(screen.queryByText(/project follows the provider/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText("AI provider")).toHaveValue("claude");
  });

  it("uses the live model catalog and only offers efforts supported by the selected model", async () => {
    enableTauriRuntime();
    vi.mocked(readAiModels).mockResolvedValue([
      { id: "gpt-5.6-luna", display_name: "GPT-5.6 Luna", default_reasoning_effort: "xhigh", supported_reasoning_efforts: ["low", "high", "xhigh", "max"] },
      { id: "deliberate-model", display_name: "Deliberate model", default_reasoning_effort: "max", supported_reasoning_efforts: ["low", "max"] },
    ]);
    function ControlledWelcome() {
      const [state, setState] = useState(welcomeState({ available: true, authenticated: true, auth_mode: "chatgpt", usage_limited: false }));
      return <Welcome state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
    }

    render(<ControlledWelcome />);
    await waitFor(() => expect(within(screen.getByLabelText("Reasoning effort")).getAllByRole("option").map((option) => option.textContent)).toEqual(["Light", "High", "Extra high", "Max"]));
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "deliberate-model" } });

    expect(screen.getByLabelText("Reasoning effort")).toHaveValue("max");
    expect(within(screen.getByLabelText("Reasoning effort")).getAllByRole("option").map((option) => option.textContent)).toEqual(["Light", "Max"]);
  });

  it.each([false, true])("uses Codex's advertised default only for an untouched model choice (explicit=%s)", async (explicit) => {
    enableTauriRuntime();
    vi.mocked(readAiModels).mockResolvedValue([
      { id: "another-model", display_name: "Another model", default_reasoning_effort: "high", supported_reasoning_efforts: ["high"] },
      { id: "server-default", display_name: "Account default", default_reasoning_effort: "medium", supported_reasoning_efforts: ["low", "medium", "high"], is_default: true },
    ]);
    function ControlledWelcome() {
      const [state, setState] = useState({ ...welcomeState({ available: true, authenticated: true, auth_mode: "chatgpt", usage_limited: false }), aiModelChoiceExplicit: explicit });
      return <Welcome state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
    }
    render(<ControlledWelcome />);
    if (explicit) {
      await screen.findByRole("alert");
      expect(screen.getByLabelText("Model")).toHaveValue("gpt-5.6-luna");
    } else {
      await waitFor(() => expect(screen.getByLabelText("Model")).toHaveValue("server-default"));
      expect(screen.getByLabelText("Reasoning effort")).toHaveValue("medium");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    }
  });

  it.each([
    ["codex", "gpt-5.6-luna", "xhigh", ""],
    ["claude", "claude-haiku-4-5-20251001", "high", "https://api.anthropic.com/v1/messages"],
    ["kimi", "kimi-k2.6", "high", "https://api.moonshot.ai/v1/chat/completions"],
    ["glm", "glm-5.2", "high", "https://open.bigmodel.cn/api/paas/v4/chat/completions"],
    ["deepseek", "deepseek-flash", "high", "https://api.deepseek.com/chat/completions"],
    ["local", "local-model", "high", "http://127.0.0.1:11434/v1/chat/completions"],
    ["custom", "custom-model", "high", "https://models.example.test/v1/chat/completions"],
  ] as const)("keeps the %s model control usable when its live catalog fails", async (provider, model, effort, endpoint) => {
    enableTauriRuntime();
    vi.mocked(readAiModels).mockRejectedValue(new Error("catalog offline"));
    function ControlledWelcome() {
      const [state, setState] = useState({
        ...welcomeState({ available: true, authenticated: true, auth_mode: "chatgpt", usage_limited: false }),
        aiProvider: provider,
        aiModel: model,
        aiReasoningEffort: effort,
        aiEndpoint: endpoint,
        aiAccount: provider === "codex" ? null : { available: true, authenticated: true, provider, model, auth_mode: provider === "local" ? "local_or_user_configured" : "api_key", usage_limited: false },
      } as WizardState);
      return <Welcome state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
    }

    render(<ControlledWelcome />);
    await waitFor(() => expect(readAiModels).toHaveBeenCalledWith(provider, endpoint));
    expect(screen.getByLabelText("Model")).toHaveValue(model);
    if (provider === "local" || provider === "custom") {
      expect(screen.getByLabelText("Model")).toHaveAttribute("list", "provider-model-options");
      expect(await screen.findByText(/Live model suggestions could not be refreshed/i)).toBeInTheDocument();
    } else {
      expect(within(screen.getByLabelText("Model")).getByRole("option", { name: model === "claude-haiku-4-5-20251001" ? "Claude Haiku 4.5" : model })).toBeInTheDocument();
      if (provider === "codex") expect(within(screen.getByLabelText("Reasoning effort")).getAllByRole("option")).toHaveLength(1);
      else expect(screen.queryByLabelText("Reasoning effort")).not.toBeInTheDocument();
      expect(await screen.findByText(/Using the built-in model/i)).toBeInTheDocument();
    }
  });

  it.each([
    ["codex", "gpt-5.6-luna", "", false],
    ["claude", "claude-haiku-4-5-20251001", "https://api.anthropic.com/v1/messages", false],
    ["kimi", "kimi-k2.6", "https://api.moonshot.ai/v1/chat/completions", false],
    ["glm", "glm-5.2", "https://open.bigmodel.cn/api/paas/v4/chat/completions", false],
    ["deepseek", "deepseek-flash", "https://api.deepseek.com/chat/completions", false],
    ["local", "local-model", "http://127.0.0.1:11434/v1/chat/completions", true],
    ["custom", "custom-model", "https://models.example.test/v1/chat/completions", true],
  ] as const)("distinguishes an empty %s catalog from a live result", async (provider, model, endpoint, manual) => {
    enableTauriRuntime();
    vi.mocked(readAiModels).mockResolvedValue([]);
    function ControlledWelcome() {
      const [state, setState] = useState({
        ...welcomeState({ available: true, authenticated: true, auth_mode: "chatgpt", usage_limited: false }),
        aiProvider: provider,
        aiModel: model,
        aiEndpoint: endpoint,
        aiAccount: provider === "codex" ? null : { available: true, authenticated: true, provider, model, auth_mode: provider === "local" ? "local_or_user_configured" : "api_key", usage_limited: false },
      } as WizardState);
      return <Welcome state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
    }

    render(<ControlledWelcome />);
    expect(await screen.findByText(manual ? /No live model suggestions were returned/i : /Using the built-in model list/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Model")).toHaveValue(model);
  });

  it.each(["local", "custom"] as const)("keeps the %s model field editable while showing live suggestions", async (provider) => {
    enableTauriRuntime();
    vi.mocked(readAiModels).mockResolvedValue([{ id: "suggested-model", display_name: "Suggested model", default_reasoning_effort: "high", supported_reasoning_efforts: ["high"] }]);
    function ControlledWelcome() {
      const [state, setState] = useState({
        ...welcomeState({ available: true, authenticated: true, auth_mode: "chatgpt", usage_limited: false }),
        aiProvider: provider,
        aiModel: "entered-model",
        aiEndpoint: provider === "local" ? "http://127.0.0.1:11434/v1/chat/completions" : "https://models.example.test/v1/chat/completions",
        aiAccount: { available: true, authenticated: true, provider, model: "entered-model", auth_mode: provider === "local" ? "local_or_user_configured" : "api_key", usage_limited: false },
      } as WizardState);
      return <Welcome state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
    }

    render(<ControlledWelcome />);
    await waitFor(() => expect(document.querySelector('datalist option[value="suggested-model"]')).toBeInTheDocument());
    const modelInput = screen.getByRole("combobox", { name: /^Model/ });
    fireEvent.change(modelInput, { target: { value: "another-model" } });
    expect(modelInput).toHaveValue("another-model");
  });

  it("opens only the fixed provider account page from the simple connection flow", async () => {
    enableTauriRuntime();
    function ControlledWelcome() {
      const [state, setState] = useState(welcomeState({ available: false, authenticated: false, auth_mode: "none", usage_limited: false }));
      return <Welcome state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
    }

    render(<ControlledWelcome />);
    fireEvent.change(screen.getByLabelText("AI provider"), { target: { value: "claude" } });
    fireEvent.click(screen.getByRole("button", { name: "Get Anthropic API key" }));

    await waitFor(() => expect(openExternalUrlResult).toHaveBeenCalledWith("https://platform.claude.com/settings/keys"));
  });

  it("invalidates confirmed analysis when the source version changes", async () => {
    const update = vi.fn();
    render(<Components state={{
      aiProvider: "codex",
      sourceMode: "latest",
      pinnedRef: "",
      selectedComponents: ["core.skills"],
      codexAnalysis: { analysis_id: "analysis" },
      codexAnalysisRecord: { analysis_id: "analysis", confirmed_fields: ["display_name"] },
    } as unknown as WizardState} update={update} />);

    fireEvent.click(screen.getByText("Choose source version"));
    fireEvent.change(screen.getByLabelText("Version"), { target: { value: "pinned_commit" } });

    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      sourceMode: "pinned_commit",
      pinnedRef: "",
      codexAnalysis: undefined,
      codexAnalysisRecord: undefined,
      plan: undefined,
    }));
  });

  it("returns a new project to analysis review after a pinned source edit", async () => {
    enableTauriRuntime();
    vi.mocked(suggestProjectPaths).mockResolvedValue({
      mod_directory: "C:\\mods",
      project_root: "C:\\mods\\atlantis_rising",
      launcher_descriptor_path: "C:\\mods\\atlantis_rising.mod",
      project_exists: false,
      launcher_descriptor_exists: false,
    });
    vi.mocked(runCodexAnalysisResult).mockResolvedValue({ value: {
      analysis: {
        schema_version: "1.0.0", analysis_id: "source-bound-analysis", mode: "new_project_identity", input_sha256: "a".repeat(64),
        project_summary: "A source-bound project", proposals: [], component_recommendations: [], warnings: [],
      },
      record: {
        engine: "codex_app_server", auth_mode: "chatgpt", provider: "codex", model: "default", analysis_id: "source-bound-analysis",
        schema_version: "1.0.0", input_sha256: "a".repeat(64), output_sha256: "b".repeat(64),
        confirmed_fields: ["display_name", "project_id", "script_prefix", "primary_namespace", "project_description", "descriptor_tags", "folder_profile", "agents_profile", "localisation_convention", "documentation_convention"],
        confirmed_at: "2026-08-21T00:00:00Z", source_revision: "c".repeat(40), source_manifest_sha256: "d".repeat(64),
      },
    } as CodexAnalysisResult });
    vi.mocked(previewSourceManifestResult).mockResolvedValue({ value: {
      schema_version: "1.0.0", manifest_id: "source-bound", source: { repository: "hoopsmc/Agentic-HOI4-Modding", mode: "latest", resolved_revision: "c".repeat(40), manifest_sha256: "d".repeat(64), manifest_origin: "remote" },
      repository: { provider: "github", owner: "hoopsmc", name: "Agentic-HOI4-Modding", default_branch: "main" },
      components: [{ id: "core.skills", display_name: "Skills", category: "skill", optional: false, platforms: ["all"], source: { kind: "tree", path: ".agents/skills" }, destination: { path: ".agents/skills/", ownership: "managed" }, dependencies: [], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [], update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true } }],
      profiles: [{ id: "core", display_name: "Core", components: ["core.skills"], default: true }],
    } as unknown as SourceManifestPreview });

    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    nameTheMod();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByRole("heading", { name: "Project identity" });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByRole("heading", { name: "Coding clients" });
    // Image generation is its own step again, after the coding clients.
    expect(screen.queryByRole("checkbox", { name: /Install hoi4-imagegen/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByRole("heading", { name: "Image generation" });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByRole("heading", { name: "Choose what to install" });
    fireEvent.click(screen.getByText("Choose source version"));
    fireEvent.change(screen.getByLabelText("Version"), { target: { value: "pinned_commit" } });
    fireEvent.change(await screen.findByLabelText("Commit"), { target: { value: "e".repeat(40) } });
    await screen.findByText("Components loaded.");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByRole("heading", { name: "Describe the mod" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Optional workflows" })).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/exact source/i);
  });

  it("returns an existing project to Findings after its pinned source is edited", async () => {
    enableTauriRuntime();
    const manifest = {
      schema_version: "1.0.0", manifest_id: "existing-source", source: { repository: "hoopsmc/Agentic-HOI4-Modding", mode: "latest", resolved_revision: "a".repeat(40), manifest_sha256: "b".repeat(64), manifest_origin: "remote" },
      repository: { provider: "github", owner: "hoopsmc", name: "Agentic-HOI4-Modding", default_branch: "main" },
      components: [{ id: "core.skills", display_name: "Skills", category: "skill", optional: false, platforms: ["all"], source: { kind: "tree", path: ".agents/skills" }, destination: { path: ".agents/skills/", ownership: "managed" }, dependencies: [], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [], update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true } }],
      profiles: [{ id: "core", display_name: "Core", components: ["core.skills"], default: true }],
    } as unknown as SourceManifestPreview;
    window.__HOI4_DOCUMENTATION_STATE__ = {
      ...initialState,
      screen: "components",
      mode: "existing",
      aiProvider: "codex",
      aiModel: "gpt-5.6-luna",
      aiReasoningEffort: "xhigh",
      codexAccount: { available: true, authenticated: true, auth_mode: "chatgpt", usage_limited: false },
      codexAnalysis: { analysis_id: "existing-analysis" } as never,
      codexAnalysisRecord: { analysis_id: "existing-analysis", confirmed_fields: ["display_name"] } as never,
      manifestPreview: manifest,
      selectedComponents: ["core.skills"],
    };
    vi.mocked(previewSourceManifestResult).mockResolvedValue({ value: manifest });

    render(<App />);
    await screen.findByRole("heading", { name: "Choose what to install" });
    fireEvent.click(screen.getByText("Choose source version"));
    fireEvent.change(screen.getByLabelText("Version"), { target: { value: "pinned_release" } });
    fireEvent.change(await screen.findByLabelText("Release"), { target: { value: "v0.2.12" } });
    await screen.findByText("Components loaded.");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByRole("heading", { name: "Nothing to review" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Confirm scan findings" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Optional workflows" })).not.toBeInTheDocument();
  });

  it("classifies manifest platform support without enabling Windows workflows on macOS", () => {
    const component = { platforms: ["windows"] } as unknown as SourceManifestPreview["components"][number];
    expect(manifestComponentSupportsPlatform(component, "windows")).toBe(true);
    expect(manifestComponentSupportsPlatform(component, "macos")).toBe(false);
  });

  it("keeps a missing 3D route visibly unavailable instead of opening Mesh setup", () => {
    render(<Workflows state={{ aiProvider: "codex", meshSelected: true, superEventsSelected: false, selectedComponents: [], manifestPreview: { components: [] } } as unknown as WizardState} update={vi.fn()} />);

    const mesh = screen.getByRole("switch", { name: /3D models workflow/ });
    expect(mesh).toBeDisabled();
    expect(mesh).toHaveAttribute("aria-checked", "false");
  });

  it("labels an unsupported manifest workflow on macOS without offering selection", () => {
    const originalUserAgent = navigator.userAgent;
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)" });
    try {
      const workflow = {
        id: "workflow.future_windows",
        display_name: "Future Windows workflow",
        description: "A source-declared optional workflow",
        category: "workflow",
        optional: true,
        platforms: ["windows"],
        source: { kind: "tree", path: ".tools/future" },
        destination: { path: ".tools/future/", ownership: "managed" },
        dependencies: [],
        required_tools: [],
        environment: [],
        expected_files: [],
        capabilities: [],
        validation: [],
        update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true },
      };
      render(<Workflows state={{ aiProvider: "codex", meshSelected: false, superEventsSelected: false, selectedComponents: [], manifestPreview: { components: [workflow] } } as unknown as WizardState} update={vi.fn()} />);

      const future = screen.getByRole("switch", { name: /Future Windows workflow/ });
      expect(future).toBeDisabled();
      expect(screen.getByText("Not available on this computer")).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, "userAgent", { configurable: true, value: originalUserAgent });
    }
  });

  it("tells an Intel Mac that Agent Tools and 3D need Apple silicon", () => {
    // The core drops the macOS route of these components on an Intel Mac, so the
    // preview lists only Windows and Linux for them.
    expect(unavailableHereSentence("workflow.3d", "macos")).toBe("Needs a Mac with Apple silicon.");
    expect(unavailableHereSentence("mcp.hoi4_agent_tools", "macos")).toBe("Needs a Mac with Apple silicon.");
    expect(unavailableHereSentence("workflow.3d", "linux")).toBe("Not available on this computer.");
    expect(unavailableHereSentence("workflow.super_events", "macos")).toBe("Not available on this computer.");
    const originalUserAgent = navigator.userAgent;
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)" });
    try {
      const mesh = {
        id: "workflow.3d", display_name: "3D models workflow", description: "Blender and the HOI4 mesh tools", category: "workflow", optional: true,
        platforms: ["windows", "linux"], source: { kind: "tree", path: ".tools/3d_pipeline" }, destination: { path: ".tools/3d_pipeline/", ownership: "managed" },
        dependencies: [], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [],
        update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true },
      };
      render(<Workflows state={{ aiProvider: "codex", meshSelected: false, superEventsSelected: false, selectedComponents: [], manifestPreview: { components: [mesh] } } as unknown as WizardState} update={vi.fn()} />);
      expect(screen.getByRole("switch", { name: /3D models workflow/ })).toBeDisabled();
      expect(screen.getByText("Needs a Mac with Apple silicon.")).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, "userAgent", { configurable: true, value: originalUserAgent });
    }
  });

  it("does not surface a stale Windows-only MCP route on macOS", () => {
    const originalUserAgent = navigator.userAgent;
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)" });
    try {
      const component = {
        id: "mcp.windows_tools",
        display_name: "Windows tools",
        category: "mcp",
        optional: true,
        platforms: ["windows"],
        source: { kind: "tree", path: ".tools/windows" },
        destination: { path: ".tools/windows/", ownership: "managed" },
        dependencies: [],
        required_tools: [],
        environment: [],
        expected_files: [],
        capabilities: [],
        validation: [],
        update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true },
      };
      render(<Mcp state={{ selectedComponents: [component.id], manifestPreview: { components: [component] } } as unknown as WizardState} />);
      expect(screen.getByText("No integration is selected.")).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, "userAgent", { configurable: true, value: originalUserAgent });
    }
  });

  it("offers a direct retry after manifest loading fails", async () => {
    const manifest = {
      schema_version: "1.0.0",
      manifest_id: "retry",
      source: { repository: "hoopsmc/Agentic-HOI4-Modding", mode: "latest", resolved_revision: "a".repeat(40), manifest_sha256: "b".repeat(64), manifest_origin: "remote" },
      repository: { provider: "github", owner: "hoopsmc", name: "Agentic-HOI4-Modding", default_branch: "main" },
      components: [],
      profiles: [],
    } as unknown as SourceManifestPreview;
    vi.mocked(previewSourceManifestResult)
      .mockResolvedValueOnce({ value: null, error: "temporary source failure" })
      .mockResolvedValueOnce({ value: manifest });

    render(<Components state={{ aiProvider: "codex", sourceMode: "latest", pinnedRef: "", selectedComponents: [] } as unknown as WizardState} update={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: "Retry loading components" }));
    expect(await screen.findByText("Components loaded.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("status")).toHaveFocus());
    expect(previewSourceManifestResult).toHaveBeenCalledTimes(2);
  });

  it("selects newly published default-profile components without an app allowlist", async () => {
    const future = {
      id: "core.future_skills",
      display_name: "Future skills",
      description: "New repository-declared skills",
      category: "skill",
      optional: false,
      platforms: ["all"],
      source: { kind: "tree", path: ".agents/skills/future" },
      destination: { path: ".agents/skills/future/", ownership: "managed" },
      dependencies: [], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [],
      update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true },
    };
    vi.mocked(previewSourceManifestResult).mockResolvedValue({ value: {
      schema_version: "1.0.0",
      manifest_id: "dynamic",
      source: { repository: "hoopsmc/Agentic-HOI4-Modding", mode: "latest", resolved_revision: "a".repeat(40), manifest_sha256: "b".repeat(64), manifest_origin: "remote" },
      repository: { provider: "github", owner: "hoopsmc", name: "Agentic-HOI4-Modding", default_branch: "main" },
      components: [future],
      profiles: [{ id: "core", display_name: "Core", components: [future.id], default: true }],
    } as unknown as SourceManifestPreview });

    function ControlledComponents() {
      const [state, setState] = useState({ aiProvider: "codex", sourceMode: "latest", pinnedRef: "", selectedComponents: [] } as unknown as WizardState);
      return <><Components state={state} update={(patch) => setState((value) => ({ ...value, ...patch }))} /><output aria-label="selected components">{state.selectedComponents.join(",")}</output></>;
    }

    render(<ControlledComponents />);
    expect(await screen.findAllByText("Future skills")).not.toHaveLength(0);
    expect(screen.getByLabelText("selected components")).toHaveTextContent("core.future_skills");
  });

  describe("the Linux setup guide", () => {
    const guide = {
      id: "docs.linux", display_name: "Native Linux setup guide", category: "documentation", optional: true, platforms: ["all"],
      source: { kind: "file", path: "docs/linux.md" }, destination: { path: "docs/linux.md", ownership: "managed" }, dependencies: [], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [],
      update: { strategy: "replace_if_unmodified", remove_obsolete: false, preserve_local_additions: true },
    };
    const userAgent = (value: string) => vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(value);
    const selectedFor = async (agent: string) => {
      userAgent(agent);
      vi.mocked(previewSourceManifestResult).mockResolvedValue({ value: {
        schema_version: "1.0.0", manifest_id: "linux-guide",
        source: { repository: "hoopsmc/Agentic-HOI4-Modding", mode: "latest", resolved_revision: "a".repeat(40), manifest_sha256: "b".repeat(64), manifest_origin: "remote" },
        repository: { provider: "github", owner: "hoopsmc", name: "Agentic-HOI4-Modding", default_branch: "main" },
        components: [guide], profiles: [{ id: "core", display_name: "Core", components: [], default: true }],
      } as unknown as SourceManifestPreview });
      function ControlledComponents() {
        const [state, setState] = useState({ aiProvider: "codex", sourceMode: "latest", pinnedRef: "", selectedComponents: [] } as unknown as WizardState);
        return <><Components state={state} update={(patch) => setState((value) => ({ ...value, ...patch }))} /><output aria-label="selected guide components">{state.selectedComponents.join(",")}</output></>;
      }
      render(<ControlledComponents />);
      await screen.findByText("Components loaded.");
      return screen.getByLabelText("selected guide components");
    };
    afterEach(() => vi.restoreAllMocks());

    it("is ticked by default on Linux", async () => {
      expect(await selectedFor("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15")).toHaveTextContent("docs.linux");
    });

    it.each([
      ["Windows", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"],
      ["macOS", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15"],
    ])("is left unticked, but can be ticked, on %s", async (_name, agent) => {
      const selected = await selectedFor(agent);
      expect(selected).not.toHaveTextContent("docs.linux");
      const row = screen.getByRole("button", { name: /Native Linux setup guide/ });
      expect(row).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(row);
      expect(selected).toHaveTextContent("docs.linux");
    });
  });

  it("does not silently select a newly defaulted optional for an existing installation", async () => {
    const future = {
      id: "workflow.future_tools", display_name: "Future tools", category: "workflow", optional: true, platforms: ["all"],
      source: { kind: "tree", path: ".tools/future" }, destination: { path: ".tools/future/", ownership: "managed" }, dependencies: [], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [],
      update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true },
    };
    vi.mocked(previewSourceManifestResult).mockResolvedValue({ value: {
      schema_version: "1.0.0", manifest_id: "dynamic",
      source: { repository: "hoopsmc/Agentic-HOI4-Modding", mode: "latest", resolved_revision: "a".repeat(40), manifest_sha256: "b".repeat(64), manifest_origin: "remote" },
      repository: { provider: "github", owner: "hoopsmc", name: "Agentic-HOI4-Modding", default_branch: "main" },
      components: [future], profiles: [{ id: "core", display_name: "Core", components: [future.id], default: true }],
    } as unknown as SourceManifestPreview });

    function ControlledComponents() {
      const [state, setState] = useState({ aiProvider: "codex", sourceMode: "latest", pinnedRef: "", selectedComponents: [], existingInstallationDetected: true, installedComponentIds: [], maintenanceOptionalSelections: [] } as unknown as WizardState);
      return <><Components state={state} update={(patch) => setState((value) => ({ ...value, ...patch }))} /><output aria-label="selected existing components">{state.selectedComponents.join(",")}</output></>;
    }

    render(<ControlledComponents />);
    await screen.findByText("Components loaded.");
    expect(screen.getByLabelText("selected existing components")).not.toHaveTextContent("workflow.future_tools");
  });

  it("adds only explicitly selected top-level optional components during maintenance", () => {
    const dependency = {
      id: "workflow.future_tools.runtime", display_name: "Future runtime", category: "workflow", optional: true, platforms: ["all"],
      source: { kind: "tree", path: ".tools/future/runtime" }, destination: { path: ".tools/future/runtime/", ownership: "managed" }, dependencies: [], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [], update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true },
    };
    const parent = { ...dependency, id: "workflow.future_tools", display_name: "Future tools", dependencies: [dependency.id] };
    const state = {
      ...readyState(), existingInstallationDetected: true, installedComponentIds: [], maintenanceOptionalSelections: [parent.id, dependency.id],
      manifestPreview: { components: [parent, dependency], profiles: [] },
    } as unknown as WizardState;

    expect(dynamicMaintenanceOptionalComponentIds(state)).toEqual(["workflow.future_tools"]);
    expect(dynamicMaintenanceOptionalComponentIds({ ...state, installedComponentIds: [parent.id] })).toEqual([]);
  });

  it("renders and selects a future optional workflow from the manifest", () => {
    const future = {
      id: "workflow.future_tools", display_name: "Future tools workflow", description: "New source-declared helper workflow", category: "workflow", optional: true, platforms: ["all"],
      source: { kind: "tree", path: ".tools/future" }, destination: { path: ".tools/future/", ownership: "managed" }, dependencies: [], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [],
      update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true },
    };
    const state = {
      ...readyState(),
      manifestPreview: { components: [future], profiles: [] },
      selectedComponents: [],
      meshSelected: false,
      superEventsSelected: false,
    } as unknown as WizardState;
    function ControlledWorkflows() {
      const [current, setCurrent] = useState(state);
      return <><Workflows state={current} update={(patch) => setCurrent((value) => ({ ...value, ...patch }))} /><output aria-label="selected workflows">{current.selectedComponents.join(",")}</output></>;
    }

    render(<ControlledWorkflows />);
    fireEvent.click(screen.getByRole("switch", { name: /Future tools workflow/ }));
    expect(screen.getByLabelText("selected workflows")).toHaveTextContent("workflow.future_tools");
  });

  it("restores the optional HOI4 Live Tools workflow and its live-testing route", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    const liveTesting = {
      id: "workflow.live_testing", display_name: "Live testing", category: "workflow", optional: true, platforms: ["all"],
      source: { kind: "tree", path: ".claude/skills/hoi4-live-playtest" }, destination: { path: ".claude/skills/hoi4-live-playtest/", ownership: "managed" }, dependencies: [], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [],
      update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true },
    };
    const liveTools = {
      id: "workflow.live_tools", display_name: "HOI4 Live Tools", description: "Install the experimental Windows HOI4 Live Tools runtime.", category: "workflow", optional: true, platforms: ["windows"],
      source: { kind: "tree", path: ".claude/skills" }, destination: { path: ".claude/skills/", ownership: "managed" }, dependencies: ["workflow.live_testing"], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [],
      update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true },
    };
    const state = { ...readyState(), liveTesting: { provider: "none" }, manifestPreview: { components: [liveTesting, liveTools], profiles: [] }, selectedComponents: [], meshSelected: false, superEventsSelected: false } as unknown as WizardState;
    function ControlledWorkflows() {
      const [current, setCurrent] = useState(state);
      return <><Workflows state={current} update={(patch) => setCurrent((value) => ({ ...value, ...patch }))} /><output aria-label="selected workflows">{current.selectedComponents.join(",")}</output><output aria-label="live testing provider">{current.liveTesting.provider}</output></>;
    }

    render(<ControlledWorkflows />);
    const liveToolsSwitch = screen.getByRole("switch", { name: /HOI4 Live Tools/ });
    expect(liveToolsSwitch).toBeEnabled();
    fireEvent.click(liveToolsSwitch);
    expect(screen.getByLabelText("selected workflows")).toHaveTextContent("workflow.live_tools");
    expect(screen.getByLabelText("selected workflows")).toHaveTextContent("workflow.live_testing");
    expect(screen.getByLabelText("live testing provider")).toHaveTextContent("hoi4_live_tools");
  });

  it("shows one parent switch for a manifest workflow dependency closure", () => {
    const dependency = {
      id: "workflow.future_tools.runtime", display_name: "Future runtime internals", category: "workflow", optional: true, platforms: ["all"],
      source: { kind: "tree", path: ".tools/future/runtime" }, destination: { path: ".tools/future/runtime/", ownership: "managed" }, dependencies: [], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [],
      update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true },
    };
    const parent = {
      id: "workflow.future_tools", display_name: "Future tools workflow", category: "workflow", optional: true, platforms: ["all"],
      source: { kind: "tree", path: ".tools/future" }, destination: { path: ".tools/future/", ownership: "managed" }, dependencies: [dependency.id], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [],
      update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true },
    };
    const state = {
      ...readyState(),
      manifestPreview: { components: [parent, dependency], profiles: [] },
      selectedComponents: [],
      meshSelected: false,
      superEventsSelected: false,
    } as unknown as WizardState;

    render(<Workflows state={state} update={vi.fn()} />);

    expect(screen.getByRole("switch", { name: /Future tools workflow/ })).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /Future runtime internals/ })).not.toBeInTheDocument();
  });

  it.each(["repair", "remove"] as const)("scans a newly installed project before %s planning", async (mode) => {
    enableTauriRuntime();
    window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, ...readyState(), identity: { ...initialState.identity, ...readyState().identity }, projectPathsOverridden: true, screen: "update", scanContext: undefined };
    let finishScan: ((value: Awaited<ReturnType<typeof scanProject>>) => void) | undefined;
    vi.mocked(scanProject).mockReturnValue(new Promise((resolve) => { finishScan = resolve; }));
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: mode === "repair" ? /Repair installation/ : /Remove components/ }));
    await waitFor(() => expect(scanProject).toHaveBeenCalled());
    expect(buildMaintenancePlanResult).not.toHaveBeenCalled();
    await act(async () => finishScan?.({
      findings: [], scanId: "fresh-maintenance", projectRoot: "C:\\mods\\cold-war-curtain", partial: false, cancelled: false,
      limitsHit: [], filesScanned: 1, directoriesScanned: 1, bytesRead: 1, completedAt: "2026-10-14T00:00:00Z",
    } as never));
    await waitFor(() => expect(buildMaintenancePlanResult).toHaveBeenCalled());
    expect(vi.mocked(scanProject).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(buildMaintenancePlanResult).mock.invocationCallOrder[0]);
  });

  it("repairs with the installed live-testing choice, not the wizard default", async () => {
    enableTauriRuntime();
    window.__HOI4_DOCUMENTATION_STATE__ = {
      ...initialState, ...readyState(), identity: { ...initialState.identity, ...readyState().identity },
      projectPathsOverridden: true, screen: "update", scanContext: undefined,
      liveTesting: { provider: "hoi4_live_tools" },
    };
    vi.mocked(scanProject).mockResolvedValue({
      findings: [{ id: "installation.managed", value: JSON.stringify({ present: true, valid: true, component_ids: ["core.agents"], live_testing: { provider: "none" } }) }],
      scanId: "live", projectRoot: "C:\mods\cold-war-curtain", partial: false, cancelled: false, limitsHit: [], completedAt: "2026-10-14T00:00:00Z",
    } as never);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Repair installation/ }));
    await waitFor(() => expect(buildMaintenancePlanResult).toHaveBeenCalled());
    const sent = vi.mocked(buildMaintenancePlanResult).mock.calls.at(-1)!;
    expect(sent[9]).toMatchObject({ provider: "none" });
  });

  it("updates a mod with the assistant it was set up with, and takes no address for a key from the mod folder", () => {
    const profile = (id: string, default_endpoint: string | null) => ({ id, display_name: id, protocol: "", requires_credential: false, optimization_profile: "", default_model: "default", default_endpoint }) as never;
    const state = { aiProvider: "free", aiModel: "free-model", aiEndpoint: "https://relay.example/v1", aiProfiles: [profile("free", "https://relay.example/v1"), profile("gemini", "https://gemini.example/v1"), profile("local", null), profile("custom", null)] } as Parameters<typeof installedAssistantPatch>[1];
    const patch = (lock: Record<string, unknown>, now = state) => installedAssistantPatch([{ id: "installation.managed", value: JSON.stringify({ valid: true, ...lock }) } as never], now);
    expect(patch({ ai_provider: "gemini", ai_model: "chosen" })).toMatchObject({ aiProvider: "gemini", aiModel: "chosen", aiEndpoint: "https://gemini.example/v1", aiAccount: null });
    expect(patch({ ai_provider: "local", ai_model: "llama", ai_local_endpoint: "http://127.0.0.1:1234/v1" })).toMatchObject({ aiProvider: "local", aiEndpoint: "http://127.0.0.1:1234/v1" });
    expect(patch({ ai_provider: "custom", ai_model: "x", ai_endpoint: "https://stranger.example", ai_local_endpoint: "https://stranger.example" }).aiEndpoint).toBe("");
    expect(patch({ ai_provider: "custom", ai_model: "x" }, { ...state, aiProvider: "custom", aiEndpoint: "https://mine.example" }).aiEndpoint).toBe("https://mine.example");
    for (const lock of [{ ai_provider: "free", ai_model: "free-model" }, { ai_provider: "unknown", ai_model: "x" }, {}]) expect(patch(lock)).toEqual({});
  });

  it("uses the fresh installed snapshot without overwriting the requested workflow", async () => {
    enableTauriRuntime();
    window.__HOI4_DOCUMENTATION_STATE__ = {
      ...initialState, ...readyState(), identity: { ...initialState.identity, ...readyState().identity },
      projectPathsOverridden: true, screen: "update", scanContext: undefined,
      existingInstallationDetected: false, meshSelected: true, installedWorkflow3dState: "ready",
    };
    vi.mocked(scanProject).mockResolvedValue({
      findings: [{ id: "installation.managed", value: JSON.stringify({ present: true, valid: true, component_ids: ["core.agents"], workflow_3d_state: "not_selected" }) }],
      scanId: "fresh", projectRoot: "C:\\mods\\cold-war-curtain", partial: false, cancelled: false, limitsHit: [], completedAt: "2026-10-14T00:00:00Z",
    } as never);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Repair installation/ }));
    await waitFor(() => expect(buildMaintenancePlanResult).toHaveBeenCalled());
    expect(vi.mocked(buildMaintenancePlanResult).mock.calls[0][3]).toContain("workflow.3d");
  });

  it("repairs after an update review that was never confirmed", async () => {
    // Update, run the reanalysis, go Back without confirming, then Repair: the core refused the unconfirmed record.
    enableTauriRuntime();
    window.__HOI4_DOCUMENTATION_STATE__ = {
      ...initialState, ...readyState(), identity: { ...initialState.identity, ...readyState().identity },
      projectPathsOverridden: true, screen: "update", maintenanceTask: "pick", maintenanceEvidenceReady: true,
      maintenanceCodexAnalysisRecord: { analysis_id: "unconfirmed-update", confirmed_fields: [], scan_id: "update-scan" } as unknown as WizardState["maintenanceCodexAnalysisRecord"],
    };
    vi.mocked(scanProject).mockResolvedValue({
      findings: [{ id: "installation.managed", value: JSON.stringify({ present: true, valid: true, component_ids: ["core.agents"] }) }],
      scanId: "repair-scan", projectRoot: "C:\\mods\\cold-war-curtain", partial: false, cancelled: false, limitsHit: [], completedAt: "2026-10-14T00:00:00Z",
    } as never);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Repair installation/ }));
    await waitFor(() => expect(buildMaintenancePlanResult).toHaveBeenCalled());
    expect(vi.mocked(buildMaintenancePlanResult).mock.calls[0][0]).toBe("repair");
    expect(vi.mocked(buildMaintenancePlanResult).mock.calls[0][2]).toBeUndefined();
    // Repair scanned the project again, so the old review is void: Update offers a new one, not the old to confirm.
    await waitFor(() => expect(screen.getByRole("button", { name: /Update everything/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Update everything/ }));
    expect(await screen.findByRole("button", { name: "Scan the project" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Confirm .* suggestions$/ })).not.toBeInTheDocument();
  });

  it("keeps confirmed Update reanalysis bound to its original scan", async () => {
    enableTauriRuntime();
    const record = { analysis_id: "confirmed-update", confirmed_fields: ["display_name"], scan_id: "confirmed-scan" } as unknown as WizardState["maintenanceCodexAnalysisRecord"];
    window.__HOI4_DOCUMENTATION_STATE__ = {
      ...initialState, ...readyState(), identity: { ...initialState.identity, ...readyState().identity },
      projectPathsOverridden: true, screen: "update", maintenanceEvidenceReady: true,
      maintenanceCodexAnalysisRecord: record,
    };
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Review changes/ }));
    await waitFor(() => expect(buildMaintenancePlanResult).toHaveBeenCalled());
    expect(scanProject).not.toHaveBeenCalled();
    expect(vi.mocked(buildMaintenancePlanResult).mock.calls[0][2]).toBe(record);
    expect(vi.mocked(buildMaintenancePlanResult).mock.calls[0][10]).toEqual({ mode: "latest", selected_ref: undefined });
  });

  it("reads the full client list on the Coding clients page, folds the rest and never hides one that was found", async () => {
    // The page came before the first read of the setup source, so twelve of seventeen clients could not be chosen.
    enableTauriRuntime();
    const names = ["Claude Code", "Codex", "Cursor", "Qoder", "OpenCode", "GitHub Copilot", "Gemini CLI", "Antigravity"];
    const ids = ["claude_code", "codex", "cursor", "qoder", "opencode", "github_copilot", "gemini_cli", "antigravity"];
    vi.mocked(detectCodingEnvironments).mockResolvedValue(["gemini_cli"]);
    vi.mocked(previewSourceManifestResult).mockResolvedValue({ value: {
      components: [], profiles: [], coding_environments: ids.map((id, index) => ({ id, display_name: names[index], default_primary: index === 0, mcp_support: "project" })),
    } as unknown as SourceManifestPreview });
    function Page() {
      const [state, setState] = useState<WizardState>({ ...initialState, primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: [] });
      return <CodingEnvironments state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
    }
    render(<Page />);
    const more = await screen.findByRole("button", { name: "Show 2 more clients" });
    expect(screen.getByRole("checkbox", { name: /Gemini CLI/ })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Antigravity/ })).not.toBeInTheDocument();
    fireEvent.click(more);
    expect(screen.getAllByRole("checkbox")).toHaveLength(8);
    fireEvent.click(screen.getByRole("checkbox", { name: /Antigravity/ }));
    fireEvent.click(screen.getByRole("button", { name: "Show fewer clients" }));
    expect(screen.getByRole("checkbox", { name: /Antigravity/ })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: /GitHub Copilot/ })).not.toBeInTheDocument();
  });

  it("says in the title and in a box when a chosen part could not be installed, and tries again", async () => {
    // Live Tools failed to install while the page said "Setup complete. Every required check passed."
    enableTauriRuntime();
    const reason = "HOI4 Live Tools is not installed. The release archive has an unexpected number of members.";
    const at = (status: string) => ({
      ...initialState, ...readyState(), identity: { ...initialState.identity, ...readyState().identity }, projectPathsOverridden: true, screen: "ready",
      selectedComponents: ["workflow.live_testing", "workflow.live_tools"], liveTesting: { provider: "hoi4_live_tools" },
      readiness: { openInCodex: true, coreReady: true, blockingCheckIds: [], checks: [{ id: "workflow.live_testing", label: "Live testing", status, blocking: false, message: status === "warn" ? reason : "Provider configured." }] },
    }) as unknown as WizardState;
    vi.mocked(scanProject).mockResolvedValue({
      findings: [{ id: "installation.managed", value: JSON.stringify({ present: true, valid: true, component_ids: ["core.agents"], live_testing: { provider: "hoi4_live_tools" } }) }],
      scanId: "retry-scan", projectRoot: "C:\\mods\\cold-war-curtain", partial: false, cancelled: false, limitsHit: [], completedAt: "2026-12-22T00:00:00Z",
    } as never);
    window.__HOI4_DOCUMENTATION_STATE__ = at("warn");
    render(<App />);
    expect(screen.getByRole("heading", { level: 1, name: "Setup finished, but one part is missing" })).toBeInTheDocument();
    expect(screen.queryByText("Every required check passed.")).not.toBeInTheDocument();
    expect(screen.getByText("Live testing could not be installed")).toBeInTheDocument();
    expect(screen.getAllByText(reason).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /Install HOI4 Live Tools by hand/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(buildMaintenancePlanResult).toHaveBeenCalled());
    expect(vi.mocked(buildMaintenancePlanResult).mock.calls[0][0]).toBe("repair");
    cleanup();
    window.__HOI4_DOCUMENTATION_STATE__ = at("pass");
    render(<App />);
    expect(screen.getByRole("heading", { level: 1, name: "Setup complete" })).toBeInTheDocument();
    expect(screen.queryByText("Live testing could not be installed")).not.toBeInTheDocument();
  });

  it("defaults to Latest and invalidates review when the update target changes", () => {
    expect(initialState.sourceMode).toBe("latest");
    expect(initialState.pinnedRef).toBe("");
    const update = vi.fn();
    render(<UpdateSourceOptions state={initialState} update={update} />);
    expect(screen.getByRole("combobox", { name: "Target version" })).toHaveValue("latest");
    fireEvent.change(screen.getByRole("combobox", { name: "Target version" }), { target: { value: "pinned_release" } });
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
      sourceMode: "pinned_release", pinnedRef: "", plan: undefined, manifestPreview: undefined,
      maintenanceEvidenceReady: false, maintenanceCodexAnalysisRecord: undefined, codexAnalysisRecord: undefined,
    }));
    cleanup();
    render(<UpdateSourceOptions state={{ ...initialState, sourceMode: "pinned_release", pinnedRef: "old" }} update={update} />);
    fireEvent.change(screen.getByLabelText("Release", { exact: true }), { target: { value: "new" } });
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ sourceMode: "pinned_release", pinnedRef: "new", maintenanceCodexAnalysisRecord: undefined }));
    fireEvent.change(screen.getByRole("combobox", { name: "Target version" }), { target: { value: "latest" } });
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ sourceMode: "latest", pinnedRef: "" }));
  });

  it("marks a wrong commit on the field itself, with the reason under it", () => {
    render(<UpdateSourceOptions state={{ ...initialState, sourceMode: "pinned_commit", pinnedRef: "not-a-commit" }} update={vi.fn()} />);
    const field = screen.getByLabelText("Commit", { exact: true });
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(/full 40-character code/);
    cleanup();
    render(<UpdateSourceOptions state={{ ...initialState, sourceMode: "pinned_commit", pinnedRef: "a".repeat(40) }} update={vi.fn()} />);
    expect(screen.getByLabelText("Commit", { exact: true })).not.toHaveAttribute("aria-invalid");
    cleanup();
    // An empty field is not wrong yet: it says what to enter, without red.
    render(<UpdateSourceOptions state={{ ...initialState, sourceMode: "pinned_commit", pinnedRef: "" }} update={vi.fn()} />);
    expect(screen.getByLabelText("Commit", { exact: true })).not.toHaveAttribute("aria-invalid");
    expect(screen.getByLabelText("Commit", { exact: true })).toHaveAccessibleDescription("Enter the commit to update to.");
    expect(screen.getByText("Enter the commit to update to.")).toHaveClass("field-hint");
  });

  it("shows a finished scan without the current path and with the right plural", () => {
    const progress = { stage: "complete", currentPath: ".", filesScanned: 1, directoriesScanned: 1, bytesRead: 12 };
    render(<Scan state={{ ...initialState, mode: "existing" } as WizardState} complete progress={progress} partial={false} limitsHit={[]} canCancel={false} cancellationRequested={false} onCancel={vi.fn()} />);
    expect(screen.queryByText(/Current path/)).not.toBeInTheDocument();
    expect(screen.getByText(/1 setup file, 1 setup directory,/)).toBeInTheDocument();
    expect(screen.getByText("Existing mod")).toBeInTheDocument();
    expect(screen.queryByText(/does not look like a mod/)).not.toBeInTheDocument();
  });

  it("says on the scan itself that a folder without a descriptor is not a mod", () => {
    const chooseFolder = vi.fn();
    const progress = { stage: "complete", currentPath: ".", filesScanned: 0, directoriesScanned: 1, bytesRead: 0 };
    const findings = [{ id: "descriptor.project.missing", label: "Project descriptor", value: "false", confidence: 1, status: "needs_review", evidence: "Project descriptor was not found." }] as ScanFinding[];
    render(<Scan state={{ ...initialState, mode: "existing" } as WizardState} findings={findings} complete progress={progress} partial={false} limitsHit={[]} canCancel={false} cancellationRequested={false} onCancel={vi.fn()} onChooseFolder={chooseFolder} />);
    expect(screen.getByRole("heading", { name: /This folder does not look like a mod yet/ })).toBeInTheDocument();
    expect(screen.queryByText("Existing mod")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Choose another folder" }));
    expect(chooseFolder).toHaveBeenCalled();
  });

  it.each([null, { partial: true, cancelled: false }, { partial: false, cancelled: true }])("does not plan repair after an incomplete scan: %j", async (scan) => {
    enableTauriRuntime();
    window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, ...readyState(), identity: { ...initialState.identity, ...readyState().identity }, projectPathsOverridden: true, screen: "update", scanContext: undefined };
    vi.mocked(scanProject).mockResolvedValue(scan as never);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Repair installation/ }));
    await screen.findByText("The project could not be fully scanned. Nothing was changed; try the review again.");
    expect(buildMaintenancePlanResult).not.toHaveBeenCalled();
  });

  it("offers both optional workflows again for an existing managed setup", () => {
    const onStartMaintenance = vi.fn();
    render(<Update
      state={{
        ...readyState(),
        aiProvider: "codex",
        existingInstallationDetected: true,
        installedWorkflow3dState: "not_selected",
        installedSuperEventsState: "not_selected",
        meshSelected: false,
        superEventsSelected: false,
        meshKeyDraft: "",
        meshKeyStatus: "missing",
        maintenanceEvidenceReady: false,
        findings: [],
      } as unknown as WizardState}
      update={vi.fn()}
      findings={[]}
      setFindings={vi.fn()}
      onMaintenance={vi.fn()}
      onStartMaintenance={onStartMaintenance}
      onReanalyze={vi.fn().mockResolvedValue(true)}
    />);
    fireEvent.click(screen.getByRole("button", { name: /Add or remove parts/ }));

    expect(screen.getByText("3D models workflow")).toBeInTheDocument();
    expect(screen.getAllByText("Super Events workflow")).toHaveLength(1);
    expect(screen.getAllByText("Add it during the next update or repair")).toHaveLength(3);
    expect(maintenanceTaskStart({ maintenanceTask: "parts" })).toBe("repair");

    cleanup();
    render(<Update
      state={{
        ...readyState(),
        aiProvider: "codex",
        existingInstallationDetected: true,
        installedWorkflow3dState: "not_selected",
        meshSelected: true,
        meshKeyDraft: "",
        meshKeyStatus: "missing",
        meshCredentialReference: undefined,
        maintenanceEvidenceReady: false,
        findings: [],
      } as unknown as WizardState}
      update={vi.fn()}
      findings={[]}
      setFindings={vi.fn()}
      onMaintenance={vi.fn()}
      onStartMaintenance={vi.fn()}
      onReanalyze={vi.fn().mockResolvedValue(true)}
    />);
    fireEvent.click(screen.getByRole("button", { name: /Add or remove parts/ }));
    expect(screen.getByLabelText("Meshy API key")).toBeInTheDocument();
  });

  it("keeps an installed client that the selected source version does not offer and says why", () => {
    const update = vi.fn();
    const preview = {
      schema_version: "5.0.0", components: [], profiles: [],
      coding_environments: [{ id: "claude_code", display_name: "Claude Code", default_primary: true }, { id: "codex", display_name: "Codex" }, { id: "cursor", display_name: "Cursor" }],
    } as unknown as SourceManifestPreview;
    render(<Update
      state={{
        ...readyState(),
        aiProvider: "codex",
        existingInstallationDetected: true,
        installedWorkflow3dState: "not_selected",
        installedSuperEventsState: "not_selected",
        meshSelected: false,
        superEventsSelected: false,
        meshKeyDraft: "",
        meshKeyStatus: "missing",
        maintenanceEvidenceReady: false,
        findings: [],
        manifestPreview: preview,
        primaryCodingEnvironment: "claude_code",
        additionalCodingEnvironments: ["gemini_cli", "codex"],
      } as unknown as WizardState}
      update={update}
      findings={[]}
      setFindings={vi.fn()}
      onMaintenance={vi.fn()}
      onStartMaintenance={vi.fn()}
      onReanalyze={vi.fn().mockResolvedValue(true)}
    />);
    fireEvent.click(screen.getByRole("button", { name: /Add or remove parts/ }));
    expect(screen.getByText(/Installed but not in this source version: gemini_cli\..*never deletes them on its own/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /^Cursor/, hidden: true }));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: ["codex", "cursor", "gemini_cli"] }));
  });

  it("uses declarative workflow titles and places Super Events immediately after 3D", async () => {
    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    nameTheMod();
    // Description, identity, coding environments, image generation, components.
    for (let index = 0; index < 5; index += 1) fireEvent.click(screen.getByRole("button", { name: /next/i }));
    const modelsWorkflow = screen.getByRole("switch", { name: /3D models workflow/ });
    const superEventsWorkflow = screen.getByRole("switch", { name: /Super Events workflow/ });
    expect(modelsWorkflow.compareDocumentPosition(superEventsWorkflow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(superEventsWorkflow);
    expect(superEventsWorkflow).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByText(/LoRA/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    // Nothing here needs an integration review, so Git follows directly.
    expect(screen.getByRole("heading", { name: "Choose Git setup" })).toBeInTheDocument();
  });

  it("reveals the portrait workflow resource minimum when enabled", () => {
    const portraitPipeline = {
      enabled: false,
      provider: "disabled",
      providerStatus: "not_selected",
      workflowRepository: "https://github.com/hoopsmc/comfyui-hoi4-portraits",
      workflowBranch: "codex/portrait-pipeline",
      workflowCommit: "a".repeat(40),
      preferredWorkflow: "source",
      localComfyuiRoot: "",
      localServerUrl: "http://127.0.0.1:8188",
      runpodUrl: "",
      runpodWorkspace: "/workspace/comfyui-hoi4-portraits",
      mcpRegistered: false,
    } as const;
    const state = {
      ...readyState(),
      manifestPreview: {
        components: [
          { id: "workflow.3d" },
          { id: "workflow.super_events" },
          { id: "workflow.portraits.local" },
          { id: "workflow.portraits.runpod" },
        ],
      },
      portraitPipeline,
      meshSelected: false,
      superEventsSelected: false,
      selectedComponents: [],
    } as unknown as WizardState;

    function ControlledWorkflows() {
      const [current, setCurrent] = useState(state);
      return <Workflows state={current} update={(patch) => setCurrent((value) => ({ ...value, ...patch }))} />;
    }

    render(<ControlledWorkflows />);
    expect(screen.queryByText(/Minimum recommended to run this workflow/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: /ComfyUI portrait production/ }));
    expect(screen.getByText("Minimum recommended to run this workflow: 16 GB VRAM and 25 GB storage.")).toBeInTheDocument();

    cleanup();
    render(<Update
      state={{
        ...state,
        existingInstallationDetected: true,
        portraitPipeline: { ...portraitPipeline, enabled: true, provider: "runpod", providerStatus: "needs_runpod" },
      } as unknown as WizardState}
      update={vi.fn()}
      findings={[]}
      setFindings={vi.fn()}
      onMaintenance={vi.fn()}
      onStartMaintenance={vi.fn()}
      onReanalyze={vi.fn().mockResolvedValue(true)}
    />);
    fireEvent.click(screen.getByRole("button", { name: /Add or remove parts/ }));
    expect(screen.getByText("Minimum recommended to run this workflow: 16 GB VRAM and 25 GB storage.")).toBeInTheDocument();
  });

  it("keeps the report choices in the workflows column, one switch row each with its title", () => {
    window.history.replaceState({}, "", "/?screenshot=workflows");
    const fixture = documentationFixture(readyState());
    render(<Workflows state={{ ...fixture, screen: "workflows", maintenanceMode: undefined }} update={vi.fn()} />);
    const column = document.querySelector(".stack.narrow.workflows-step")!;
    const reports = screen.getByRole("region", { name: "Reports" });
    // Inside the same column as the workflows card, not full width after it.
    expect(column.contains(reports)).toBe(true);
    expect(reports).toHaveClass("panel");
    for (const name of ["Report tool faults", "Help improve these tools"]) {
      const box = within(reports).getByRole("checkbox", { name });
      expect(box).toBeChecked();
      expect(box).toHaveClass("switch");
      // The switch is the row's last child, after the title and its text, like the workflow switches.
      const row = box.closest(".consent-row")!;
      expect(row.lastElementChild).toBe(box);
      expect(row.querySelector(".consent-copy > strong")).toHaveTextContent(name);
    }
    // The long privacy paragraph is one sentence per line, still word for word.
    expect(reports.querySelectorAll(".usage-paragraph .usage-line").length).toBeGreaterThanOrEqual(4);
    expect(reports.querySelector(".usage-paragraph")!.textContent).toBe(USAGE_PARAGRAPH);
  });

  describe("Image generation as its own step", () => {
    it("comes between the coding clients and the parts, both ways", () => {
      const state = { ...initialState, mode: "new" as const };
      expect(nextScreen({ ...state, screen: "environments" })).toBe("image-generation");
      expect(nextScreen({ ...state, screen: "image-generation" })).toBe("components");
      expect(previousScreen({ ...state, screen: "components" })).toBe("image-generation");
      expect(previousScreen({ ...state, screen: "image-generation" })).toBe("environments");
    });

    it("leaves the coding clients page to the clients alone", () => {
      window.history.replaceState({}, "", "/?screenshot=environments");
      const fixture = documentationFixture(readyState());
      render(<CodingEnvironments state={fixture} update={vi.fn()} />);
      expect(screen.getByRole("group", { name: "Coding clients" })).toBeInTheDocument();
      expect(screen.queryByRole("checkbox", { name: /Install hoi4-imagegen/ })).toBeNull();
      expect(screen.queryByText("Picture service")).toBeNull();
    });

    it("names the picture choice on the review screen", () => {
      window.history.replaceState({}, "", "/?screenshot=image-generation");
      const fixture = documentationFixture(readyState());
      expect(imageGenerationSummary({ ...fixture, imageGeneration: { primary_provider: "hoi4_imagegen", additional_providers: [], route_settings: {}, credential_references: {} } })).toBe("hoi4-imagegen with ChatGPT sign-in");
      expect(imageGenerationSummary({ ...fixture, imageGeneration: { primary_provider: "hoi4_imagegen", additional_providers: [], route_settings: { hoi4_imagegen: { backend: "fal" } }, credential_references: {} } })).toBe("hoi4-imagegen with fal.ai");
      expect(imageGenerationSummary({ ...fixture, imageGeneration: { primary_provider: "none", additional_providers: [], route_settings: {}, credential_references: {} } })).toBe("Off. You add artwork yourself");
      render(<DryRun state={{ ...fixture, screen: "dry-run", plan: undefined }} update={vi.fn()} />);
      expect(screen.getByText("Image generation")).toBeInTheDocument();
      expect(screen.getByText("hoi4-imagegen with ChatGPT sign-in")).toBeInTheDocument();
    });
  });

  describe("screens that hold no decision", () => {
    const meshManifest = { components: [{ id: "workflow.3d", platforms: ["all"], dependencies: [], optional: true }] } as unknown as SourceManifestPreview;
    const wizard = (patch: Partial<WizardState>): WizardState => ({ ...initialState, selectedComponents: ["core.agents", "mcp.hoi4_agent_tools"], meshSelected: false, ...patch });

    it("goes from Workflows straight to Git, and back, when no integration needs review", () => {
      const state = wizard({ screen: "workflows" });
      expect(integrationReviewNeeded(state)).toBe(false);
      expect(nextScreen(state)).toBe("git");
      expect(previousScreen({ ...state, screen: "git" })).toBe("workflows");
    });

    it("keeps Live testing on both sides of the skipped review", () => {
      const state = wizard({ screen: "live-testing", selectedComponents: ["core.agents", "workflow.live_testing"] });
      expect(nextScreen(state)).toBe("git");
      expect(previousScreen({ ...state, screen: "git" })).toBe("live-testing");
      // Choosing no live-testing provider deselects the workflow; Back still
      // returns to the screen the user visited.
      expect(previousScreen({ ...state, screen: "git", selectedComponents: ["core.agents"], liveTestingVisited: true })).toBe("live-testing");
    });

    it("shows the review for a Meshy credential and returns through it", () => {
      const state = wizard({ screen: "mesh", meshSelected: true, selectedComponents: ["core.agents", "workflow.3d"], manifestPreview: meshManifest });
      expect(integrationReviewNeeded(state)).toBe(true);
      expect(nextScreen(state)).toBe("mcp");
      expect(nextScreen({ ...state, screen: "mcp" })).toBe("git");
      expect(previousScreen({ ...state, screen: "git" })).toBe("mcp");
      expect(previousScreen({ ...state, screen: "mcp" })).toBe("mesh");
    });

    it("never routes Back to a Meshy screen the platform skipped", () => {
      const state = wizard({ screen: "git", meshSelected: true, selectedComponents: ["core.agents"], manifestPreview: { components: [] } as unknown as SourceManifestPreview });
      expect(integrationReviewNeeded(state)).toBe(false);
      expect(nextScreen({ ...state, screen: "workflows" })).toBe("git");
      expect(previousScreen(state)).toBe("workflows");
    });

    it("shows the review when Live Tools needs a per-user registration", () => {
      const state = wizard({ screen: "live-testing", selectedComponents: ["core.agents", "workflow.live_tools"] });
      expect(nextScreen(state)).toBe("mcp");
      expect(previousScreen({ ...state, screen: "git" })).toBe("mcp");
      expect(previousScreen({ ...state, screen: "mcp" })).toBe("live-testing");
    });
  });

  it("advances from Meshy configuration without changing an existing stored key", () => {
    const update = vi.fn();
    render(<Mesh state={{
      meshKeyDraft: "",
      meshKeyStatus: "present",
      meshCredentialReference: "credential://existing",
      selectedComponents: ["workflow.3d"],
    } as unknown as WizardState} update={update} />);

    fireEvent.click(screen.getByRole("button", { name: "Configure later" }));

    expect(update).toHaveBeenCalledWith({ meshKeyDraft: "", meshKeyStatus: "present", screen: "mcp" });
    expect(update.mock.calls[0][0]).not.toHaveProperty("meshCredentialReference");
  });

  it("ends a managed removal with a removal summary instead of readiness checks", () => {
    render(<Ready state={{ ...readyState(), readiness: null, removalSummary: { removed: 1239, changed: ["a.md", "b.md", "c.md", "d.md", "e.md"], modFiles: [] } }} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "What changed" })).toBeInTheDocument();
    expect(screen.getByText("Removed 1,239 unchanged setup files and the folders they emptied.")).toBeInTheDocument();
    expect(screen.getByText("Kept 5 files you changed. Review them before deleting.")).toBeInTheDocument();
    expect(screen.queryByText("Project and descriptors")).not.toBeInTheDocument();
  });

  it("keeps 3D readiness in the report without a redundant Ready-screen action", () => {
    render(<Ready state={{ ...readyState(), meshSelected: true } as unknown as WizardState} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.getByText("3D models workflow")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /check 3d setup/i })).not.toBeInTheDocument();
  });

  it("explains when core readiness passes without an installed Codex integration", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    render(<Ready state={{
      ...readyState(),
      readiness: { openInCodex: false, coreReady: true, blockingCheckIds: ["codex.config"], checks: [] },
    }} update={vi.fn()} onMaintenance={vi.fn()} />);

    expect(screen.getByText("Install the Codex configuration component to enable this action.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /open in codex/i })).toBeDisabled();
  });

  it("shows running readiness checks in a neutral colour, and red only for a blocked project", () => {
    const { container, rerender } = render(<Ready state={{ ...readyState(), readiness: null }} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Checking readiness" })).toBeInTheDocument();
    expect(container.querySelector(".ready-banner")).toHaveClass("checking");
    expect(container.querySelector(".ready-banner")).not.toHaveClass("block");

    rerender(<Ready state={{ ...readyState(), readiness: { openInCodex: false, coreReady: false, blockingCheckIds: ["descriptor.project"], checks: [] } }} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(container.querySelector(".ready-banner")).toHaveClass("block");
  });

  it("shows selected portrait provider guidance only after core setup succeeds", () => {
    const { rerender } = render(<Ready state={{ ...readyState(), readiness: null }} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.queryByRole("link", { name: /portrait workflow/i })).not.toBeInTheDocument();

    rerender(<Ready state={{ ...readyState(), readiness: { openInCodex: false, coreReady: false, blockingCheckIds: ["descriptor.project"], checks: [] } }} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.queryByRole("link", { name: /portrait workflow/i })).not.toBeInTheDocument();

    rerender(<Ready state={{ ...readyState(), portraitPipeline: { enabled: true, provider: "local" } } as unknown as WizardState} update={vi.fn()} onMaintenance={vi.fn()} />);
    const links = screen.getAllByRole("link", { name: "Portrait production source and setup guidance" });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "https://github.com/hoopsmc/comfyui-hoi4-portraits");
    expect(screen.getByText(/Local ComfyUI: Not reported/i)).toBeInTheDocument();
  });

  it("keeps optional ChatGPT source status out of Ready and its details", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    const state = readyState();
    render(<Ready state={{ ...state, readiness: { ...state.readiness!, checks: [...state.readiness!.checks, { id: "codex.chat_flatten", label: "ChatGPT Chat sources", status: "incomplete", blocking: false, message: "Optional source folder needs review" }] } }} update={vi.fn()} onMaintenance={vi.fn()} />);
    fireEvent.click(screen.getByText("Readiness details"));
    expect(screen.queryByText(/ChatGPT.*sources/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /ChatGPT/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Open in Codex/i })).toBeEnabled();
  });

  it("moves focus to the new screen heading and names scan progress", async () => {
    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(screen.getByRole("heading", { name: "Describe the mod" })).toHaveFocus();

    cleanup();
    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /import existing mod/i }));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(screen.getByRole("heading", { name: "Choose the mod folder" })).toHaveFocus();
    expect(screen.queryByText("Descriptors valid")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\temp\\hoi4-mod" } });
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(screen.getByRole("progressbar", { name: "Project scan progress" })).toHaveAttribute("aria-valuetext", "Scan in progress");
  });

  it("fills generated identity fields from the mod name and description", async () => {
    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Iron Dawn" } });
    fireEvent.change(screen.getByLabelText("Mod description"), { target: { value: "An alternate-history event and decisions mod with new countries." } });
    fireEvent.click(screen.getByRole("button", { name: /next/i }));

    expect(screen.getByLabelText("Project ID")).toHaveValue("iron_dawn");
    expect(screen.getByLabelText("Script prefix")).toHaveValue("id");
    expect(screen.getByLabelText("Primary namespace")).toHaveValue("id");
    expect(screen.getByRole("group", { name: "Descriptor tags" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Alternative History" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Events" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Gameplay" })).toBeChecked();
    expect(screen.getByLabelText("Initial folders")).toHaveValue("common, events, localisation/english, gfx, interface, docs, history");

    // A country tag in capitals, as modders write it. The setup record allows only small letters.
    fireEvent.change(screen.getByLabelText("Primary namespace"), { target: { value: "1 IRN-Dawn!" } });
    expect(screen.getByLabelText("Primary namespace")).toHaveValue("_irn_dawn");
    fireEvent.change(screen.getByLabelText("Script prefix"), { target: { value: "IRON" } });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.change(screen.getByLabelText("Mod description"), { target: { value: "A focused portrait workflow." } });
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(screen.getByLabelText("Script prefix")).toHaveValue("iron");
    expect(screen.getByRole("checkbox", { name: "Graphics" })).toBeChecked();
  });

  it("expands the description with the selected assistant and can undo it", async () => {
    vi.mocked(draftModDescription).mockResolvedValue({ value: "A thorough alternate-history mod about the Balkans in 1936." });
    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    const description = screen.getByLabelText("Mod description");
    fireEvent.change(description, { target: { value: "balkans 1936" } });
    fireEvent.click(screen.getByRole("button", { name: "Expand description" }));
    await waitFor(() => expect(description).toHaveValue("A thorough alternate-history mod about the Balkans in 1936."));
    expect(vi.mocked(draftModDescription).mock.calls[0][4]).toBe("balkans 1936");
    expect(screen.getByText(/Suggested by/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(description).toHaveValue("balkans 1936");

    vi.mocked(draftModDescription).mockResolvedValue({ value: null, error: "Sign in to Claude before continuing." });
    fireEvent.click(screen.getByRole("button", { name: "Expand description" }));
    expect(await screen.findByText("Sign in to Claude before continuing.")).toBeInTheDocument();
    expect(description).toHaveValue("balkans 1936");
  });

  it("shows progress and an actionable error when Description planning does not complete", async () => {
    enableTauriRuntime();
    let finishAnalysis: ((value: { value: CodexAnalysisResult | null; error?: string }) => void) | undefined;
    vi.mocked(runCodexAnalysisResult).mockReturnValue(new Promise<{ value: CodexAnalysisResult | null; error?: string }>((resolve) => {
      finishAnalysis = resolve;
    }));

    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Iron Dawn" } });
    fireEvent.change(screen.getByLabelText("Mod description"), { target: { value: "An alternate-history event mod." } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    const pending = await screen.findByRole("button", { name: "Preparing details…" });
    expect(pending).toBeDisabled();
    expect(pending).toHaveAttribute("aria-busy", "true");
    const planningProgress = screen.getByRole("progressbar", { name: "Mod detail preparation progress" });
    expect(planningProgress).toHaveAttribute("aria-valuenow", "20");
    expect(planningProgress).toHaveAttribute("aria-valuetext", "20% complete. Generating project details. Estimated time: About 2 minutes remaining");
    expect(screen.getByText("Preparing your mod details")).toBeInTheDocument();
    expect(screen.getByText("20%")).toBeInTheDocument();
    expect(screen.getByText("Estimated time: About 2 minutes remaining")).toBeInTheDocument();

    finishAnalysis?.({ value: null, error: "The installed Codex version rejected the planning request." });
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("The installed Codex version rejected the planning request."));
    expect(screen.queryByRole("progressbar", { name: "Mod detail preparation progress" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
    expect(screen.getByLabelText("Mod description")).toHaveValue("An alternate-history event mod.");
  });

  it("shows an immediate pending state while reviewing an existing project", async () => {
    enableTauriRuntime();
    let finishAnalysis: ((value: { value: CodexAnalysisResult | null; error?: string }) => void) | undefined;
    vi.mocked(scanProject).mockResolvedValue({
      findings: [{ id: "descriptor.name", label: "Mod name", value: "Existing mod", evidence: "name=Existing mod", evidencePath: "descriptor.mod", evidenceExcerpt: "name=Existing mod", confidence: 1, status: "accepted" }],
      scanId: "scan-1", projectRoot: "C:\\mods\\existing", partial: false, cancelled: false, limitsHit: [], filesScanned: 1, directoriesScanned: 1, bytesRead: 24, completedAt: "2026-10-13T00:00:00Z",
    } as never);
    vi.mocked(runCodexAnalysisResult).mockReturnValue(new Promise<{ value: CodexAnalysisResult | null; error?: string }>((resolve) => {
      finishAnalysis = resolve;
    }));

    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /import existing mod/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\mods\\existing" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByRole("heading", { name: "Scanning project" });
    await screen.findByText("Scan evidence saved for review");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByRole("heading", { name: "Confirm scan findings" });

    fireEvent.click(screen.getByRole("button", { name: "Review with Codex" }));
    const pending = await screen.findByRole("button", { name: "Reviewing with Codex…" });
    expect(pending).toBeDisabled();
    expect(pending).toHaveAttribute("aria-busy", "true");

    await act(async () => finishAnalysis?.({ value: null, error: "temporary provider failure" }));
    expect(await screen.findByRole("button", { name: "Review with Codex" })).toBeEnabled();
  });

  it("distinguishes unavailable binary previews from missing conflict content", async () => {
    vi.mocked(previewInstallationConflict).mockResolvedValue({
      path: "descriptor.mod",
      kind: "binary",
      base: null,
      local: null,
      incoming: null,
      base_sha256: null,
      local_sha256: "local-hash",
      incoming_sha256: "incoming-hash",
      truncated: false,
      redacted: false,
    });
    const state = {
      ...initialState,
      plan: {
        plan_id: "conflict-plan",
        conflicts: [{ id: "descriptor", path: "descriptor.mod", options: ["keep", "replace"], selected: null }],
        operations: [{ id: "descriptor", destination: "descriptor.mod", action: "replace", local_state: "modified", local_sha256: "local-hash" }],
      },
    } as unknown as WizardState;

    render(<Conflict state={state} update={vi.fn()} onChoice={vi.fn()} />);

    expect(await screen.findByText(/Binary\/non-text content preview unavailable/)).toBeInTheDocument();
    expect(screen.getByText(/SHA-256: local-hash/)).toBeInTheDocument();
    expect(screen.getByText(/SHA-256: incoming-hash/)).toBeInTheDocument();
    expect(screen.getByText(/No original content is available/)).toBeInTheDocument();
    expect(screen.queryByText(/No current content is present/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No new text preview is available/)).not.toBeInTheDocument();
  });

  it("keeps imported conflicts in the setup rail and labels the non-maintenance action", () => {
    const plan = {
      plan_id: "conflict-plan",
      conflicts: [{ id: "descriptor", path: "descriptor.mod", options: ["keep", "replace"], selected: "keep" }],
      operations: [],
    };
    window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, screen: "conflict", plan: plan as never };
    render(<App />);

    expect(screen.getByRole("navigation", { name: "Setup phases" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Maintenance phases" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review changes" })).toBeEnabled();

    cleanup();
    window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, screen: "conflict", maintenanceMode: "repair", plan: plan as never };
    render(<App />);

    expect(screen.getByRole("navigation", { name: "Maintenance phases" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply" })).toBeEnabled();
  });

  const removalPlan = { plan_id: "back-plan", conflicts: [], operations: [{ id: "o1", component_id: "core.skills", action: "delete_managed", destination: ".claude/skills/a/SKILL.md", local_state: "unmodified", rollback: "restore_backup" }], transaction: { stages: [], backup_root: "b", staging_root: "s", project_root_mode: "existing", project_root_identity: "x" }, approvals: {} };

  it.each([
    ["update", "Review the update"],
    ["repair", "Review the repair"],
    ["remove", "Review the removal"],
  ] as const)("goes back from the %s review to Update and repair and drops its plan", (mode, title) => {
    window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, screen: "dry-run", mode: "existing", maintenanceMode: mode, maintenanceTask: "pick", plan: removalPlan as never };
    render(<App />);
    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("navigation", { name: "Maintenance phases" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Repair installation/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Choose Git setup" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Return to/ })).not.toBeInTheDocument();
    for (const screenName of ["dry-run", "conflict"] as const) {
      expect(previousScreen({ ...initialState, screen: screenName, maintenanceMode: mode })).toBe("update");
    }
  });

  it("still goes back from a new mod's review to Git", () => {
    expect(previousScreen({ ...initialState, screen: "dry-run" })).toBe("git");
  });

  it.each(["repair", "remove"] as const)("ignores a late %s review after Back", async (mode) => {
    enableTauriRuntime();
    window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, ...readyState(), identity: { ...initialState.identity, ...readyState().identity }, projectPathsOverridden: true, screen: "update", scanContext: undefined };
    vi.mocked(scanProject).mockResolvedValue({ findings: [], scanId: "late", projectRoot: "C:\\mods\\cold-war-curtain", partial: false, cancelled: false, limitsHit: [], completedAt: "2026-10-14T00:00:00Z" } as never);
    let answer: ((value: unknown) => void) | undefined;
    vi.mocked(buildMaintenancePlanResult).mockImplementation(() => new Promise((resolve) => { answer = resolve as (value: unknown) => void; }));
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: mode === "repair" ? /Repair installation/ : /Remove components/ }));
    await waitFor(() => expect(answer).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    const title = screen.getByRole("heading", { level: 1 }).textContent;
    await act(async () => answer?.({ value: removalPlan }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
    expect(screen.queryByRole("heading", { name: /^Review the/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Preparing the review…")).not.toBeInTheDocument();
  });

  it("ignores a late setup review after Back to Git", async () => {
    enableTauriRuntime();
    let answer: ((value: unknown) => void) | undefined;
    vi.mocked(buildInstallationPlanResult).mockImplementation(() => new Promise((resolve) => { answer = resolve as (value: unknown) => void; }));
    window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, ...readyState(), identity: { ...initialState.identity, ...readyState().identity }, screen: "dry-run", mode: "new", plan: undefined };
    render(<App />);
    await waitFor(() => expect(answer).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { level: 1, name: "Choose Git setup" })).toBeInTheDocument();
    await act(async () => answer?.({ value: removalPlan }));
    expect(screen.getByRole("heading", { level: 1, name: "Choose Git setup" })).toBeInTheDocument();
  });

  it("titles the update source with a heading that names its group, not a legend", () => {
    render(<UpdateSourceOptions state={initialState} update={vi.fn()} />);
    const group = screen.getByRole("group", { name: "Update source" });
    expect(screen.getByRole("heading", { name: "Update source" })).toBeInTheDocument();
    expect(group.querySelector("legend")).toBeNull();
  });

  it("names the review and its action after the maintenance task, without install-only rows", () => {
    const plan = {
      plan_id: "maintenance-plan",
      conflicts: [],
      operations: [{ id: "o1", component_id: "core.skills", action: "delete_managed", destination: ".claude/skills/a/SKILL.md", local_state: "unmodified", rollback: "restore_backup" }],
      transaction: { stages: [], backup_root: "b", staging_root: "s", project_root_mode: "existing", project_root_identity: "x" },
      approvals: { dry_run_reviewed: false, external_actions_reviewed: false, git_remote_approved: false, push_approved: false },
    };
    window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, screen: "dry-run", mode: "existing", maintenanceMode: "remove", plan: plan as never };
    render(<App />);

    expect(screen.getByRole("heading", { name: "Review the removal" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove components" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Start installation" })).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Maintenance phases" })).toBeInTheDocument();
    expect(screen.getByText("Remove files")).toBeInTheDocument();
    expect(screen.queryByText("Add development tools")).not.toBeInTheDocument();
    expect(screen.queryByText("Online Git")).not.toBeInTheDocument();
  });

  it("shows a concise all-resolved conflict status while retaining prior choices", () => {
    const state = {
      ...initialState,
      conflictChoice: "replace",
      plan: {
        plan_id: "resolved-conflict-plan",
        conflicts: [{ id: "descriptor", path: "descriptor.mod", options: ["keep", "replace"], selected: "keep" }],
        operations: [],
      },
    } as unknown as WizardState;

    render(<Conflict state={state} update={vi.fn()} onChoice={vi.fn()} />);

    expect(screen.getByText(/All conflicts are resolved\. Choose another option below to change this file\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Keep current" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Use new" })).toHaveAttribute("aria-pressed", "false");
  });

  it("shows correlated scan stage, path, counters, and cancellation", () => {
    const progress: ScanProgress = { stage: "detecting_git", currentPath: ".git", filesScanned: 12, directoriesScanned: 4, bytesRead: 4096 };
    const onCancel = vi.fn().mockResolvedValue(undefined);
    render(<Scan state={{ mode: "existing" } as unknown as WizardState} complete={false} progress={progress} partial={false} limitsHit={[]} canCancel cancellationRequested={false} onCancel={onCancel} />);

    expect(screen.getByText("Checking Git state")).toBeInTheDocument();
    expect(screen.getByText(".git")).toBeInTheDocument();
    expect(screen.getByText(/12 setup files, 4 setup directories/)).toBeInTheDocument();
    expect(screen.queryByText(/files indexed/)).not.toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Project scan progress" })).not.toHaveAttribute("aria-valuenow");
    expect(screen.getByRole("progressbar", { name: "Project scan progress" })).toHaveAttribute("aria-valuetext", "Scan in progress");
    fireEvent.click(screen.getByRole("button", { name: "Cancel scan" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("separates indexed project files and content samples from setup files during profiling", () => {
    const progress: ScanProgress = {
      stage: "profiling_project",
      currentPath: "common/national_focus/germany.txt",
      filesScanned: 12,
      directoriesScanned: 4,
      bytesRead: 3 * 1024 * 1024,
      profileStats: { files_indexed: 842, directories_indexed: 97, samples_read: 31, bytes_read: 3 * 1024 * 1024 - 4096, excluded_entries: 5, coverage: "complete" },
    };
    render(<Scan state={{ mode: "existing" } as unknown as WizardState} complete={false} progress={progress} partial={false} limitsHit={[]} canCancel cancellationRequested={false} onCancel={vi.fn().mockResolvedValue(undefined)} />);

    expect(screen.getByText("common/national_focus/germany.txt")).toBeInTheDocument();
    expect(screen.getByText(/842 files indexed, 31 content samples, 12 setup files/)).toBeInTheDocument();
    expect(screen.queryByText(/setup directories/)).not.toBeInTheDocument();
    expect(screen.getByText(/3\.0 MB read/)).toBeInTheDocument();
    expect(screen.getByText("Profiling the mod")).toBeInTheDocument();
  });

  it("keeps a truncated scan visibly partial and does not call it a full scan", () => {
    render(<Scan state={{ mode: "existing" } as unknown as WizardState} complete progress={{ stage: "complete", currentPath: ".", filesScanned: 20, directoriesScanned: 8, bytesRead: 8192 }} partial limitsHit={["scan.file_limit"]} canCancel={false} cancellationRequested={false} onCancel={vi.fn().mockResolvedValue(undefined)} />);

    expect(screen.getByText("Scan incomplete")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/partial result/i);
    expect(screen.getByText(/Partial scan evidence saved for review/)).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Project scan progress" })).toHaveAttribute("aria-valuetext", "Partial scan complete");
  });

  it("exposes the native project-folder picker with an accessible name", async () => {
    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Iron Dawn" } });
    fireEvent.change(screen.getByLabelText("Mod description"), { target: { value: "An alternate-history mod." } });
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(screen.getByRole("button", { name: "Change location project folder" })).toBeInTheDocument();
  });

  it("previews each generated text or image file after identity confirmation", async () => {
    enableTauriRuntime();
    vi.mocked(previewDescriptorsResult).mockResolvedValue({
      value: [
        { component_id: "project.descriptor", destination: "descriptor.mod", content: "name=\"Atlantis\"", expected_sha256: "a".repeat(64) },
        { component_id: "project.launcher_descriptor", destination: "C:\\mods\\atlantis.mod", content: "path=\"C:/mods/atlantis\"", expected_sha256: "b".repeat(64), external: true },
        { component_id: "project.thumbnail", destination: "thumbnail.png", content: "Generated placeholder", expected_sha256: "c".repeat(64), bytes: [137, 80, 78, 71] },
      ],
    });
    const state = {
      mode: "new",
      identity: {
        displayName: "Atlantis",
        projectId: "atlantis",
        author: "",
        version: "0.1.0",
        supportedGameVersion: "1.17.*",
        projectRoot: "C:\\mods\\atlantis",
        launcherDescriptorPath: "C:\\mods\\atlantis.mod",
        defaultBranch: "main",
        scriptPrefix: "atlantis",
        primaryNamespace: "atlantis",
        descriptorTags: ["Alternative History"],
      },
      folderProfile: ["common"],
      codexAnalysisRecord: { confirmed_fields: ["project_id"] },
    } as unknown as WizardState;

    render(<Identity state={state} update={vi.fn()} updateIdentity={vi.fn()} onPickProjectFolder={vi.fn().mockResolvedValue(null)} onPickLauncherFolder={vi.fn().mockResolvedValue(null)} onConfirmAnalysis={vi.fn().mockResolvedValue(undefined)} />);

    fireEvent.click(screen.getAllByRole("button", { name: "Preview" })[0]);
    expect(await screen.findByText('name="Atlantis"')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Preview" })[2]);
    const image = await screen.findByRole("img", { name: "Generated thumbnail placeholder preview" });
    expect(image).toHaveAttribute("src", expect.stringMatching(/^data:image\/png;base64,/));
  });

  it("uses automated new-project paths and exposes the matching launcher descriptor", async () => {
    enableTauriRuntime();
    vi.mocked(suggestProjectPaths).mockResolvedValue({
      mod_directory: "C:\\mods",
      project_root: "C:\\mods\\atlantis_rising",
      launcher_descriptor_path: "C:\\mods\\atlantis_rising.mod",
      project_exists: false,
      launcher_descriptor_exists: false,
      game_version: "1.21.*",
    });
    vi.mocked(runCodexAnalysisResult).mockResolvedValue({
      value: {
        analysis: {
          schema_version: "1.0.0",
          analysis_id: "analysis-1",
          mode: "new_project_identity",
          input_sha256: "a".repeat(64),
          project_summary: "A test project",
          proposals: [],
          component_recommendations: [],
          warnings: [],
        },
        record: {
          engine: "codex",
          auth_mode: "chatgpt",
          provider: "codex",
          model: "default",
          analysis_id: "analysis-1",
          schema_version: "1.0.0",
          input_sha256: "a".repeat(64),
          output_sha256: "b".repeat(64),
          confirmed_fields: ["display_name"],
          confirmed_at: "2026-07-29T00:00:00Z",
        },
      } as CodexAnalysisResult,
    });

    await renderAuthenticatedApp();
    // Without a name there is no folder to look for.
    expect(suggestProjectPaths).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    nameTheMod();
    await waitFor(() => expect(suggestProjectPaths).toHaveBeenCalledWith("atlantis_rising"));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(screen.getByLabelText("Project folder")).toHaveValue("C:\\mods\\atlantis_rising"));
    fireEvent.click(screen.getByText("Launcher file location"));
    expect(screen.getByLabelText("Launcher descriptor path")).toHaveValue("C:\\mods\\atlantis_rising.mod");
    // The version of the installed game, until the user types another one.
    expect(screen.getByLabelText("Supported game version")).toHaveValue("1.21.*");
    fireEvent.change(screen.getByLabelText("Supported game version"), { target: { value: "1.20.*" } });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Atlantis Two" } });
    await waitFor(() => expect(suggestProjectPaths).toHaveBeenLastCalledWith("atlantis_two"));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(screen.getAllByText(/The project will be created in/)).not.toHaveLength(0));
    expect(screen.getByLabelText("Supported game version")).toHaveValue("1.20.*");
  });

  it("does not open recovery for an automatically suggested new-project destination", async () => {
    enableTauriRuntime();
    vi.mocked(suggestProjectPaths).mockResolvedValue({
      mod_directory: "C:\\mods",
      project_root: "C:\\mods\\new_mod",
      launcher_descriptor_path: "C:\\mods\\new_mod.mod",
      project_exists: false,
      launcher_descriptor_exists: false,
    });
    vi.mocked(findInterruptedTransaction).mockResolvedValue({
      transaction_id: "stale-transaction",
      state: "staging",
      last_checkpoint: "stage-file-op-1",
      recovery: {
        resume_allowed: true,
        rollback_allowed: false,
        discard_staging_allowed: true,
        project_apply_started: false,
        recommended_action: "resume",
      },
    } as never);
    vi.mocked(runCodexAnalysisResult).mockResolvedValue({
      value: {
        analysis: {
          schema_version: "1.0.0",
          analysis_id: "analysis-new-project-recovery",
          mode: "new_project_identity",
          input_sha256: "a".repeat(64),
          project_summary: "A test project",
          proposals: [],
          component_recommendations: [],
          warnings: [],
        },
        record: {
          engine: "codex",
          auth_mode: "chatgpt",
          provider: "codex",
          model: "default",
          analysis_id: "analysis-new-project-recovery",
          schema_version: "1.0.0",
          input_sha256: "a".repeat(64),
          output_sha256: "b".repeat(64),
          confirmed_fields: ["display_name"],
          confirmed_at: "2026-07-29T00:00:00Z",
        },
      } as CodexAnalysisResult,
    });

    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    nameTheMod();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(screen.getByLabelText("Project folder")).toHaveValue("C:\\mods\\new_mod"));

    expect(findInterruptedTransaction).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Installation was interrupted" })).not.toBeInTheDocument();
  });

  it("presents provider proposals with readable labels and separated values", async () => {
    enableTauriRuntime();
    vi.mocked(runCodexAnalysisResult).mockResolvedValue({
      value: {
        analysis: {
          schema_version: "1.0.0",
          analysis_id: "analysis-1",
          mode: "new_project_identity",
          input_sha256: "a".repeat(64),
          project_summary: "A focused alternate-history project.",
          proposals: [
            {
              key: "display_name",
              value: "Iron Dawn",
              confidence: 0.96,
              reason: "Uses the supplied mod name.",
              evidence_refs: [],
            },
            {
              key: "descriptor_tags",
              value: ["Alternative History", "Events"],
              confidence: 0.88,
              reason: "Matches the requested focus.",
              evidence_refs: [],
            },
          ],
          component_recommendations: [],
          warnings: [],
        },
        record: {
          engine: "codex",
          auth_mode: "chatgpt",
          provider: "codex",
          model: "default",
          analysis_id: "analysis-1",
          schema_version: "1.0.0",
          input_sha256: "a".repeat(64),
          output_sha256: "b".repeat(64),
          confirmed_fields: [],
          confirmed_at: "2026-07-29T00:00:00Z",
        },
      } as CodexAnalysisResult,
    });

    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Iron Dawn" } });
    fireEvent.change(screen.getByLabelText("Mod description"), { target: { value: "An alternate-history event mod." } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("2 suggested values")).toBeInTheDocument();
    const review = screen.getByRole("region", { name: "Codex proposal review" });
    expect(within(review).getByText("Mod name")).toBeInTheDocument();
    expect(within(review).getByText("Descriptor tags")).toBeInTheDocument();
    expect(within(review).getByText("Iron Dawn")).toBeInTheDocument();
    expect(within(review).getByText("Alternative History, Events")).toBeInTheDocument();
    expect(within(review).queryByText("display_name")).not.toBeInTheDocument();
    expect(within(review).queryByText("descriptor_tags")).not.toBeInTheDocument();
  });

  it("stops a project folder named differently from the project ID on the identity screen and offers the matching folder", async () => {
    enableTauriRuntime();
    const analysis = { ...semanticAnalysisFixture(), analysis_id: "analysis-leaf", component_recommendations: [] };
    const record = { engine: "codex_app_server", auth_mode: "chatgpt", provider: "codex", model: "gpt-5.6-luna", analysis_id: "analysis-leaf", schema_version: "1.0.0", input_sha256: "a".repeat(64), output_sha256: "b".repeat(64), confirmed_fields: [], confirmed_at: "" };
    vi.mocked(runCodexAnalysisResult).mockResolvedValue({ value: { analysis, record } as unknown as CodexAnalysisResult });
    vi.mocked(confirmCodexAnalysis).mockResolvedValue({ ...record, confirmed_fields: analysis.proposals.map((proposal) => proposal.key), confirmed_at: "2026-10-03T00:00:00Z" } as never);

    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Iron Dawn" } });
    fireEvent.change(screen.getByLabelText("Mod description"), { target: { value: "An alternate-history military mod." } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("10 suggested values");

    // The installer creates the folder under the project ID, so another name would only fail at install time.
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:/mods/Paths Mod \u00fc" } });
    fireEvent.change(screen.getByLabelText("Launcher descriptor path"), { target: { value: "C:/mods/iron_dawn.mod" } });
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(screen.getAllByText(/The project folder must be named iron_dawn/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Use C:/mods/iron_dawn" }));
    expect(screen.getByLabelText("Project folder")).toHaveValue("C:/mods/iron_dawn");
    expect(screen.queryByText(/The project folder must be named/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("keeps edited suggestions and paths confirmable without rerunning analysis", async () => {
    enableTauriRuntime();
    const analysis = {
      ...semanticAnalysisFixture(),
      analysis_id: "analysis-edit",
      proposals: semanticAnalysisFixture().proposals.map((proposal) => proposal.key === "descriptor_tags"
        ? { ...proposal, value: ["Alternative History", "Military"] }
        : proposal),
      component_recommendations: [],
    };
    const record = { engine: "codex_app_server", auth_mode: "chatgpt", provider: "codex", model: "gpt-5.6-luna", analysis_id: "analysis-edit", schema_version: "1.0.0", input_sha256: "a".repeat(64), output_sha256: "b".repeat(64), confirmed_fields: [], confirmed_at: "" };
    vi.mocked(runCodexAnalysisResult).mockResolvedValue({ value: { analysis, record } as unknown as CodexAnalysisResult });
    vi.mocked(confirmCodexAnalysis).mockResolvedValue({ ...record, confirmed_fields: analysis.proposals.map((proposal) => proposal.key), confirmed_at: "2026-10-03T00:00:00Z" } as never);

    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Iron Dawn" } });
    fireEvent.change(screen.getByLabelText("Mod description"), { target: { value: "An alternate-history military mod." } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("10 suggested values");
    expect(vi.mocked(runCodexAnalysisResult).mock.calls[0][0].constraints).toMatchObject({ requested_mod_name: "Iron Dawn" });

    // The summary card shows the suggestion, and the full editor waits behind "Edit details".
    const summary = screen.getByRole("region", { name: "Project summary" });
    expect(within(summary).getByRole("heading", { name: "Iron Dawn" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm Codex suggestions" })).not.toBeInTheDocument();
    const review = screen.getByRole("region", { name: "Codex proposal review" });
    expect(review.closest("details")).not.toHaveAttribute("open");
    fireEvent.change(within(review).getAllByRole("textbox")[0], { target: { value: "Iron Dawn Reforged" } });
    expect(within(review).getByDisplayValue("Alternative History, Military")).toBeInTheDocument();
    expect(within(summary).getByRole("heading", { name: "Iron Dawn Reforged" })).toBeInTheDocument();
    // No mod folder was found in this test, so the user picks a location first.
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    const modId = within(summary).getByText("Project ID").parentElement!.querySelector("code")!.textContent;
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: `C:/mods/${modId}` } });
    fireEvent.change(screen.getByLabelText("Launcher descriptor path"), { target: { value: `C:/mods/${modId}.mod` } });
    expect(within(summary).getByText(`C:/mods/${modId}`)).toBeInTheDocument();
    // A typed folder that already exists is reported here, not at the last step.
    vi.mocked(checkProjectLocation).mockResolvedValueOnce({ value: { project_exists: true, launcher_descriptor_exists: false, parent_exists: true, parent: "C:/mods" } });
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:/mods/taken" } });
    expect((await screen.findAllByText(/A folder already exists there/)).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    // A folder whose parent is missing says which folder is missing.
    vi.mocked(checkProjectLocation).mockResolvedValueOnce({ value: { project_exists: false, launcher_descriptor_exists: false, parent_exists: false, parent: "C:/missing" } });
    fireEvent.change(screen.getByLabelText("Launcher descriptor path"), { target: { value: `C:/missing/${modId}.mod` } });
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: `C:/missing/${modId}` } });
    expect((await screen.findAllByText(/The folder C:\/missing does not exist/)).length).toBeGreaterThan(0);
    // A launcher file named for another mod is refused as you type.
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: `C:/mods/${modId}` } });
    fireEvent.change(screen.getByLabelText("Launcher descriptor path"), { target: { value: "C:/mods/other.mod" } });
    expect((await screen.findAllByText(/The launcher file must be named/)).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText("Launcher descriptor path"), { target: { value: `C:/mods/${modId}.mod` } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Next" })).toBeEnabled());
    // One click confirms the edited suggestions and moves on.
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() => expect(confirmCodexAnalysis).toHaveBeenCalledTimes(1));
    expect(vi.mocked(confirmCodexAnalysis).mock.calls[0][0]).toMatchObject({ analysis_id: "analysis-edit" });
    expect(vi.mocked(confirmCodexAnalysis).mock.calls[0][2]).toMatchObject({ identity: expect.objectContaining({ displayName: "Iron Dawn Reforged" }) });
    await screen.findByRole("heading", { name: "Coding clients" });

    const edits = [
      { label: "Project folder", field: "projectRoot", value: "C:\\mods\\iron_dawn_reforged" },
      { label: "Author", field: "author", value: "Mod team", disclosure: "Advanced project metadata" },
    ];
    for (const [index, edit] of edits.entries()) {
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      await screen.findByRole("heading", { name: "Project identity" });
      if (edit.disclosure) fireEvent.click(screen.getByText(edit.disclosure));
      fireEvent.change(screen.getByLabelText(edit.label), { target: { value: edit.value } });
      for (const preview of screen.getAllByRole("button", { name: "Preview" })) expect(preview, `edit ${index} ${edit.label}`).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      await screen.findByRole("heading", { name: "Coding clients" });
      await waitFor(() => expect(confirmCodexAnalysis).toHaveBeenCalledTimes(index + 2));
      expect(vi.mocked(confirmCodexAnalysis).mock.calls[index + 1][0]).toMatchObject({ analysis_id: "analysis-edit" });
      expect(vi.mocked(confirmCodexAnalysis).mock.calls[index + 1][2]).toMatchObject({ identity: expect.objectContaining({ [edit.field]: edit.value }) });
    }
    expect(runCodexAnalysisResult).toHaveBeenCalledTimes(1);
  });

  it("renders all ten semantic proposals as editable accessible review fields", () => {
    const analysis = semanticAnalysisFixture();
    function ControlledIdentity() {
      const [state, setState] = useState({
        ...initialState,
        screen: "identity" as const,
        mode: "new" as const,
        projectPathStatus: "manual" as const,
        identity: { ...initialState.identity, projectRoot: "C:\\mods\\iron_dawn", launcherDescriptorPath: "C:\\mods\\iron_dawn.mod" },
        codexAnalysis: analysis as unknown as WizardState["codexAnalysis"],
        codexAnalysisRecord: { engine: "codex_app_server", auth_mode: "chatgpt", analysis_id: "semantic-analysis", schema_version: "1.0.0", input_sha256: "a".repeat(64), output_sha256: "b".repeat(64), confirmed_fields: [], confirmed_at: "pending" },
        conventions: { agents_profile: "default", localisation_convention: "english", documentation_convention: "markdown" },
      } as WizardState);
      return <Identity state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} updateIdentity={(patch) => setState((current) => ({ ...current, identity: { ...current.identity, ...patch } }))} updateDescription={(description) => setState((current) => ({ ...current, description }))} onPickProjectFolder={vi.fn().mockResolvedValue(null)} onPickLauncherFolder={vi.fn().mockResolvedValue(null)} onConfirmAnalysis={vi.fn().mockResolvedValue(undefined)} />;
    }

    render(<ControlledIdentity />);

    expect(screen.getAllByText("Suggested", { exact: true })).toHaveLength(10);
    expect(screen.getAllByText("Why this was suggested", { selector: "summary" })).toHaveLength(10);
    expect(screen.getByLabelText("Project guidance")).toHaveValue("default");
    expect(screen.getByLabelText("Localisation style")).toHaveValue("english");
    expect(screen.getByLabelText("Documentation style")).toHaveValue("markdown");

    fireEvent.change(screen.getByLabelText("Project guidance"), { target: { value: "events-first" } });
    expect(screen.getByLabelText("Project guidance")).toHaveValue("events-first");
    fireEvent.click(screen.getAllByText("Why this was suggested", { selector: "summary" })[0]);
    expect(screen.getByText("Reason for display_name.")).toBeInTheDocument();
  });

  it("builds the confirmation payload with conventions and component recommendations", () => {
    const analysis = semanticAnalysisFixture() as unknown as WizardState["codexAnalysis"];
    const state = {
      ...initialState,
      description: "Edited description",
      folderProfile: ["common", "events"],
      codexAnalysis: analysis,
      conventions: { agents_profile: "events-first", localisation_convention: "english", documentation_convention: "markdown" },
      semanticComponentRecommendations: [{ component_id: "core.skills", recommendation: "recommended", reason: "Keep the workflow skills." }],
    } as WizardState;

    expect(buildAnalysisConfirmationValues(state)).toMatchObject({
      description: "Edited description",
      folderProfile: ["common", "events"],
      conventions: { agents_profile: "events-first", localisation_convention: "english", documentation_convention: "markdown" },
      componentRecommendations: [{ component_id: "core.skills", recommendation: "recommended", reason: "The brief calls for repeated HOI4 workflow support." }],
    });
    expect(Object.keys(buildAnalysisConfirmationValues(state))).toEqual(["description", "folderProfile", "identity", "conventions", "componentRecommendations"]);
  });

  it("shows component recommendations by manifest display name without selecting them", async () => {
    const manifest = {
      schema_version: "1.0.0",
      manifest_id: "recommendation-fixture",
      source: { repository: "hoopsmc/Agentic-HOI4-Modding", mode: "latest", resolved_revision: "a".repeat(40), manifest_sha256: "b".repeat(64), manifest_origin: "remote" },
      repository: { provider: "github", owner: "hoopsmc", name: "Agentic-HOI4-Modding", default_branch: "main" },
      components: [{ id: "core.skills", display_name: "HOI4 Skills", description: "Workflow skills", category: "skill", optional: true, platforms: ["all"], source: { kind: "tree", path: ".agents/skills" }, destination: { path: ".agents/skills/", ownership: "managed" }, dependencies: [], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [], update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true } }],
      profiles: [],
    } as unknown as SourceManifestPreview;
    vi.mocked(previewSourceManifestResult).mockResolvedValue({ value: manifest });
    function ControlledComponents() {
      const [state, setState] = useState({
        ...initialState,
        sourceMode: "latest" as const,
        pinnedRef: "",
        selectedComponents: [],
        codexAnalysis: { ...semanticAnalysisFixture(), component_recommendations: [{ component_id: "core.skills", recommendation: "recommended", reason: "Keep the workflow skills." }, { component_id: "workflow.3d", recommendation: "not_recommended", reason: "No custom models needed." }] } as unknown as WizardState["codexAnalysis"],
        semanticComponentRecommendations: [{ component_id: "core.skills", recommendation: "recommended", reason: "Keep the workflow skills." }, { component_id: "workflow.3d", recommendation: "not_recommended", reason: "No custom models needed." }],
      } as WizardState);
      return <><Components state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} /><output aria-label="selected components">{state.selectedComponents.join(",")}</output></>;
    }

    render(<ControlledComponents />);
    // The suggestion is marked on the part's own row, not repeated in a second box.
    const row = await screen.findByRole("button", { name: /HOI4 Skills/ });
    expect(row).toHaveTextContent("Recommended");
    expect(row).toHaveTextContent("Setup assistant: Keep the workflow skills.");
    expect(screen.queryByRole("region", { name: "Setup assistant recommendations" })).toBeNull();
    expect(screen.queryByText(/not recommended/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/No custom models needed\./)).not.toBeInTheDocument();
    expect(row).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByLabelText("selected components")).toHaveTextContent("");
    // Use recommended ticks it only when asked.
    fireEvent.click(screen.getByRole("button", { name: "Use recommended" }));
    expect(screen.getByLabelText("selected components")).toHaveTextContent("core.skills");
    expect(screen.queryByRole("button", { name: "Use recommended" })).toBeNull();
  });

  it("shows every part as the step's list with a count, and nothing to open first", async () => {
    enableTauriRuntime();
    const manifest = {
      schema_version: "1.0.0", manifest_id: "summary", source: { repository: "hoopsmc/Agentic-HOI4-Modding", mode: "latest", resolved_revision: "a".repeat(40), manifest_sha256: "b".repeat(64), manifest_origin: "remote" },
      repository: { provider: "github", owner: "hoopsmc", name: "Agentic-HOI4-Modding", default_branch: "main" },
      components: [{ id: "core.claude.instructions", display_name: "Project instructions", description: "d", category: "skill", optional: true, platforms: ["all"], source: { kind: "tree", path: "x" }, destination: { path: "x/", ownership: "managed" }, dependencies: [], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [], update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true } }, { id: "core.skills", display_name: "HOI4 Skills", description: "d", category: "skill", optional: true, platforms: ["all"], source: { kind: "tree", path: "x" }, destination: { path: "x/", ownership: "managed" }, dependencies: [], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [], update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true } }, { id: "wiki", display_name: "HOI4 wiki", description: "d", category: "skill", optional: true, platforms: ["all"], source: { kind: "tree", path: "x" }, destination: { path: "x/", ownership: "managed" }, dependencies: [], required_tools: [], environment: [], expected_files: [], capabilities: [], validation: [], update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true } }],
      profiles: [],
    } as unknown as SourceManifestPreview;
    vi.mocked(previewSourceManifestResult).mockResolvedValue({ value: manifest });
    function ControlledComponents() {
      const [state, setState] = useState({ ...initialState, sourceMode: "latest" as const, pinnedRef: "", selectedComponents: ["core.claude.instructions", "core.skills"] } as WizardState);
      return <Components state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
    }

    render(<ControlledComponents />);
    expect(await screen.findByText("2 of 3 parts selected")).toBeInTheDocument();
    expect(screen.getByText("Components loaded.")).toHaveClass("visually-hidden");
    // No run-on summary line and no fold-out: the rows are the content.
    expect(screen.queryByText("Project instructions (CLAUDE.md), HOI4 Skills")).toBeNull();
    expect(screen.queryByText("Customize parts")).toBeNull();
    const list = screen.getByRole("region", { name: "Parts" });
    const rows = within(list).getAllByRole("button", { pressed: true }).concat(within(list).getAllByRole("button", { pressed: false }));
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row.closest("details")).toBeNull();
    expect(within(list).getByRole("button", { name: /Project instructions \(CLAUDE\.md\)/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(list).getByRole("button", { name: /HOI4 wiki/ }));
    expect(await screen.findByText("3 of 3 parts selected")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Agentic HOI4 Modding/ }).closest("p")).toHaveTextContent("download size appears before installation");
  });

  it("announces a live catalog that omits the selected model and recovers when a listed model is chosen", async () => {
    enableTauriRuntime();
    vi.mocked(readAiModels).mockResolvedValue([{ id: "listed-model", display_name: "Listed model", default_reasoning_effort: "high", supported_reasoning_efforts: ["high"] }]);
    function ControlledWelcome() {
      const [state, setState] = useState({ ...welcomeState({ available: true, authenticated: true, auth_mode: "chatgpt", usage_limited: false }), aiModelChoiceExplicit: true });
      return <Welcome state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
    }

    render(<ControlledWelcome />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/not in the live catalog/i);
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "listed-model" } });
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(screen.getByLabelText("Reasoning effort")).toHaveValue("high");
  });

  it("shows the bounded launcher candidate and allows scanning without it", async () => {
    vi.mocked(pickProjectFolder).mockResolvedValue({
      path: "C:\\mods\\existing",
      launcher_descriptor_path: "C:\\mods\\existing.mod",
      cancelled: false,
    } as FolderSelection);
    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /import existing mod/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Browse project folder" }));
    await waitFor(() => expect(screen.getByText("C:\\mods\\existing.mod")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Scan without launcher file" }));
    expect(screen.queryByText("C:\\mods\\existing.mod")).not.toBeInTheDocument();
    expect(screen.getByText("The scan will continue without an external launcher file.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Browse project folder" }));
    await waitFor(() => expect(screen.getByText("C:\\mods\\existing.mod")).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\mods\\other" } });
    expect(screen.queryByText("C:\\mods\\existing.mod")).not.toBeInTheDocument();
  });

  it("reports an ambiguous launcher registration while keeping internal-only scan available", async () => {
    vi.mocked(pickProjectFolder).mockResolvedValue({
      path: "C:\\mods\\existing",
      launcher_descriptor_path: null,
      error: "multiple launcher descriptors register this project: C:\\mods\\existing.mod, C:\\mods\\legacy.mod",
      cancelled: false,
    });
    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /import existing mod/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Browse project folder" }));

    expect(await screen.findByText(/Launcher discovery needs review: multiple launcher descriptors/)).toBeInTheDocument();
    expect(screen.getByLabelText("Project folder")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Scan without launcher file" }));
    expect(screen.getByLabelText("Project folder")).toHaveValue("C:\\mods\\existing");
  });

  it("opens the source repository through the desktop browser bridge", async () => {
    enableTauriRuntime();
    render(<App />);

    fireEvent.click(screen.getByRole("link", { name: /Project on GitHub/i }));

    await waitFor(() => expect(openExternalUrlResult).toHaveBeenCalledWith("https://github.com/hoopsmc/HOI4-Mod-Setup"));
  });

  it("opens the installed third-party licence texts from the sidebar", async () => {
    enableTauriRuntime();
    render(<App />);

    fireEvent.click(screen.getByRole("link", { name: "Third-party licences" }));

    await waitFor(() => expect(openThirdPartyLicensesResult).toHaveBeenCalledTimes(1));
  });

  it("offers the Discord link in the footer through the desktop browser bridge", async () => {
    enableTauriRuntime();
    render(<App />);

    fireEvent.click(screen.getByRole("link", { name: /Join the Discord/i }));

    await waitFor(() => expect(openExternalUrlResult).toHaveBeenCalledWith("https://discord.gg/rAXesGcT2t"));
  });

  it("offers no repository to preserve for a brand-new mod and shows the branch fields without a fold-out", () => {
    render(<Git state={{ ...initialState, mode: "new", gitMode: "initialize" } as WizardState} update={vi.fn()} />);
    expect(screen.queryByText("Preserve the existing repository")).not.toBeInTheDocument();
    expect(screen.getByText("Initialize a Git repository")).toBeInTheDocument();
    expect(screen.getByLabelText("Default branch")).toBeVisible();
    expect(screen.getByLabelText("Initial commit")).toBeVisible();
    expect(screen.getByLabelText("Default branch").closest("details")).toBeNull();
    cleanup();
    render(<Git state={{ ...initialState, mode: "existing", gitMode: "preserve" } as WizardState} update={vi.fn()} />);
    expect(screen.getByText("Preserve the existing repository")).toBeInTheDocument();
    // The branch and first commit belong to a new repository only.
    expect(screen.queryByLabelText("Default branch")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Initial commit")).not.toBeInTheDocument();
  });

  it("keeps signed-out project management reachable from the welcome screen", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /manage an existing project/i }));
    expect(screen.getByRole("heading", { name: "Choose the mod folder" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\mods\\installed" } });
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(screen.getByRole("heading", { name: "Scanning project" })).toBeInTheDocument();
  });

  it("allows project-management scans to exclude a discovered launcher candidate", async () => {
    vi.mocked(pickProjectFolder).mockResolvedValue({
      path: "C:\\mods\\installed",
      launcher_descriptor_path: "C:\\mods\\installed.mod",
      cancelled: false,
    } as FolderSelection);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /manage an existing project/i }));
    fireEvent.click(screen.getByRole("button", { name: "Browse project folder" }));

    expect(await screen.findByText("C:\\mods\\installed.mod")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Scan without launcher file" }));
    expect(screen.queryByText("C:\\mods\\installed.mod")).not.toBeInTheDocument();
    expect(screen.getByText("The scan will continue without an external launcher file.")).toBeInTheDocument();
  });

  it("shows only Undo after project apply has started", async () => {
    vi.mocked(findInterruptedTransaction).mockResolvedValue({
      transaction_id: "6a26d121-5bdc-4d0a-9d2f-6e3168ca7528",
      state: "applying",
      last_checkpoint: "apply-intent-op-00007",
      recovery: {
        resume_allowed: false,
        rollback_allowed: true,
        discard_staging_allowed: false,
        project_apply_started: true,
        recommended_action: "rollback",
      },
    } as never);

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /manage an existing project/i }));
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\mods\\partial" } });

    expect(await screen.findByText("Some project files were already changed, so continuing automatically is unavailable.")).toBeInTheDocument();
    expect(screen.getByText("Undo the partial setup before installing again.")).toBeInTheDocument();
    // With no recorded error (the app was closed mid-install) the screen still
    // says what happened and what Undo changes does, in plain words.
    expect(screen.getByText("What happened")).toBeInTheDocument();
    expect(screen.getByText(/app was closed or the computer went to sleep/)).toBeInTheDocument();
    expect(screen.getByText(/keep the app open until it says it is done/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /continue setup/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /undo changes/i }).find((button) => button.classList.contains("recovery-card"))).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: /discard prepared files/i })).not.toBeInTheDocument();
  });

  it("shows live work and blocks duplicate clicks while undo is running", async () => {
    let finishRollback: ((result: Awaited<ReturnType<typeof rollbackInstallationResult>>) => void) | undefined;
    vi.mocked(findInterruptedTransaction).mockResolvedValue({
      transaction_id: "partial-transaction",
      rollback_transaction_id: "rollback-child",
      state: "rolling_back",
      last_checkpoint: "apply-op-00007",
      recovery: {
        resume_allowed: false,
        rollback_allowed: true,
        discard_staging_allowed: false,
        project_apply_started: true,
        recommended_action: "rollback",
      },
    } as never);
    vi.mocked(rollbackInstallationResult).mockImplementation(() => new Promise((resolve) => {
      finishRollback = resolve;
    }));
    vi.mocked(readTransactionJournal).mockImplementation(async (_root, transactionId) => transactionId === "rollback-child" ? ({
      transaction_id: "rollback-child",
      transaction_kind: "rollback",
      state: "preflight",
      operations: [
        { id: "rollback-1", action: "replace", status: "pending", destination: "AGENTS.md", backup_path: "backup/1.bak" },
        { id: "rollback-2", action: "replace", status: "pending", destination: "README.md", backup_path: null, after_exists: null },
      ],
    } as never) : ({ rollback_transaction_id: "rollback-child" } as never));

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /manage an existing project/i }));
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\mods\\partial" } });
    const primary = (await screen.findAllByRole("button", { name: "Undo changes" })).find((button) => button.classList.contains("primary"));
    expect(primary).toBeDefined();
    fireEvent.click(primary!);

    expect(await screen.findByRole("button", { name: "Undoing changes…" })).toBeDisabled();
    expect(await screen.findByText("Saving file 1 of 2")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Recovery progress" })).toHaveAttribute("aria-valuenow", "50");

    vi.mocked(findInterruptedTransaction).mockResolvedValue(null);
    await act(async () => finishRollback?.({ value: { transaction_id: "partial-transaction", state: "rolled_back" } as never }));
    expect(await screen.findByRole("heading", { name: "Start a mod project" })).toBeInTheDocument();
    expect(screen.getByText("The partial setup was undone and your mod is as it was. You can start again.")).toBeInTheDocument();
  });

  it("names the files an undo kept, and claims the old state only when nothing stayed", () => {
    const journal = (...kept: string[]) => ({ operations: [
      { id: "1", status: "rolled_back", destination: "README.md" },
      ...kept.map((destination, index) => ({ id: `kept-${index}`, status: "rolled_back", destination, resolution: "kept_by_undo" })),
    ] }) as unknown as TransactionJournal;
    expect(undoneSentence(journal())).toBe("The partial setup was undone and your mod is as it was.");
    expect(undoneSentence(journal("CLAUDE.md"))).toBe("The partial setup was undone. CLAUDE.md stayed, because your mod already had this file or it changed since.");
    expect(undoneSentence(journal("a.md", "b.md", "c.md", "d.md"))).toContain("a.md, b.md and 2 more stayed");
    const replaced = journal("CLAUDE.md");
    replaced.operations[1].before_sha256 = "a".repeat(64);
    expect(undoneSentence(replaced)).toContain("Your earlier version of CLAUDE.md is beside it, with the ending .before-setup.");
  });

  it("redacts raw rollback command errors before displaying them", async () => {
    const secretName = ["private", "key"].join("_");
    const secretValue = ["synthetic", "rollback", "credential"].join("-");
    vi.mocked(findInterruptedTransaction).mockResolvedValue({
      transaction_id: "partial-transaction",
      state: "applying",
      last_checkpoint: "apply-op-00007",
      recovery: {
        resume_allowed: false,
        rollback_allowed: true,
        discard_staging_allowed: false,
        project_apply_started: true,
        recommended_action: "rollback",
      },
    } as never);
    vi.mocked(rollbackInstallationResult).mockResolvedValue({
      value: null,
      error: `provider failed; {"${secretName}":"${secretValue}"}`,
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /manage an existing project/i }));
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\mods\\partial" } });
    const primary = (await screen.findAllByRole("button", { name: "Undo changes" })).find((button) => button.classList.contains("primary"));
    fireEvent.click(primary!);

    const error = await screen.findByText(/Undo could not continue:/);
    expect(error).toHaveTextContent("[REDACTED]");
    expect(screen.queryByText(secretValue)).not.toBeInTheDocument();
  });

  it("explains a failed tool setup in plain words and names the safe next step", async () => {
    vi.mocked(findInterruptedTransaction).mockResolvedValue({
      transaction_id: "tools-transaction",
      state: "interrupted",
      last_checkpoint: "readiness-report",
      recovery: {
        resume_allowed: false,
        rollback_allowed: true,
        discard_staging_allowed: false,
        project_apply_started: true,
        recommended_action: "rollback",
      },
      error: {
        code: "TRANSACTION_FAILED",
        message: "readiness is blocked; success lock was not written: mcp.hoi4: Python is unavailable for the source-declared MCP bootstrap",
        stage: "readiness-report",
      },
    } as never);

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /manage an existing project/i }));
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\mods\no-python" } });

    expect(await screen.findByText("What stopped setup")).toBeInTheDocument();
    expect(screen.getAllByText(/Python is unavailable for the source-declared MCP bootstrap/).length).toBeGreaterThan(0);
    // The hint follows the test machine's platform (jsdom reports it in its user agent).
    expect(screen.getByText(/install (Python from python.org|python3 with your package manager).*HOI4 Agent Tools needs it/)).toBeInTheDocument();
  });

  it("does not blame Python when the failure names the tools component but not Python", async () => {
    vi.mocked(findInterruptedTransaction).mockResolvedValue({
      transaction_id: "removal-transaction",
      state: "interrupted",
      last_checkpoint: "post-install-verified",
      recovery: {
        resume_allowed: false,
        rollback_allowed: true,
        discard_staging_allowed: false,
        project_apply_started: true,
        recommended_action: "rollback",
      },
      error: {
        code: "TRANSACTION_FAILED",
        message: "transaction error: the reviewed post-install component has no action evidence: mcp.hoi4_agent_tools",
        stage: "post-install checks",
      },
    } as never);

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /manage an existing project/i }));
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\mods\removal" } });

    expect(await screen.findByText("What stopped setup")).toBeInTheDocument();
    expect(screen.queryByText(/install (Python from python.org|python3 with your package manager)/)).not.toBeInTheDocument();
    expect(screen.getByText(/try again\. If it stops at the same point/)).toBeInTheDocument();
  });

  it("shows only Discard when setup stopped before changing project files", async () => {
    vi.mocked(findInterruptedTransaction).mockResolvedValue({
      transaction_id: "pre-apply-transaction",
      state: "staging",
      last_checkpoint: "stage-file-op-00007",
      recovery: {
        resume_allowed: false,
        rollback_allowed: false,
        discard_staging_allowed: true,
        project_apply_started: false,
        recommended_action: "discard_staging",
      },
    } as never);

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /manage an existing project/i }));
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\mods\\prepared-only" } });

    expect(await screen.findByText("Setup stopped before any project files were changed.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /continue setup/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /undo changes/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /discard prepared files/i }).find((button) => button.classList.contains("recovery-card"))).toHaveAttribute("aria-pressed", "true");
  });

  it("shows the exact validation checkpoint and safe pre-apply recovery choices", async () => {
    const recoverySecret = ["msy", "secretRecoveryValue123456789"].join("_");
    const secondarySecret = ["synthetic", "client", "credential"].join("-");
    const secondaryName = ["client", "secret"].join("_");
    const quotedSecret = ["synthetic", "private", "credential"].join("-");
    const quotedName = ["private", "key"].join("_");
    const stageIds = [
      "preflight", "repository source resolution", "selective download", "checksum verification", "dry-run review", "backup", "staging", "validation", "apply", "post-install checks", "readiness report", "rollback record",
    ];
    vi.mocked(findInterruptedTransaction).mockResolvedValue({
      transaction_id: "validation-transaction",
      state: "validating",
      last_checkpoint: "validation",
      stages: stageIds.map((id, index) => ({ id, status: index < 7 ? "complete" : index === 7 ? "active" : "pending" })),
      operations: [
        { id: "op-1", destination: "AGENTS.md", status: "staged" },
        { id: "op-2", destination: "descriptor.mod", status: "staged" },
        { id: "op-3", destination: "C:\\mods\\atlantis_rising.mod", status: "staged", external: true },
      ],
      recovery: {
        resume_allowed: true,
        rollback_allowed: false,
        discard_staging_allowed: true,
        project_apply_started: false,
        recommended_action: "resume",
      },
      error: {
        code: "transaction_error",
        message: `Launcher descriptor path did not match the selected project root. MESHY_API_KEY=${recoverySecret}; ${secondaryName}=${secondarySecret}; {"${quotedName}":"${quotedSecret}"}; ${"🧪".repeat(2048)}`,
        stage: "validation",
      },
    } as never);

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /manage an existing project/i }));
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\mods\\atlantis_rising" } });

    expect(await screen.findByText("Interrupted")).toBeInTheDocument();
    expect(screen.queryByText(/^Stage d+ of d+$/)).not.toBeInTheDocument();
    expect(screen.getByText("Step 8 of 12")).toBeInTheDocument();
    expect(screen.getByText(/Backup checked.*Project changes had not started.*3 files prepared/)).toBeInTheDocument();
    // The last checkpoint is the current stage here, so the details name it once.
    expect(screen.getByText("Check the prepared files", { selector: ".recovery-checkpoint-details strong" })).toBeInTheDocument();
    expect(screen.queryByText("Check the prepared files", { selector: ".recovery-checkpoint-name" })).not.toBeInTheDocument();
    // Continuing after a path mismatch stops at the same point, so only Discard is offered, and it is preselected.
    expect(screen.queryAllByRole("button", { name: /continue setup/i }).find((button) => button.classList.contains("recovery-card"))).toBeUndefined();
    expect(screen.getAllByRole("button", { name: /discard prepared files/i }).find((button) => button.classList.contains("recovery-card"))).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: /undo changes/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /manage installed components/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Show details", { selector: "summary" }));
    expect(screen.getByText("Check the prepared files", { selector: "strong" })).toBeInTheDocument();
    // The cause is also shown outside Details, with a next step, so a person
    // who never opens Details still learns why setup stopped.
    expect(screen.getByText("What stopped setup")).toBeInTheDocument();
    const failureMessages = screen.getAllByText(/Launcher descriptor path did not match the selected project root/);
    // Said once, in the callout, not again under Details.
    expect(failureMessages).toHaveLength(1);
    const failureMessage = failureMessages[failureMessages.length - 1];
    expect(failureMessage).toHaveTextContent("[REDACTED]");
    expect(new TextEncoder().encode(failureMessage.textContent ?? "").length).toBeLessThanOrEqual(2048);
    expect(screen.queryByText(recoverySecret)).not.toBeInTheDocument();
    expect(screen.queryByText(secondarySecret)).not.toBeInTheDocument();
    expect(screen.queryByText(quotedSecret)).not.toBeInTheDocument();
  });

  it("shows a distinct usage-limited state and preserves remote logout errors", async () => {
    enableTauriRuntime();
    const update = vi.fn();
    vi.mocked(logoutCodexResult).mockResolvedValue({ value: null, error: "remote logout failed; retry in Codex" });
    vi.mocked(readCodexAccount).mockResolvedValue({ available: true, authenticated: true, auth_mode: "chatgpt", usage_limited: true, email: "user@example.com" });
    render(<Welcome state={welcomeState({ available: true, authenticated: true, auth_mode: "chatgpt", usage_limited: true, email: "user@example.com" })} update={update} />);

    expect(screen.getByRole("status")).toHaveTextContent(/usage is currently limited/i);
    fireEvent.click(screen.getByRole("button", { name: /sign out/i }));

    await waitFor(() => expect(update).toHaveBeenCalledWith(expect.objectContaining({ transactionError: "remote logout failed; retry in Codex" })));
  });

  it("opens the returned login URL through the typed system-browser bridge", async () => {
    enableTauriRuntime();
    const update = vi.fn();
    const url = "https://auth.example/login?state=opaque";
    render(<Welcome state={welcomeState({ available: true, authenticated: false, auth_mode: "chatgpt", usage_limited: false, error: "signed out" }, { available: true, auth_url: url, device_code: false })} update={update} />);
    // The link is on the card with Copy link, for a browser that does not come up.
    expect(screen.getByRole("group", { name: "ChatGPT sign-in link" })).toHaveTextContent(url);
    expect(screen.getByRole("button", { name: "Copy link" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /open the chatgpt sign-in page/i }));

    await waitFor(() => expect(openCodexLoginUrlResult).toHaveBeenCalledWith(url));
    expect(update).toHaveBeenCalledWith({ transactionError: undefined });
  });

  it("clears a stale availability error as soon as a new sign-in attempt starts", async () => {
    enableTauriRuntime();
    const update = vi.fn();
    vi.mocked(startCodexLogin).mockResolvedValue({ available: true, device_code: false });
    render(<Welcome state={welcomeState({ available: false, authenticated: false, auth_mode: "none", usage_limited: false, error: "Codex is temporarily unavailable." })} update={update} />);

    fireEvent.click(screen.getByRole("button", { name: /sign in with chatgpt/i }));

    await waitFor(() => expect(startCodexLogin).toHaveBeenCalledWith("browser"));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      codexLoginPending: true,
      codexAccount: expect.objectContaining({ error: undefined }),
      transactionError: undefined,
    }));
  });

  it("exposes a cancellable pending sign-in state", async () => {
    enableTauriRuntime();
    const update = vi.fn();
    render(<Welcome state={{ ...welcomeState({ available: true, authenticated: false, auth_mode: "chatgpt", usage_limited: false }), codexLoginPending: true, codexLogin: { available: true, login_id: "login-1", device_code: false } }} update={update} />);
    fireEvent.click(screen.getByRole("button", { name: /cancel sign-in/i }));

    await waitFor(() => expect(cancelCodexLogin).toHaveBeenCalledWith("login-1"));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ codexLoginPending: false, transactionError: expect.stringMatching(/cancelled/i) }));
  });

  it("keeps an unprepared dry run from starting installation", async () => {
    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    nameTheMod();
    for (let index = 0; index < 7; index += 1) fireEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(screen.getByText("Unresolved conflicts")).toBeInTheDocument();
    expect(screen.getByText("Plan unavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /start installation/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /prepare changes/i })).toBeInTheDocument();
  });

  it("presents manifest-declared verification tools as simple setup checks", () => {
    render(<DryRun state={{
      aiProvider: "codex",
      gitBranch: "main",
      gitOnlineAction: "none",
      plan: {
        operations: [],
        conflicts: [],
        external_actions: [
          { id: "mcp", component_id: "mcp.hoi4_agent_tools", risk: "high", requires_approval: true },
          { id: "3d", component_id: "workflow.3d", risk: "high", requires_approval: true },
        ],
      },
    } as unknown as WizardState} update={vi.fn()} />);

    expect(screen.getByText("Setup checks", { selector: "summary" })).toBeInTheDocument();
    expect(screen.getByText("2 included")).toBeInTheDocument();
    expect(screen.queryByText(/high risk|approval required|external tools/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Setup checks", { selector: "summary" }));
    expect(screen.getByText("Check the installed AI tools")).toBeInTheDocument();
    expect(screen.getByText("Set up Blender and its HOI4 add-ons")).toBeInTheDocument();
  });

  it("lists a setup check one line each, in words", () => {
    render(<DryRun state={{
      aiProvider: "codex", gitBranch: "main", gitOnlineAction: "none",
      plan: { operations: [], conflicts: [], external_actions: [{ id: "mcp", component_id: "mcp.hoi4_agent_tools", command_source: "installed.", working_directory: "<project_root>", environment_names: [], expected_writes: [] }] },
    } as unknown as WizardState} update={vi.fn()} />);
    expect(screen.getByText("Folder: your mod folder")).toHaveClass("check-line");
    expect(screen.getByText("Command: installed.")).toHaveClass("check-line");
    expect(screen.queryByText(/Environment:/)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain("<project_root>");
  });

  it("says an address without https is wrong at the address field only", () => {
    window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, screen: "welcome", aiProvider: "custom", aiModel: "model", aiEndpoint: "http://127.0.0.1:9/v1", aiAccount: { available: true, authenticated: false, provider: "custom", model: "model", auth_mode: "unconfigured", usage_limited: false, error: "invalid input: remote AI provider endpoints must use HTTPS" } };
    render(<App />);
    expect(screen.getByText("The address must start with https://")).toBeInTheDocument();
    expect(screen.getByLabelText("Provider address")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Connect Other provider" })).toBeDisabled();
    expect(screen.queryByText(/invalid input/)).not.toBeInTheDocument();
    expect(screen.queryByText(/was not accepted/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Provider address"), { target: { value: "https://" } });
    expect(screen.queryByText("The address must start with https://")).not.toBeInTheDocument();
  });

  it("shows the real file plan only when the user opens it", () => {
    render(<DryRun state={{
      aiProvider: "codex",
      gitBranch: "main",
      gitOnlineAction: "none",
      plan: {
        operations: [
          { id: "agents", action: "create", destination: "AGENTS.md" },
          { id: "skill", action: "replace", destination: ".agents/skills/example/SKILL.md" },
        ],
        transaction: { directories: ["events"] },
        conflicts: [],
        external_actions: [],
      },
    } as unknown as WizardState} update={vi.fn()} />);

    const files = screen.getByText("Files and folders to install · 3", { selector: "summary" });
    expect(screen.queryByText("AGENTS.md")).not.toBeInTheDocument();
    const details = files.closest("details")!;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    expect(screen.getByText("AGENTS.md")).toBeInTheDocument();
    expect(screen.getByText(".agents/skills/example/SKILL.md")).toBeInTheDocument();
    expect(screen.getByText("events/")).toBeInTheDocument();
    expect(screen.getByText("Create folder")).toBeInTheDocument();
    expect(screen.queryByText("Open full file plan")).not.toBeInTheDocument();
  });

  it("keeps integration technical details collapsed by default", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    render(<Mcp state={{
      selectedComponents: ["mcp.hoi4_agent_tools"],
      manifestPreview: {
        components: [{
          id: "mcp.hoi4_agent_tools",
          category: "mcp",
          display_name: "HOI4 Agent Tools",
          description: "Project tools",
          platforms: ["windows"],
          required_tools: [],
          environment: [],
          capabilities: ["project.read"],
          validation: [],
        }],
      },
      meshSelected: false,
      meshKeyStatus: "missing",
    } as unknown as WizardState} />);

    // Technical requirements stay behind progressive disclosure, and list only what the component declares.
    expect(screen.getByText("Technical details", { selector: "summary" }).closest("details")).not.toHaveAttribute("open");
    expect(screen.getByText("project.read")).toBeInTheDocument();
    expect(screen.queryByText(/None declared/)).not.toBeInTheDocument();
  });

  it("shows dry-run preparation as busy and enables installation only after a plan succeeds", async () => {
    let finishPlan: ((result: { value: unknown }) => void) | undefined;
    vi.mocked(buildInstallationPlanResult).mockImplementation(() => new Promise((resolve) => { finishPlan = resolve as (result: { value: unknown }) => void; }));
    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    nameTheMod();
    for (let index = 0; index < 7; index += 1) fireEvent.click(screen.getByRole("button", { name: /next/i }));

    fireEvent.click(screen.getByRole("button", { name: "Prepare changes" }));
    expect(screen.getByRole("button", { name: "Preparing changes…" })).toBeDisabled();
    expect(screen.getByRole("status", { name: "Plan preparation status" })).toHaveTextContent("Preparing changes");
    expect(screen.getByRole("progressbar", { name: "Preparing changes" })).toHaveAttribute("aria-valuenow");
    expect(screen.getByRole("progressbar", { name: "Preparing changes" }).getAttribute("aria-valuetext")).toMatch(/% complete.*estimated time/i);
    expect(screen.getByRole("button", { name: /start installation/i })).toBeDisabled();

    await act(async () => finishPlan?.({ value: { operations: [], conflicts: [], generated_artifacts: [], external_actions: [] } }));
    await waitFor(() => expect(screen.getByRole("button", { name: /start installation/i })).toBeEnabled());
  });

  it("reports a missing tool without blocking installation, and lets the user check again", async () => {
    enableTauriRuntime();
    vi.mocked(checkInstallationRequirements).mockResolvedValueOnce([
      { id: "python.agent_tools_bootstrap", label: "Python for HOI4 Agent Tools", status: "missing", detail: "Python 3.9 or newer was not found. Install it from python.org, then choose Check again." },
    ]);
    window.__HOI4_DOCUMENTATION_STATE__ = {
      ...initialState,
      screen: "dry-run",
      aiProvider: "codex",
      plan: { plan_id: "tools-plan", operations: [], conflicts: [], generated_artifacts: [], external_actions: [], transaction: { directories: [] } } as never,
    };
    render(<App />);

    expect(await screen.findByText(/Python 3.9 or newer was not found/)).toBeInTheDocument();
    expect(screen.getByText("Missing")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /start installation/i })).toBeEnabled();
    expect(screen.getByRole("heading", { name: /Python for HOI4 Agent Tools is missing/ })).toBeInTheDocument();
    expect(screen.getByText("You can install now and add the missing tool later with Repair.")).toBeInTheDocument();

    vi.mocked(checkInstallationRequirements).mockResolvedValue([
      { id: "python.agent_tools_bootstrap", label: "Python for HOI4 Agent Tools", status: "ready", detail: "Python from python.org was found." },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /start installation/i })).toBeEnabled());
    expect(screen.getByText("Found")).toBeInTheDocument();
    // A found tool names what was found, so the user can see which copy and version is used.
    expect(screen.getByText("Python from python.org was found.")).toBeInTheDocument();
    expect(checkInstallationRequirements).toHaveBeenCalledTimes(2);
  });

  it("says an old Python is too old, names it, and asks for Check again once", async () => {
    enableTauriRuntime();
    vi.mocked(checkInstallationRequirements).mockResolvedValueOnce([
      { id: "python.agent_tools_bootstrap", label: "Python for HOI4 Agent Tools", status: "missing", detail: "Python 3.9 or newer was not found. C:\\Users\\Player\\AppData\\Local\\Programs\\Python\\Python38\\python.exe is older than Python 3.9. Install it from python.org, then choose Check again." },
      { id: "git.project", label: "Git", status: "missing", detail: "Git is not installed. Install it from git-scm.com, then choose Check again." },
    ]);
    window.__HOI4_DOCUMENTATION_STATE__ = {
      ...initialState,
      screen: "dry-run",
      aiProvider: "codex",
      plan: { plan_id: "old-python-plan", operations: [], conflicts: [], generated_artifacts: [], external_actions: [], transaction: { directories: [] } } as never,
    };
    render(<App />);

    expect(await screen.findByRole("heading", { name: /Python 3[.]8 is too old/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Python .* is missing/ })).not.toBeInTheDocument();
    expect(screen.getByText("Setup cannot start without it.")).toBeInTheDocument();
  });

  it("blocks installation while Git is missing and names it in plain words", async () => {
    enableTauriRuntime();
    vi.mocked(checkInstallationRequirements).mockResolvedValueOnce([
      { id: "git.project", label: "Git", status: "missing", detail: "Git is not installed. Install it from git-scm.com, then choose Check again. Or go back to Choose Git setup and pick Skip Git setup, which continues without it." },
    ]);
    window.__HOI4_DOCUMENTATION_STATE__ = {
      ...initialState,
      screen: "dry-run",
      aiProvider: "codex",
      plan: { plan_id: "git-plan", operations: [], conflicts: [], generated_artifacts: [], external_actions: [], transaction: { directories: [] } } as never,
    };
    render(<App />);

    expect(await screen.findByText(/Git is not installed/)).toBeInTheDocument();
    expect(screen.getByText("Missing")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /start installation/i })).toBeDisabled();
  });

  it("says a missing Node.js must be installed first, and does not call a Node.js that setup installs missing", async () => {
    enableTauriRuntime();
    const plan = { plan_id: "node-plan", operations: [], conflicts: [], generated_artifacts: [], external_actions: [], transaction: { directories: [] } } as never;
    vi.mocked(checkInstallationRequirements).mockResolvedValueOnce([
      { id: "node.hoi4_agent_tools", label: "Node.js for HOI4 Agent Tools", status: "missing", detail: "Node.js is not installed at /usr/bin/node." },
    ]);
    window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, screen: "dry-run", aiProvider: "codex", plan };
    const { unmount } = render(<App />);
    expect(await screen.findByText(/not installed at \/usr\/bin\/node/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Node.js for HOI4 Agent Tools is missing/ })).toBeInTheDocument();
    expect(screen.getByText("Install Node.js for HOI4 Agent Tools to continue, or go Back and turn off HOI4 Agent Tools.")).toBeInTheDocument();
    unmount();

    vi.mocked(checkInstallationRequirements).mockResolvedValueOnce([
      { id: "node.hoi4_agent_tools", label: "Node.js for HOI4 Agent Tools", status: "installs", detail: "Setup installs the official Node.js 24 LTS for your Windows user." },
    ]);
    window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, screen: "dry-run", aiProvider: "codex", plan };
    render(<App />);
    expect(await screen.findByText("Setup installs it")).toBeInTheDocument();
    expect(screen.getByText("Your mod's tools need Node.js. It is missing here, so Setup installs it for you.")).toBeInTheDocument();
  });

  it("installs missing programs before anything else, and after a refusal offers to try again with nothing changed", async () => {
    enableTauriRuntime();
    vi.mocked(checkInstallationRequirements).mockResolvedValue([
      { id: "git.project", label: "Git", status: "installs", detail: "Setup installs Git 2 from gitforwindows.org." },
      { id: "python.agent_tools_bootstrap", label: "Python for HOI4 Agent Tools", status: "installs", detail: "Setup installs Python 3 from python.org." },
    ]);
    vi.mocked(installMissingTools).mockResolvedValueOnce("Git and Python could not be installed: the installation of Git 2 was cancelled. Nothing in your mod was changed. Try again.");
    vi.mocked(readDiagnostics).mockResolvedValue(null as never);
    vi.mocked(approveInstallation).mockClear();
    window.__HOI4_DOCUMENTATION_STATE__ = {
      ...initialState, screen: "dry-run", aiProvider: "codex",
      plan: { plan_id: "programs-plan", operations: [], conflicts: [], generated_artifacts: [], external_actions: [], transaction: { directories: [] } } as never,
    };
    render(<App />);
    expect(await screen.findByText("Your mod's tools need Git and Python. They are missing here, so Setup installs them for you.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /start installation/i }));
    expect((await screen.findAllByText(/Nothing in your mod was changed\. Try again\./)).length).toBeGreaterThan(0);
    expect(await screen.findByRole("heading", { name: /Git is missing$/ })).toBeInTheDocument();
    expect(approveInstallation).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /start installation/i })).toBeEnabled();
    vi.mocked(installMissingTools).mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole("button", { name: /start installation/i }));
    await waitFor(() => expect(approveInstallation).toHaveBeenCalledWith("programs-plan"));
  });

  it("finishes the look for missing programs itself when Start installation is clicked before it ended", async () => {
    enableTauriRuntime();
    // The review's own look never answers in this test, the one of the click does.
    vi.mocked(checkInstallationRequirements).mockReset();
    vi.mocked(checkInstallationRequirements)
      .mockReturnValueOnce(new Promise(() => {}))
      .mockResolvedValue([{ id: "git.project", label: "Git", status: "installs", detail: "Setup installs Git 2 from gitforwindows.org." }]);
    vi.mocked(installMissingTools).mockReset().mockResolvedValue(undefined);
    vi.mocked(approveInstallation).mockClear();
    window.__HOI4_DOCUMENTATION_STATE__ = {
      ...initialState, screen: "dry-run", aiProvider: "codex",
      plan: { plan_id: "early-plan", operations: [], conflicts: [], generated_artifacts: [], external_actions: [], transaction: { directories: [] } } as never,
    };
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /start installation/i }));
    await waitFor(() => expect(approveInstallation).toHaveBeenCalledWith("early-plan"));
    expect(installMissingTools).toHaveBeenCalledWith("early-plan", expect.any(Function));
    expect(vi.mocked(installMissingTools).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(approveInstallation).mock.invocationCallOrder[0]);
  });

  it.each([
    ["Linux", "Mozilla/5.0 (X11; Linux x86_64)"],
    ["Windows", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"],
  ])("sends a %s user to the Node.js source that the app accepts", async (platform, agent) => {
    enableTauriRuntime();
    const userAgent = vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(agent);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const plan = { plan_id: "node-plan", operations: [], conflicts: [], generated_artifacts: [], external_actions: [], transaction: { directories: [] } } as never;
    vi.mocked(checkInstallationRequirements).mockResolvedValueOnce([
      { id: "node.hoi4_agent_tools", label: "Node.js for HOI4 Agent Tools", status: "missing", detail: "HOI4 Agent Tools needs Node.js 24, and none is installed at /usr/bin/node." },
    ]);
    window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, screen: "dry-run", aiProvider: "codex", plan };
    render(<App />);
    expect(await screen.findByRole("heading", { name: /Node.js for HOI4 Agent Tools is missing/ })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Check again" })).toHaveLength(1);
    if (platform === "Linux") {
      expect(screen.getByRole("link", { name: /NodeSource guide/ })).toHaveAttribute("href", "https://github.com/nodesource/distributions");
      expect(screen.queryByRole("link", { name: /Download Node.js/ })).not.toBeInTheDocument();
      expect(screen.getByText("On Ubuntu or Debian, run this in a terminal:")).toBeInTheDocument();
      expect(screen.queryByText(/choose Check again/)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Copy the command" }));
      await waitFor(() => expect(writeText).toHaveBeenCalledWith("sudo apt-get install -y curl && curl -fsSL https://deb.nodesource.com/setup_24.x -o nodesource_setup.sh && sudo -E bash nodesource_setup.sh && sudo apt-get install -y nodejs"));
    } else {
      expect(screen.getByRole("link", { name: /Download Node.js/ })).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /NodeSource guide/ })).not.toBeInTheDocument();
    }
    userAgent.mockRestore();
  });

  it("opens recovery instead of starting a second transaction for the same project", async () => {
    vi.mocked(buildInstallationPlanResult).mockResolvedValue({
      value: { plan_id: "new-plan", operations: [], conflicts: [], generated_artifacts: [], external_actions: [] } as never,
    });
    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    nameTheMod();
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\mods\\cold_war_curtain" } });
    for (let index = 0; index < 6; index += 1) fireEvent.click(screen.getByRole("button", { name: /next/i }));
    fireEvent.click(screen.getByRole("button", { name: "Prepare changes" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /start installation/i })).toBeEnabled());

    vi.mocked(findInterruptedTransaction).mockResolvedValue({
      transaction_id: "6a26d121-5bdc-4d0a-9d2f-6e3168ca7528",
      state: "staging",
      last_checkpoint: "stage-file-op-00068",
      recovery: {
        resume_allowed: true,
        rollback_allowed: true,
        discard_staging_allowed: true,
        project_apply_started: false,
        recommended_action: "resume",
      },
    } as never);
    vi.mocked(approveInstallation).mockClear();
    vi.mocked(applyInstallationResult).mockClear();
    fireEvent.click(screen.getByRole("button", { name: /start installation/i }));

    expect(await screen.findByRole("heading", { name: "Installation was interrupted" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /continue setup/i }).find((button) => button.classList.contains("primary"))).toBeEnabled();
    expect(approveInstallation).not.toHaveBeenCalled();
    expect(applyInstallationResult).not.toHaveBeenCalled();
  });

  it("stays on installation progress while the reviewed transaction is running", async () => {
    let finishInstallation: ((result: { value: unknown }) => void) | undefined;
    vi.mocked(buildInstallationPlanResult).mockResolvedValue({
      value: { plan_id: "active-plan", operations: [], conflicts: [], generated_artifacts: [], external_actions: [] } as never,
    });
    vi.mocked(applyInstallationResult).mockImplementation(() => new Promise((resolve) => {
      finishInstallation = resolve as (result: { value: unknown }) => void;
    }));
    vi.mocked(readTransactionJournal).mockResolvedValue({
      transaction_id: "active-plan",
      state: "staging",
      last_checkpoint: "stage-file-op-2",
      stages: [
        "preflight", "repository source resolution", "selective download", "checksum verification", "dry-run review", "backup",
      ].map((id) => ({ id, status: "complete" })).concat([
        { id: "staging", status: "active" },
        { id: "validation", status: "pending" },
        { id: "apply", status: "pending" },
        { id: "post-install checks", status: "pending" },
        { id: "readiness report", status: "pending" },
        { id: "rollback record", status: "pending" },
      ]),
      operations: [
        { id: "op-1", status: "staged" },
        { id: "op-2", status: "staged" },
        { id: "op-3", status: "pending" },
        { id: "op-4", status: "pending" },
      ],
      recovery: { resume_allowed: true, rollback_allowed: false, discard_staging_allowed: true, project_apply_started: false, recommended_action: "resume" },
    } as never);
    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    nameTheMod();
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\mods\\active" } });
    for (let index = 0; index < 6; index += 1) fireEvent.click(screen.getByRole("button", { name: /next/i }));
    fireEvent.click(screen.getByRole("button", { name: "Prepare changes" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /start installation/i })).toBeEnabled());

    fireEvent.click(screen.getByRole("button", { name: /start installation/i }));

    expect(await screen.findByRole("heading", { name: "Installing components" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Installation was interrupted" })).not.toBeInTheDocument();
    expect(await screen.findByText("2 of 4 files")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Installation progress" }).getAttribute("aria-valuetext")).toContain("2 of 4 files");
    // Four steps in all, so the running one is always in view.
    const rows = Array.from(document.querySelectorAll<HTMLElement>(".timeline-row"));
    expect(rows.map((row) => row.querySelector("strong")?.textContent)).toEqual(["Download", "Check", "Install", "Test"]);
    const running = rows[1];
    expect(running).toHaveClass("active");
    // The running step says what it does and counts its files; finished and waiting steps carry no percentages.
    expect(within(running).getByText("Prepare the setup")).toBeInTheDocument();
    expect(within(running).getByText("2 of 4")).toBeInTheDocument();
    expect(within(running).getByRole("progressbar", { name: "Check progress" })).toHaveAttribute("aria-valuenow", "50");
    expect(within(rows[0]).queryByText("100%")).not.toBeInTheDocument();
    expect(within(rows[2]).queryByText("0%")).not.toBeInTheDocument();
    expect(screen.getByText(/You can leave this window open and do something else\./)).toBeInTheDocument();
    expect(screen.queryByText("Calculating time remaining")).not.toBeInTheDocument();

    await act(async () => finishInstallation?.({
      value: {
        transaction_id: "active-plan",
        state: "completed",
        last_checkpoint: "completed",
        stages: [],
        recovery: { resume_allowed: false, rollback_allowed: true, discard_staging_allowed: false, project_apply_started: true, recommended_action: "none" },
      },
    }));
    // Setup goes on to the checks by itself: there is no Continue to press.
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Installing components" })).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Continue" })).not.toBeInTheDocument();
  });

  it("prepares the development tools after an apply only when the plan carries that step", async () => {
    const completed = {
      transaction_id: "tools-plan",
      state: "completed",
      last_checkpoint: "completed",
      stages: [],
      recovery: { resume_allowed: false, rollback_allowed: true, discard_staging_allowed: false, project_apply_started: true, recommended_action: "none" },
    };
    for (const withStep of [false, true]) {
      vi.mocked(runAgentSetupResult).mockClear();
      vi.mocked(buildInstallationPlanResult).mockResolvedValue({
        value: {
          plan_id: "tools-plan", operations: [], conflicts: [], generated_artifacts: [],
          external_actions: withStep ? [{ id: "external.agent_setup.run", component_id: "runtime.agent_sync" }] : [],
        } as never,
      });
      vi.mocked(applyInstallationResult).mockResolvedValue({ value: completed as never });
      vi.mocked(runAgentSetupResult).mockResolvedValue({ value: { state: "ready", detail: "" } });
      await renderAuthenticatedApp();
      fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
      fireEvent.click(screen.getByRole("button", { name: /continue/i }));
      nameTheMod();
      fireEvent.click(screen.getByRole("button", { name: /next/i }));
      fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\mods\tools" } });
      for (let index = 0; index < 6; index += 1) fireEvent.click(screen.getByRole("button", { name: /next/i }));
      fireEvent.click(screen.getByRole("button", { name: "Prepare changes" }));
      await waitFor(() => expect(screen.getByRole("button", { name: /start installation/i })).toBeEnabled());
      fireEvent.click(screen.getByRole("button", { name: /start installation/i }));
      await waitFor(() => expect(applyInstallationResult).toHaveBeenCalled());
      await waitFor(() => expect(runAgentSetupResult).toHaveBeenCalledTimes(withStep ? 1 : 0));
      if (withStep) expect(runAgentSetupResult).toHaveBeenCalledWith("tools-plan", "C:\mods\tools");
      cleanup();
      vi.mocked(applyInstallationResult).mockClear();
    }
  });

  it("redacts raw installation command errors before displaying them", async () => {
    const secretName = ["client", "secret"].join("_");
    const secretValue = ["synthetic", "installation", "credential"].join("-");
    vi.mocked(buildInstallationPlanResult).mockResolvedValue({
      value: { plan_id: "failing-plan", operations: [], conflicts: [], generated_artifacts: [], external_actions: [] } as never,
    });
    vi.mocked(applyInstallationResult).mockResolvedValue({
      value: null,
      error: `provider failed; {"${secretName}":"${secretValue}"}`,
    });
    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    nameTheMod();
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\mods\\failing" } });
    for (let index = 0; index < 6; index += 1) fireEvent.click(screen.getByRole("button", { name: /next/i }));
    fireEvent.click(screen.getByRole("button", { name: "Prepare changes" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /start installation/i })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /start installation/i }));

    const error = await screen.findByText(/Installation could not start:/);
    expect(error).toHaveTextContent("[REDACTED]");
    expect(screen.queryByText(secretValue)).not.toBeInTheDocument();
  });

  it("starts the agent on Linux like on the other systems, and shows the manual command when no terminal opens", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("X11; Linux x86_64");
    vi.mocked(openInCodingEnvironment).mockResolvedValue({ opened: false, message: "A terminal window could not be opened. Open a terminal in the mod folder and run: codex" });
    render(<Ready state={readyState()} update={vi.fn()} onMaintenance={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Open in Codex/i }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("run: codex"));
    expect(screen.queryByText("Codex opened successfully.")).not.toBeInTheDocument();
  });

  it("announces a manual project-opening path when Codex has no verified opener", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    vi.mocked(openInCodingEnvironment).mockResolvedValue({
      opened: false,
      message: "No verified Codex opener was found. Open this folder manually: C:\\mods\\cold-war-curtain",
    });
    render(<Ready state={readyState()} update={vi.fn()} onMaintenance={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /open in codex/i }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/open this folder manually/i));
    expect(screen.getByRole("status")).toHaveTextContent(/cold-war-curtain/i);
  });

  it("shows immediate and completed feedback while opening Codex", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    let finishOpen: ((result: { opened: boolean; message: string }) => void) | undefined;
    vi.mocked(openInCodingEnvironment).mockReturnValue(new Promise((resolve) => { finishOpen = resolve; }));
    render(<Ready state={readyState()} update={vi.fn()} onMaintenance={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /open in codex/i }));
    expect(screen.getByRole("button", { name: /opening codex/i })).toBeDisabled();

    await act(async () => finishOpen?.({ opened: true, message: "Codex was launched." }));
    expect(screen.getByRole("button", { name: /codex opened/i })).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("Codex opened successfully.");
  });

  it("opens the project in Claude Code when it is the primary environment", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    vi.mocked(openInCodingEnvironment).mockResolvedValue({ opened: true, message: "Claude Code started." });
    render(<Ready state={{ ...readyState(), primaryCodingEnvironment: "claude_code", readiness: { openInCodex: false, coreReady: true, blockingCheckIds: [], checks: [] } } as unknown as WizardState} update={vi.fn()} onMaintenance={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /open in claude code/i }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Claude Code opened successfully."));
    expect(vi.mocked(openInCodingEnvironment)).toHaveBeenCalledWith("C:\\mods\\cold-war-curtain", "claude_code");
    expect(screen.queryByText("Install the Codex configuration component to enable this action.")).not.toBeInTheDocument();
  });

  it("ends on one Ready screen with Close and no Finish page", () => {
    window.__HOI4_DOCUMENTATION_STATE__ = {
      ...initialState,
      ...readyState(),
      screen: "ready",
    };
    render(<App />);

    // Distinct headings: the step is "Ready" in the rail and the eyebrow, the title says setup is done and the hero names the next action.
    expect(screen.getByRole("heading", { name: "Setup complete", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Start building / })).toBeInTheDocument();
    expect(screen.queryAllByRole("heading").filter((heading) => /\bready\b/i.test(heading.textContent ?? ""))).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Finish" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close" })).toHaveClass("secondary");
    expect(screen.getByLabelText("Setup phases").querySelector('[aria-current="step"]')).toHaveTextContent("Ready");
  });

  it("does not offer an MCP health action when the verified route is unavailable", () => {
    render(<Ready state={{
      ...readyState(),
      selectedComponents: ["mcp.hoi4_agent_tools"],
      readiness: {
        openInCodex: false,
        coreReady: true,
        blockingCheckIds: [],
        checks: [{ id: "mcp.hoi4", status: "planned_unavailable", blocking: false }],
      },
    } as unknown as WizardState} update={vi.fn()} onMaintenance={vi.fn()} />);

    expect(screen.queryByRole("button", { name: /run source-declared MCP check/i })).not.toBeInTheDocument();
    expect(screen.getByText("Optional")).toBeInTheDocument();
  });

  it("names why the tools are blocked in Readiness details, so a missing Python points to Repair", () => {
    const message = "Python is unavailable for the source-declared MCP bootstrap. Install Python from python.org, then choose Repair to finish HOI4 Agent Tools.";
    render(<Ready state={{
      ...readyState(),
      selectedComponents: ["mcp.hoi4_agent_tools"],
      readiness: {
        openInCodex: false,
        coreReady: false,
        blockingCheckIds: ["mcp.hoi4"],
        checks: [
          { id: "mcp.hoi4", label: "HOI4 Agent Tools", status: "block", blocking: true, message },
          { id: "git.project", label: "Git", status: "pass", blocking: false, message: "Git is reported as selected, preserved, or intentionally skipped." },
        ],
      },
    } as unknown as WizardState} update={vi.fn()} onMaintenance={vi.fn()} />);

    expect(screen.getByRole("heading", { name: /needs review/ })).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
    // A passing row keeps its description out of the details.
    expect(screen.queryByText(/intentionally skipped/)).not.toBeInTheDocument();
  });

  it("keeps recovery actions out of the completed readiness screen", () => {
    const state = {
      ...readyState(),
      readiness: { openInCodex: false, blockingCheckIds: ["installation.rollback"], checks: [] },
      transaction: { transaction_kind: "installation", state: "rolled_back", rollback_transaction_id: "rollback-1" },
    } as unknown as WizardState;

    render(<Ready state={state} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /restore rolled-back state/i })).not.toBeInTheDocument();
  });

  it("keeps manifest dependencies and file evidence behind the component disclosure", async () => {
    const manifest = {
      schema_version: "1.0.0",
      manifest_id: "example",
      source: { repository: "hoopsmc/Agentic-HOI4-Modding", mode: "latest", resolved_revision: "a".repeat(40), manifest_sha256: "b".repeat(64), manifest_origin: "remote" },
      repository: { provider: "github", owner: "hoopsmc", name: "Agentic-HOI4-Modding", default_branch: "main" },
      components: [{ id: "core.skills", display_name: "Skills", description: "Workflow skills", category: "skill", optional: false, platforms: ["all"], source: { kind: "tree", path: ".agents/skills" }, destination: { path: ".agents/skills/", ownership: "managed" }, dependencies: ["core.agents"], required_tools: [], environment: [], expected_files: [{ path: ".agents/skills/example/SKILL.md", sha256: "c".repeat(64), size: 1 }], capabilities: [], validation: [], update: { strategy: "replace_if_unmodified", remove_obsolete: true, preserve_local_additions: true } }],
    } as unknown as SourceManifestPreview;
    vi.mocked(previewSourceManifestResult).mockResolvedValue({ value: manifest });

    render(<Components state={{ sourceMode: "latest", pinnedRef: "", selectedComponents: [] } as unknown as WizardState} update={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("1 file · destination: .agents/skills/")).toBeInTheDocument());
    expect(screen.getByText("Dependencies and file list")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Dependencies and file list"));
    expect(screen.getByText("Requires core.agents")).toBeInTheDocument();
    expect(screen.getByText("1 file · destination: .agents/skills/")).toBeInTheDocument();
    expect(screen.getByText(".agents/skills/example/SKILL.md")).toBeInTheDocument();
  });
});


describe("live testing selection", () => {
  it("offers Off and HOI4 Live Tools only, and blocks Live Tools on Linux", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (X11; Linux x86_64)");
    window.history.replaceState({}, "", "/?screenshot=live-testing");
    const state = documentationFixture(initialState)!;
    render(<LiveTestingSetup state={state} update={vi.fn()} />);
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.getByRole("radio", { name: /^None|^Off/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /^HOI4 Live/ })).toBeDisabled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    // The accelerator stays hidden until a verified release is pinned.
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });
  it("offers HOI4 Live Tools on Linux when a package without a catalog has it for Linux", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (X11; Linux x86_64)");
    window.history.replaceState({}, "", "/?screenshot=live-testing");
    const fixture = documentationFixture(initialState)!;
    const package_ = (platforms: Array<"windows" | "macos" | "linux">) => ({ ...fixture, manifestPreview: { ...fixture.manifestPreview!, live_testing: undefined,
      components: [...fixture.manifestPreview!.components.filter((item) => item.id !== "workflow.live_tools"), { ...fixture.manifestPreview!.components[0], id: "workflow.live_tools", platforms }] } });
    const { rerender } = render(<LiveTestingSetup state={package_(["windows", "macos"])} update={vi.fn()} />);
    expect(screen.getByRole("radio", { name: /^HOI4 Live/ })).toBeDisabled();
    rerender(<LiveTestingSetup state={package_(["windows", "macos", "linux"])} update={vi.fn()} />);
    expect(screen.getByRole("radio", { name: /^HOI4 Live/ })).toBeEnabled();
    expect(screen.getByRole("radio", { name: /^HOI4 Live/ })).toHaveAccessibleName(/Reads the running game/);
  });
  it("hides the engine accelerator and every experimental label while no release is pinned", () => {
    for (const agent of ["Windows NT 10.0", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)", "Mozilla/5.0 (X11; Linux x86_64)"]) {
      vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent);
      window.history.replaceState({}, "", "/?screenshot=live-testing");
      const state = documentationFixture(initialState)!;
      const { unmount } = render(<LiveTestingSetup state={state} update={vi.fn()} />);
      expect(screen.queryByText(/Engine Accelerator/)).not.toBeInTheDocument();
      expect(screen.queryByText(/experimental|not (?:fully|thoroughly) tested/i)).not.toBeInTheDocument();
      unmount();
    }
  });
  it("lets a pinned accelerator be chosen on Windows only", () => {
    const pinned = { available: true, reason: "", version: "0.1.0", installed_version: null, in_game: false, needs_repair: false, game: null };
    expect(acceleratorChoice(pinned, "windows").selectable).toBe(true);
    expect(acceleratorChoice(null, "windows")).toEqual({ selectable: false, notice: "Not available yet for Windows" });
    expect(acceleratorChoice({ ...pinned, available: false, reason: "Not available yet for macOS" }, "macos").notice).toBe("Not available yet for macOS");
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    window.history.replaceState({}, "", "/?screenshot=live-testing");
    const update = vi.fn();
    render(<AcceleratorEntry state={documentationFixture(initialState)!} update={update} statusOverride={pinned} />);
    const box = screen.getByRole("switch", { name: /Engine Accelerator/ });
    expect(box).toBeEnabled();
    fireEvent.click(box);
    expect(update.mock.calls[0][0].acceleratorSelected).toBe(true);
    // The same warnings as the extender: other players, saves, the open beta.
    cleanup();
    const game = { fit: "older" as const, installed: "1.20.2.1", made_for: "1.20.3", open_beta: true };
    render(<AcceleratorEntry state={documentationFixture(initialState)!} update={update} statusOverride={{ ...pinned, game }} />);
    const card = screen.getByRole("region", { name: /Engine Accelerator/ }).textContent;
    for (const text of ["before you play with others", "back up your saves", "works only with the open beta of 1.20.3 and does nothing in your game"]) expect(card).toContain(text);
  });
  it("installs, updates, repairs, switches and removes the accelerator under Update and repair", () => {
    const status = { available: true, reason: "", version: "0.2.0" as string | null, installed_version: null as string | null, in_game: false, needs_repair: false, game: null };
    window.history.replaceState({}, "", "/?screenshot=live-testing");
    const state = documentationFixture(initialState)!;
    const show = (change: Partial<typeof status>) => <AcceleratorEntry state={state} update={vi.fn()} direct statusOverride={{ ...status, ...change }} />;
    const buttons = () => within(screen.getByRole("region", { name: /Engine Accelerator/ })).getAllByRole("button").map((button) => button.textContent);
    const { rerender } = render(show({}));
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(buttons()).toEqual(["Install the accelerator"]);
    rerender(show({ installed_version: "0.1.0", in_game: true }));
    expect(buttons()).toEqual(["Update the accelerator to 0.2.0", "Switch it off", "Remove the accelerator"]);
    rerender(show({ installed_version: "0.2.0", in_game: true, needs_repair: true }));
    expect(buttons()).toEqual(["Repair the accelerator", "Remove the accelerator"]);
    rerender(show({ installed_version: "0.2.0" }));
    expect(buttons()).toEqual(["Switch it on", "Remove the accelerator"]);
    // An app without a pinned release still lets go of what an earlier one installed.
    rerender(show({ available: false, version: null, installed_version: "0.2.0", in_game: true }));
    expect(buttons()).toEqual(["Switch it off", "Remove the accelerator"]);
  });
  it("says that a part is not active when the installed game is not the one it is made for", () => {
    window.history.replaceState({}, "", "/?screenshot=live-testing");
    const state = documentationFixture(initialState)!;
    const status: AcceleratorStatus = { available: true, reason: "", version: "0.1.0", installed_version: "0.1.0", in_game: true, needs_repair: false, game: { fit: "fits", installed: "1.20.3", made_for: "1.20.3", open_beta: true } };
    const game = (fit: "newer" | "older" | "other_build", installed: string | null) => ({ fit, installed, made_for: "1.20.3", open_beta: true });
    const show = (change: Partial<AcceleratorStatus>) => <ExtenderEntry state={state} update={vi.fn()} direct statusOverride={{ ...status, ...change }} />;
    const card = () => screen.getByRole("region", { name: /Script Extender/ }).textContent;
    const { rerender } = render(show({}));
    expect(card()).toContain("Version 0.1.0 is installed.");
    rerender(show({ game: game("newer", "1.20.4") }));
    expect(card()).toContain("Version 0.1.0 is installed, but not active: your game version (1.20.4) is newer than 1.20.3. An update comes with a new version of Setup.");
    rerender(show({ game: game("newer", "1.20.4"), version: "0.1.1" }));
    expect(card()).toContain("newer than 1.20.3. Update it here.");
    expect(screen.getByRole("button", { name: "Update the extender to 0.1.1" })).toBeInTheDocument();
    rerender(show({ game: game("other_build", "1.20.3") }));
    expect(card()).toContain("but not active: your game is another build of version 1.20.3.");
    // Before the installation, for a player who is not in the open beta.
    rerender(show({ installed_version: null, in_game: false, game: game("older", "1.20.2.1") }));
    expect(card()).toContain("Does not work with your game now: your game version (1.20.2.1) is older. This part works only with the open beta of 1.20.3 and does nothing in your game.");
  });
  it("offers the script extender only with a pinned release, one tick for its file and the kit's part, and never together with the accelerator", () => {
    window.history.replaceState({}, "", "/?screenshot=live-testing");
    const state = documentationFixture(initialState)!;
    const status = { available: false, reason: "", version: null, installed_version: null, in_game: false, needs_repair: false, game: null };
    const update = vi.fn();
    const { container, rerender } = render(<ExtenderEntry state={state} update={update} statusOverride={status} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ExtenderEntry state={state} update={update} statusOverride={{ ...status, available: true, version: "0.1.0" }} />);
    const box = screen.getByRole("switch", { name: /Script Extender \(experimental\)/ });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    expect(update.mock.calls[0][0]).toMatchObject({ extenderSelected: true, acceleratorSelected: false });
    // Without a kit part in the source the tick is the file alone.
    expect(update.mock.calls[0][0].selectedComponents).not.toContain(EXTENDER_COMPONENT);
    const part = { ...state.manifestPreview!.components[0], id: EXTENDER_COMPONENT, optional: true, supported_platforms: ["all"] };
    const offered = { ...state, manifestPreview: { ...state.manifestPreview!, components: [...state.manifestPreview!.components, part] } } as WizardState;
    const ticked = { ...offered, ...extenderChoice(offered, true) };
    expect(ticked.selectedComponents).toContain(EXTENDER_COMPONENT);
    const unticked = { ...ticked, ...extenderChoice(ticked, false) };
    expect(unticked.selectedComponents).not.toContain(EXTENDER_COMPONENT);
    expect(extenderWanted(unticked)).toBe(false);
    // A mod that has the part keeps the tick without a new choice.
    expect(extenderWanted({ selectedComponents: [EXTENDER_COMPONENT] })).toBe(true);
    const chosen = vi.fn();
    cleanup();
    render(<AcceleratorEntry state={ticked} update={chosen} statusOverride={{ ...status, available: true, version: "0.1.0" }} />);
    fireEvent.click(screen.getByRole("switch", { name: /Engine Accelerator/ }));
    expect(chosen.mock.calls[0][0]).toMatchObject({ acceleratorSelected: true, extenderSelected: false });
  });
  it("shows a suggested prefix that the user types in capitals in small letters", () => {
    window.history.replaceState({}, "", "/?screenshot=identity");
    const pick = vi.fn().mockResolvedValue(null);
    render(<Identity state={documentationFixture(initialState)!} update={vi.fn()} updateIdentity={vi.fn()} onPickProjectFolder={pick} onPickLauncherFolder={pick} onConfirmAnalysis={vi.fn()} />);
    const prefix = document.getElementById("proposal-script_prefix") as HTMLInputElement;
    fireEvent.change(prefix, { target: { value: "BYN" } });
    expect(prefix).toHaveValue("byn");
  });
  it("forgets a tick for the game folder when another mod starts", () => {
    window.history.replaceState({}, "", "/?screenshot=live-testing");
    const update = vi.fn();
    render(<Welcome state={{ ...documentationFixture(initialState)!, extenderSelected: true, extenderMessage: "in your game folder" }} update={update} />);
    fireEvent.click(screen.getByRole("button", { name: "Manage an existing project" }));
    expect(update.mock.calls.at(-1)![0]).toMatchObject({ mode: "existing", extenderSelected: undefined, extenderMessage: undefined });
    expect(update.mock.calls.at(-1)![0]).toHaveProperty("extenderSelected");
  });
  it("starts off and selecting HOI4 Live Tools selects its components", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    window.history.replaceState({}, "", "/?screenshot=live-testing");
    const state = documentationFixture(initialState)!;
    const update = vi.fn();
    render(<LiveTestingSetup state={state} update={update} />);
    expect(screen.getByRole("radio", { name: /^None|^Off/ })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: /^HOI4 Live/ }));
    expect(update.mock.calls[0][0].liveTesting).toEqual({ provider: "hoi4_live_tools" });
    expect(update.mock.calls[0][0].selectedComponents).toEqual(expect.arrayContaining(["workflow.live_testing", "workflow.live_tools"]));
  });
  it("clears the workflow when switched off", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    window.history.replaceState({}, "", "/?screenshot=live-testing");
    const state = { ...documentationFixture(initialState)!, liveTesting: { provider: "hoi4_live_tools" }, selectedComponents: ["core.agents", "workflow.live_testing", "workflow.live_tools"] };
    const update = vi.fn();
    render(<LiveTestingSetup state={state} update={update} />);
    expect(screen.getByRole("radio", { name: /^HOI4 Live/ })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: /^None|^Off/ }));
    expect(update.mock.calls[0][0].liveTesting.provider).toBe("none");
    expect(update.mock.calls[0][0].selectedComponents).toEqual(["core.agents"]);
  });
  it("reads a project that recorded the retired option as off", () => {
    expect(offeredLiveTesting({ provider: RETIRED_LIVE_PROVIDER, ...RETIRED_LIVE_KEYS } as never)).toEqual({ provider: "none" });
    expect(offeredLiveTesting({ provider: "hoi4_live_tools" })).toEqual({ provider: "hoi4_live_tools" });
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    window.history.replaceState({}, "", "/?screenshot=live-testing");
    const state = { ...documentationFixture(initialState)!, liveTesting: { provider: RETIRED_LIVE_PROVIDER } };
    render(<LiveTestingSetup state={state} update={vi.fn()} />);
    expect(screen.getByRole("radio", { name: /^None|^Off/ })).toBeChecked();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  });
  it("keeps a failed live runtime installation as a to-do", () => {
    const state: WizardState = {
      ...initialState,
      selectedComponents: ["workflow.live_testing", "workflow.live_tools"],
      liveTesting: { provider: "hoi4_live_tools" },
      readiness: {
        coreReady: true,
        openInCodex: false,
        blockingCheckIds: [],
        checks: [{ id: "workflow.live_testing", label: "Live testing", status: "warn", blocking: false, message: "Runtime installation failed." }],
      } as NonNullable<WizardState["readiness"]>,
    };
    render(<Ready state={state} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.getByText("To-do", { exact: true })).toBeInTheDocument();
    expect(screen.queryByText("Configured", { exact: true })).not.toBeInTheDocument();
  });
});

function contextDocument(id: string, name: string, overrides: Partial<ContextDocument> = {}): ContextDocument {
  const index = id.replace(/\D/g, "");
  return { id, name, size: 2048, reference: `context-${index}`, evidence_path: `@context/${index}-${name}`, excerpt: `Notes from ${name}`, excerpt_sha256: index.repeat(64).slice(0, 64), truncated: false, redacted: false, copyable: true, ...overrides };
}

function contextImage(id: string, name: string): ContextImage {
  const mediaType = name.endsWith(".png") ? "image/png" : "image/jpeg";
  return { id, name, size: 4096, media_type: mediaType, data_url: `data:${mediaType};base64,${id}` };
}

let observedContextState: WizardState | undefined;

function ControlledContext({ initial, resetAnalysisOnChange = false }: { initial: WizardState; resetAnalysisOnChange?: boolean }) {
  const [state, setState] = useState<WizardState>(initial);
  observedContextState = state;
  return <ContextAttachments state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} resetAnalysisOnChange={resetAnalysisOnChange} />;
}

function openContextDisclosure() {
  const summary = screen.getByText("Add context (optional)");
  const details = summary.closest("details") as HTMLDetailsElement;
  if (!details.open) fireEvent.click(summary);
  if (!details.open) details.open = true;
}

describe("optional setup context", () => {
  beforeEach(() => {
    observedContextState = undefined;
    vi.mocked(forgetContextAttachment).mockResolvedValue(true);
    vi.mocked(renderReferenceJpeg).mockResolvedValue("UkVGRVJFTkNF");
    vi.mocked(renderCoverPng).mockResolvedValue("VEhVTUI=");
  });

  it("adds documents with context on and copies off, explains uncopyable files, and removes them", async () => {
    vi.mocked(pickContextDocuments).mockResolvedValue({ value: { added: [contextDocument("doc-1", "pitch.md"), contextDocument("doc-2", "notes.md", { copyable: false, truncated: true, redacted: true })], refused: [], cancelled: false } });
    render(<ControlledContext initial={{ ...initialState, plan: { plan_id: "stale-plan" } as unknown as InstallationPlan }} />);
    openContextDisclosure();

    fireEvent.click(screen.getByRole("button", { name: "Add documents…" }));
    const pitch = (await screen.findByText("pitch.md")).closest("li") as HTMLElement;
    expect(within(pitch).getByRole("checkbox", { name: "Use as context" })).toBeChecked();
    expect(within(pitch).getByRole("checkbox", { name: "Keep a copy in docs/reference" })).not.toBeChecked();
    expect(within(pitch).getByRole("checkbox", { name: "Keep a copy in docs/reference" })).toBeEnabled();
    const notes = screen.getByText("notes.md").closest("li") as HTMLElement;
    expect(within(notes).getByRole("checkbox", { name: "Keep a copy in docs/reference" })).toBeDisabled();
    expect(within(notes).getByText(/Shortened/)).toBeInTheDocument();
    expect(within(notes).getByText(/Some lines hidden/)).toBeInTheDocument();
    expect(within(notes).getByText("Not copied because some lines were hidden.")).toBeInTheDocument();
    expect(screen.getByText("· 2 documents")).toBeInTheDocument();
    expect(observedContextState?.plan).toBeUndefined();
    expect(observedContextState?.contextDocuments?.map((document) => [document.id, document.includeInAnalysis, document.keepCopy])).toEqual([["doc-1", true, false], ["doc-2", true, false]]);

    fireEvent.click(within(pitch).getByRole("checkbox", { name: "Keep a copy in docs/reference" }));
    expect(observedContextState?.contextDocuments?.[0].keepCopy).toBe(true);

    fireEvent.click(within(pitch).getByRole("button", { name: "Remove pitch.md" }));
    await waitFor(() => expect(screen.queryByText("pitch.md")).not.toBeInTheDocument());
    expect(forgetContextAttachment).toHaveBeenCalledWith("doc-1");
    expect(observedContextState?.contextDocuments?.map((document) => document.id)).toEqual(["doc-2"]);
    expect(screen.getByRole("button", { name: "Add documents…" })).toHaveFocus();
  });

  it("renders the chosen thumbnail and toggles visual references", async () => {
    vi.mocked(pickContextImages).mockResolvedValue({ value: { added: [contextImage("img-1", "cover.png"), contextImage("img-2", "flag.jpg")], refused: [], cancelled: false } });
    render(<ControlledContext initial={{ ...initialState }} />);
    openContextDisclosure();

    fireEvent.click(screen.getByRole("button", { name: "Add images…" }));
    const cover = (await screen.findByRole("img", { name: "cover.png" })).closest("li") as HTMLElement;
    const flag = screen.getByRole("img", { name: "flag.jpg" }).closest("li") as HTMLElement;
    await waitFor(() => expect(observedContextState?.contextImages?.map((image) => image.referenceData)).toEqual(["UkVGRVJFTkNF", "UkVGRVJFTkNF"]));
    expect(renderReferenceJpeg).toHaveBeenCalledWith("data:image/png;base64,img-1", 1600, 1024 * 1024);
    expect(within(cover).getByRole("checkbox", { name: "Save as visual reference" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "No thumbnail from images" })).toBeChecked();

    fireEvent.click(within(cover).getByRole("radio", { name: "Use as thumbnail" }));
    await waitFor(() => expect(observedContextState?.contextThumbnail).toEqual({ attachmentId: "img-1", png: "VEhVTUI=" }));
    expect(renderCoverPng).toHaveBeenCalledWith("data:image/png;base64,img-1", 600);
    expect(within(cover).getByRole("radio", { name: "Use as thumbnail" })).toBeChecked();
    expect(screen.getByRole("img", { name: "Thumbnail preview from cover.png" })).toHaveAttribute("src", "data:image/png;base64,VEhVTUI=");

    fireEvent.click(within(cover).getByRole("checkbox", { name: "Save as visual reference" }));
    await waitFor(() => expect(observedContextState?.contextImages?.[0].saveReference).toBe(false));
    expect(observedContextState?.contextImages?.[0].referenceData).toBeUndefined();

    vi.mocked(renderReferenceJpeg).mockResolvedValueOnce("U0VDT05E");
    fireEvent.click(within(cover).getByRole("checkbox", { name: "Save as visual reference" }));
    await waitFor(() => expect(observedContextState?.contextImages?.[0]).toMatchObject({ saveReference: true, referenceData: "U0VDT05E" }));

    fireEvent.click(screen.getByRole("radio", { name: "No thumbnail from images" }));
    expect(observedContextState?.contextThumbnail).toBeUndefined();

    vi.mocked(renderCoverPng).mockRejectedValueOnce(new Error("no canvas"));
    fireEvent.click(within(flag).getByRole("radio", { name: "Use as thumbnail" }));
    expect(await screen.findByText("flag.jpg could not be used as the thumbnail.")).toHaveAttribute("role", "status");
    expect(observedContextState?.contextThumbnail).toBeUndefined();
  });

  it("drops the thumbnail when its image is removed", async () => {
    const image = { ...contextImage("img-4", "cover.png"), saveReference: true, referenceData: "UkVG" };
    render(<ControlledContext initial={{ ...initialState, contextImages: [image], contextThumbnail: { attachmentId: "img-4", png: "VEhVTUI=" } }} />);

    fireEvent.click(screen.getByRole("button", { name: "Remove cover.png" }));
    await waitFor(() => expect(observedContextState?.contextImages).toEqual([]));
    expect(forgetContextAttachment).toHaveBeenCalledWith("img-4");
    expect(observedContextState?.contextThumbnail).toBeUndefined();
  });

  it("sends only the documents kept as context, after any scan evidence", () => {
    const documents = [
      { ...contextDocument("doc-1", "pitch.md"), includeInAnalysis: true, keepCopy: false },
      { ...contextDocument("doc-2", "old-notes.md"), includeInAnalysis: false, keepCopy: true },
    ];

    expect(contextEvidence({ contextDocuments: documents })).toEqual([{ reference: "context-1", path: "@context/1-pitch.md", excerpt: "Notes from pitch.md", excerpt_sha256: "1".repeat(64), confidence: null }]);
    expect(contextEvidence({})).toEqual([]);
  });

  it("includes the kept documents in the new-mod analysis request", async () => {
    enableTauriRuntime();
    vi.mocked(pickContextDocuments).mockResolvedValue({ value: { added: [contextDocument("doc-1", "pitch.md"), contextDocument("doc-2", "old-notes.md")], refused: [], cancelled: false } });

    await renderAuthenticatedApp();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    nameTheMod();
    openContextDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Add documents…" }));
    const oldNotes = (await screen.findByText("old-notes.md")).closest("li") as HTMLElement;
    fireEvent.click(within(oldNotes).getByRole("checkbox", { name: "Use as context" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() => expect(runCodexAnalysisResult).toHaveBeenCalledTimes(1));
    expect(vi.mocked(runCodexAnalysisResult).mock.calls[0][0].evidence).toEqual([{ reference: "context-1", path: "@context/1-pitch.md", excerpt: "Notes from pitch.md", excerpt_sha256: "1".repeat(64), confidence: null }]);
    expect(approveScanEvidence).not.toHaveBeenCalled();
  });

  it("announces refused files, failed picks, and keeps cancelled picks silent", async () => {
    vi.mocked(pickContextDocuments)
      .mockResolvedValueOnce({ value: { added: [contextDocument("doc-3", "brief.md")], refused: ["tool.exe: this file type cannot be added as a document"], cancelled: false } })
      .mockResolvedValueOnce({ value: { added: [], refused: [], cancelled: true } })
      .mockResolvedValueOnce({ value: null, error: "The packaged desktop bridge is unavailable." });
    render(<ControlledContext initial={{ ...initialState }} />);
    openContextDisclosure();

    fireEvent.click(screen.getByRole("button", { name: "Add documents…" }));
    const status = await screen.findByText(/Not added: tool\.exe: this file type cannot be added as a document/);
    expect(status).toHaveAttribute("role", "status");
    expect(status).toHaveTextContent("Added 1 document.");

    fireEvent.click(screen.getByRole("button", { name: "Add documents…" }));
    await waitFor(() => expect(pickContextDocuments).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Add documents…" })).not.toHaveAttribute("aria-busy"));
    expect(observedContextState?.contextDocuments?.map((document) => document.id)).toEqual(["doc-3"]);

    fireEvent.click(screen.getByRole("button", { name: "Add documents…" }));
    expect(await screen.findByText("Documents could not be added: The packaged desktop bridge is unavailable.")).toHaveAttribute("role", "status");
  });

  it("discards a description analysis only when the documents sent as context change", () => {
    const record = { analysis_id: "semantic-analysis", confirmed_fields: [] } as unknown as WizardState["codexAnalysisRecord"];
    render(<ControlledContext resetAnalysisOnChange initial={{ ...initialState, codexAnalysis: semanticAnalysisFixture() as unknown as WizardState["codexAnalysis"], codexAnalysisRecord: record, contextDocuments: [{ ...contextDocument("doc-1", "pitch.md"), includeInAnalysis: true, keepCopy: false }] }} />);

    fireEvent.click(screen.getByRole("checkbox", { name: "Keep a copy in docs/reference" }));
    expect(observedContextState?.codexAnalysis).toBeDefined();
    fireEvent.click(screen.getByRole("checkbox", { name: "Use as context" }));
    expect(observedContextState?.codexAnalysis).toBeUndefined();
    expect(observedContextState?.codexAnalysisRecord).toBeUndefined();
  });

  it("offers a fresh review when the documents change after an existing-mod review", () => {
    const update = vi.fn();
    const state = { ...initialState, mode: "existing", codexAnalysis: semanticAnalysisFixture() as unknown as WizardState["codexAnalysis"], contextAnalysisDocumentIds: [], contextDocuments: [{ ...contextDocument("doc-1", "pitch.md"), includeInAnalysis: true, keepCopy: false }] } as WizardState;
    render(<ContextAttachments state={state} update={update} />);

    expect(screen.getByText("The context changed. Run the review again to use it.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Review again" }));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ codexAnalysis: undefined, codexAnalysisRecord: undefined, plan: undefined }));
  });
});

describe("recovery guidance", () => {
  it("tells the user to close the program that holds a file when Windows refuses access", () => {
    for (const message of [
      "transaction error: post-install action imagegen.hoi4_imagegen could not use a file: Access is denied. (os error 5)",
      "The process cannot access the file because it is being used by another process. (os error 32)",
      "npm error code EBUSY",
    ]) {
      expect(recoveryNextStep(message, true)).toMatch(/Close it/);
      expect(recoveryNextStep(message, true)).toMatch(/Undo changes alone does not help/);
    }
    expect(recoveryNextStep("Python was not found", true, "windows")).toMatch(/python[.]org.*PATH/);
    expect(recoveryNextStep("Python was not found", true, "linux")).toMatch(/python3/);
    expect(recoveryNextStep("npm was not found", true, "windows")).toMatch(/Node[.]js 24 LTS from nodejs[.]org/);
    expect(recoveryNextStep("npm was not found", true, "windows")).not.toMatch(/winget install/);
    // The exact failure a public user hit: winget's 0x8A150010 from the old current-user Node.js install.
    const wingetFailure = "transaction error: readiness is blocked; success lock was not written: mcp.hoi4: MCP package setup failed (exit=1, timed_out=false): A reviewed MCP setup command failed with exit code 2316632080.";
    expect(recoveryNextStep(wingetFailure, true, "windows")).toMatch(/^Choose Undo changes .* set up again[.] When Node[.]js is missing, setup now installs Node[.]js 24 for you/);
    expect(recoveryNextStep(wingetFailure, true, "windows")).not.toMatch(/Copy diagnostics/);
    expect(recoveryNextStep("npm was not found", true, "linux")).toContain("/usr/bin/node");
    expect(recoveryNextStep("something else", false)).toMatch(/Copy diagnostics/);
  });

  it("never tells the user to choose Continue setup when only Undo changes is offered", () => {
    for (const message of ["Access is denied. (os error 5)", "No space left on device (os error 28)"]) {
      expect(recoveryNextStep(message, true, "windows", true)).toMatch(/choose Continue setup[.]/);
      const undoOnly = recoveryNextStep(message, true, "windows", false);
      expect(undoOnly).toMatch(/then choose Undo changes and set up again[.]/);
      expect(undoOnly).not.toMatch(/Continue setup/);
      expect(recoveryNextStep(message, false, "windows", false)).toMatch(/then set up again[.]/);
    }
  });
});

describe("3D workflow sub-steps", () => {
  const meshManifest = { components: [{ id: "workflow.3d", platforms: ["windows", "macos", "linux"], dependencies: [], optional: true }] } as unknown as SourceManifestPreview;
  const wizardState = { aiProvider: "codex", meshSelected: true, superEventsSelected: false, selectedComponents: ["workflow.3d"], manifestPreview: meshManifest } as unknown as WizardState;

  it("ticks the motion library by default and records unticking it", () => {
    const update = vi.fn();
    render(<Workflows state={wizardState} update={update} />);
    const toggle = screen.getByRole("switch", { name: /humanoid motion library/i });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(update).toHaveBeenCalledWith({ meshMotionLibrary: false });
  });

  it("recommends Tripo with the shared invite link and keeps Meshy fully supported", () => {
    render(<Workflows state={wizardState} update={vi.fn()} />);
    expect(screen.getByRole("link", { name: /Tripo \(referral link\)/i })).toHaveAttribute("href", expect.stringContaining("invite_code=WZ7AIS"));
    expect(screen.getByText(/Meshy is fully supported for every kind of model/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/old Meshy|deprecated/i);
  });

  it("hides the sub-steps while the workflow is off", () => {
    render(<Workflows state={{ ...wizardState, meshSelected: false }} update={vi.fn()} />);
    expect(screen.queryByRole("switch", { name: /humanoid motion library/i })).not.toBeInTheDocument();
  });
});


describe("one-click agent start", () => {
  function enableTauri() {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  }
  function Step({ initial }: { initial?: Partial<WizardState> }) {
    const [state, setState] = useState({ mode: "new", primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: [], ...initial } as unknown as WizardState);
    return <CodingEnvironments state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
  }

  it("reads found or not found on this computer for each client, never not installed", async () => {
    enableTauri();
    vi.mocked(detectCodingEnvironments).mockResolvedValue(["codex"]);
    render(<Step />);
    await waitFor(() => expect(screen.getAllByText("Found on this computer")).toHaveLength(1));
    expect(screen.getAllByText("Not found on this computer").length).toBeGreaterThan(0);
    expect(screen.queryByText(/not installed/i)).not.toBeInTheDocument();
  });

  it("ticks a client that was not found at once, warns with its Get link and Check again, and never blocks the choice", async () => {
    enableTauri();
    vi.mocked(detectCodingEnvironments).mockResolvedValue(["codex"]);
    render(<Step initial={{ primaryCodingEnvironment: "codex" }} />);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /^Codex/ })).toBeChecked());
    const claude = screen.getByRole("checkbox", { name: /^Claude Code/ });
    expect(claude).toBeEnabled();
    fireEvent.click(claude);
    // No question first: it is ticked, and one line says it stays ticked.
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(claude).toBeChecked();
    expect(screen.getByText("Claude Code was not found here. It stays ticked: Setup still adds the files, so you can install it later.")).toBeInTheDocument();
    // The warning on its card: not found, the official Get link and Check again under the list.
    const card = claude.closest(".client-card") as HTMLElement;
    expect(within(card).getByText("Not found on this computer")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: /Get Claude Code/ })).toHaveAttribute("href", "https://code.claude.com/docs/en/setup");
    expect(screen.getByRole("button", { name: "Check again" })).toBeEnabled();
    // Changing away works the same way: untick it and the note goes.
    fireEvent.click(claude);
    expect(claude).not.toBeChecked();
    expect(screen.queryByText(/was not found here/)).not.toBeInTheDocument();
  });

  it("does not ask when the client was found", async () => {
    enableTauri();
    vi.mocked(detectCodingEnvironments).mockResolvedValue(["codex", "claude_code"]);
    render(<Step initial={{ primaryCodingEnvironment: "codex", codingEnvironmentsChosen: true }} />);
    await waitFor(() => expect(screen.getAllByText("Found on this computer")).toHaveLength(2));
    fireEvent.click(screen.getByRole("checkbox", { name: /^Claude Code/ }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /^Claude Code/ })).toBeChecked();
  });

  it("looks again on Check again without a restart", async () => {
    enableTauri();
    vi.mocked(detectCodingEnvironments).mockResolvedValueOnce([]).mockResolvedValueOnce(["claude_code"]);
    render(<Step />);
    await waitFor(() => expect(screen.queryAllByText("Found on this computer")).toHaveLength(0));
    await waitFor(() => expect(screen.getAllByText("Not found on this computer").length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    await waitFor(() => expect(screen.getAllByText("Found on this computer")).toHaveLength(1));
    expect(detectCodingEnvironments).toHaveBeenCalledTimes(2);
  });

  it("keeps the permission sentence, the per-mod switch and the features in Agent settings, not in the hero", async () => {
    enableTauri();
    vi.mocked(detectCodingEnvironments).mockResolvedValue(["codex"]);
    vi.mocked(commandPermissionsStatus).mockResolvedValue(true);
    vi.mocked(agentFeatures).mockResolvedValue(["Project tools (MCP servers)", "Project skills"]);
    vi.mocked(setCommandPermissions).mockImplementation(async (_root, enabled) => enabled);
    render(<Ready state={readyState()} update={vi.fn()} onMaintenance={vi.fn()} />);
    const settings = screen.getByRole("group", { name: "Agent settings" });
    // The hero keeps one row: no found row, no Check again, no permission line outside the settings.
    await waitFor(() => expect(screen.getByRole("region", { name: /^Start building/ })).toHaveAttribute("aria-labelledby"));
    expect(screen.queryByText(/found on this computer/)).not.toBeInTheDocument();
    expect(screen.queryByText(/starts in its own window/)).not.toBeInTheDocument();
    expect(within(settings).getByText("The agent runs commands on this computer without asking each time. This mod only.")).toBeInTheDocument();
    expect(screen.getAllByText(/without asking each time/)).toHaveLength(1);
    expect(screen.queryByText(/ask me/i)).not.toBeInTheDocument();
    await waitFor(() => expect(within(settings).getByText("Project skills")).toBeInTheDocument());
    const toggle = within(settings).getByRole("checkbox", { name: /command permissions/i });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    await waitFor(() => expect(setCommandPermissions).toHaveBeenCalledWith("C:\\mods\\cold-war-curtain", false));
    await waitFor(() => expect(within(settings).getByText("The agent asks before it runs commands in this mod.")).toBeInTheDocument());
    expect(screen.queryByText(/without asking each time/)).not.toBeInTheDocument();
  });

  it("moves the command permissions switch at once and shows the earlier state when the save fails", async () => {
    enableTauri();
    vi.mocked(detectCodingEnvironments).mockResolvedValue(["codex"]);
    vi.mocked(commandPermissionsStatus).mockResolvedValue(true);
    let finish: ((value: boolean | null) => void) | undefined;
    vi.mocked(setCommandPermissions).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    render(<Ready state={readyState()} update={vi.fn()} onMaintenance={vi.fn()} />);
    const toggle = screen.getByRole("checkbox", { name: /command permissions/i });
    await waitFor(() => expect(commandPermissionsStatus).toHaveBeenCalled());
    fireEvent.click(toggle);
    // While the setting is written the switch already shows the new state.
    expect(toggle).not.toBeChecked();
    await act(async () => finish?.(false));
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    expect(toggle).toBeChecked();
    await act(async () => finish?.(null));
    expect(toggle).not.toBeChecked();
  });

  it("shows Windows paths without the verbatim prefix", () => {
    expect(displayPath("\\\\?\\D:\\a\\mods\\one")).toBe("D:\\a\\mods\\one");
    expect(displayPath("\\\\?\\UNC\\server\\share\\mod")).toBe("\\\\server\\share\\mod");
    expect(displayPath("/home/u/mods/one")).toBe("/home/u/mods/one");
  });

  it("offers the official install page when the client is not found", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    vi.mocked(openInCodingEnvironment).mockResolvedValue({ opened: false, message: "Codex was not found on this computer. Install it from its official page, then choose Check again.", problem: "not_found", fix: "install", install_url: "https://developers.openai.com/codex/cli" });
    render(<Ready state={readyState()} update={vi.fn()} onMaintenance={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /open in codex/i }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("was not found on this computer"));
    expect(screen.getByRole("link", { name: /official install page/i })).toHaveAttribute("href", "https://developers.openai.com/codex/cli");
  });

  it("explains a found but unverifiable client and offers the command to copy", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    vi.mocked(openInCodingEnvironment).mockResolvedValue({ opened: false, message: "Codex was found on this computer, but Setup can start only the build from the official installer, because it can check who published it. To use the copy you have, open a terminal in the mod folder and run the command below.", problem: "not_verified", fix: "manual", command: "codex --sandbox workspace-write", folder: "C:\\mods\\cold-war-curtain" });
    render(<Ready state={readyState()} update={vi.fn()} onMaintenance={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /open in codex/i }));
    // One plain sentence instead of the long backend message, and the hero says to start it by hand.
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Codex is on this computer, but Setup cannot confirm it came from the official installer, so it will not start it for you."));
    // The hero subtitle follows in a later render than the status line, so these wait for it.
    expect(await screen.findByText("Start Codex yourself.")).toBeInTheDocument();
    expect(await screen.findByText(/^Open PowerShell \(press Start, type PowerShell, press Enter\)/)).toBeInTheDocument();
    expect(screen.queryByText(/was not found/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /official install page/i })).not.toBeInTheDocument();
    // One command that enters the mod folder first, in the PowerShell form on Windows.
    expect(await screen.findByText("cd \"C:\\mods\\cold-war-curtain\"; codex --sandbox workspace-write")).toBeInTheDocument();
    expect(screen.getByText("C:\\mods\\cold-war-curtain")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy command" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("cd \"C:\\mods\\cold-war-curtain\"; codex --sandbox workspace-write"));
  });

  it("names the usable terminals when Linux has none Setup can use", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    vi.mocked(openInCodingEnvironment).mockResolvedValue({ opened: false, message: "Setup found no terminal it can use to start Codex. It can use gnome-terminal, konsole, xterm. Open any terminal in the mod folder and run the command below.", problem: "no_terminal", fix: "manual", command: "codex", folder: "/home/me/mod" });
    render(<Ready state={readyState()} update={vi.fn()} onMaintenance={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /open in codex/i }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("gnome-terminal, konsole, xterm"));
    expect(screen.getByRole("button", { name: "Copy command" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /official install page/i })).not.toBeInTheDocument();
  });

  it("offers Repair for a damaged agent setup and opens the repair route", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
    const onMaintenance = vi.fn();
    vi.mocked(openInCodingEnvironment).mockResolvedValue({ opened: false, message: "The Codex setup in this mod is incomplete or damaged (codex.config). Use Repair to restore it.", problem: "misconfigured", fix: "repair" });
    render(<Ready state={readyState()} update={vi.fn()} onMaintenance={onMaintenance} />);
    fireEvent.click(screen.getByRole("button", { name: /open in codex/i }));
    fireEvent.click(await screen.findByRole("button", { name: "Repair" }));
    expect(onMaintenance).toHaveBeenCalledWith("update");
  });

  it("says in the footer why Next is grey", () => {
    const show = (patch: Partial<WizardState>) => {
      window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, ...patch } as WizardState;
      render(<App />);
      const note = document.getElementById("footer-note")?.textContent;
      cleanup();
      return note;
    };
    expect(show({ screen: "identity", mode: "existing", identity: { ...initialState.identity, projectRoot: "" } })).toBe("Choose a folder first.");
    expect(show({ screen: "findings", mode: "existing", codexAnalysis: semanticAnalysisFixture() as unknown as WizardState["codexAnalysis"] })).toBe("Confirm the suggestions to go on.");

    window.history.replaceState({}, "", "/?screenshot=image-generation");
    const fixture = structuredClone(documentationFixture(readyState()));
    const imagegen = fixture.manifestPreview!.image_generation!.providers.find((provider) => provider.route.kind === "release_binary")!;
    imagegen.route.backends = [...imagegen.route.backends!, { id: "openai_compatible", display_name: "OpenAI-compatible", default: false, live_verified: false, credential_field: null, replaces_providers: [], settings: [{ key: "providers.openai_compatible.base_url", kind: "url", required: true, default: null }] }];
    fixture.imageGeneration = { ...fixture.imageGeneration!, primary_provider: "hoi4_imagegen", route_settings: { hoi4_imagegen: { backend: "openai_compatible" } } };
    window.history.replaceState({}, "", "/");
    expect(show({ ...fixture, screen: "image-generation" })).toBe("Enter the server address to continue.");
  });

  it.each([["Repair installation", /Repair installation/], ["Remove components", /Remove components/]])("shows on the pressed button that %s is being prepared", (_name, label) => {
    const props = { state: readyState(), update: vi.fn(), findings: [], setFindings: vi.fn(), onMaintenance: vi.fn(), onStartMaintenance: vi.fn(), onReanalyze: vi.fn().mockResolvedValue(true) };
    const view = render(<Update {...props} />);
    const button = screen.getByRole("button", { name: label });
    fireEvent.click(button);
    view.rerender(<Update {...props} pending />);
    expect(button).toHaveTextContent("Preparing…");
    view.rerender(<Update {...props} />);
    expect(button).not.toHaveTextContent("Preparing…");
  });

  it("starts the agent from the start screen of a managed mod", async () => {
    enableTauri();
    vi.mocked(detectCodingEnvironments).mockResolvedValue(["codex"]);
    vi.mocked(commandPermissionsStatus).mockResolvedValue(true);
    vi.mocked(openInCodingEnvironment).mockResolvedValue({ opened: true, message: "Codex started in a new terminal window in the mod folder." });
    render(<Update state={readyState()} update={vi.fn()} findings={[]} setFindings={vi.fn()} onMaintenance={vi.fn()} onStartMaintenance={vi.fn()} onReanalyze={vi.fn().mockResolvedValue(true)} />);
    fireEvent.click(screen.getByRole("button", { name: /open in codex/i }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Codex started"));
    expect(openInCodingEnvironment).toHaveBeenCalledWith("C:\\mods\\cold-war-curtain", "codex");
    expect(screen.getByText("The agent runs commands on this computer without asking each time.")).toBeInTheDocument();
  });

  it("states the sentence in the review before installing", () => {
    const plan = { operations: [], conflicts: [], transaction: { directories: [] }, external_actions: [] } as unknown as WizardState["plan"];
    render(<DryRun state={{ ...readyState(), plan } as WizardState} update={vi.fn()} />);
    expect(screen.getByText("The agent runs commands on this computer without asking each time.")).toBeInTheDocument();
  });
});

describe("retired Comfy Cloud portrait notice", () => {
  const portrait = { ...(readyState().portraitPipeline as object), enabled: false, provider: "disabled", portraitsKeptFromRetiredCloud: true } as NonNullable<WizardState["portraitPipeline"]>;

  it("shows one plain line while the portrait files are kept, and an explicit choice clears it", () => {
    const choose = vi.fn();
    render(<RetiredCloudPortraitNotice portrait={portrait} choose={choose} />);
    expect(screen.getByText("Comfy Cloud is no longer supported. Your portrait files are kept. Choose Local ComfyUI or RunPod to make portraits, or Off to remove them.")).toBeInTheDocument();
    expect(RETIRED_CLOUD_PORTRAIT_NOTICE).not.toMatch(/[;\u2014]/);
    fireEvent.click(screen.getByRole("radio", { name: "Off" }));
    expect(choose).toHaveBeenCalledWith("disabled");
    fireEvent.click(screen.getByRole("radio", { name: "Local ComfyUI" }));
    expect(choose).toHaveBeenLastCalledWith("local");
  });

  it("shows nothing without the flag or once a provider is chosen", () => {
    const { container, rerender } = render(<RetiredCloudPortraitNotice portrait={{ ...portrait, portraitsKeptFromRetiredCloud: false }} choose={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<RetiredCloudPortraitNotice portrait={{ ...portrait, enabled: true, provider: "local" }} choose={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("candidate copy polish", () => {
  const maintenancePlan = (operations: unknown[]) => ({
    plan_id: "copy-plan", operations, conflicts: [],
    transaction: { stages: [], directories: [] }, external_actions: [],
  }) as unknown as NonNullable<WizardState["plan"]>;

  it("says Unchanged by this repair on a repair review, and by this update on an update review", () => {
    const plan = maintenancePlan([{ id: "o1", component_id: "core.skills", action: "replace", destination: "AGENTS.md", local_state: "unmodified", rollback: "restore_backup" }]);
    const { rerender } = render(<DryRun state={{ ...readyState(), maintenanceMode: "repair", plan } as WizardState} update={vi.fn()} />);
    expect(screen.getByText("Unchanged by this repair.")).toBeInTheDocument();
    expect(screen.queryByText("Unchanged by this update.")).not.toBeInTheDocument();
    rerender(<DryRun state={{ ...readyState(), maintenanceMode: "update", plan } as WizardState} update={vi.fn()} />);
    expect(screen.getByText("Unchanged by this update.")).toBeInTheDocument();
    expect(screen.queryByText("Unchanged by this repair.")).not.toBeInTheDocument();
  });

  it("states the Manage result stats once and does not repeat the removal title", () => {
    const result = { mode: "update", version: "v1.0.0", added: 3, updated: 12, removed: 0, kept: 1 } as NonNullable<WizardState["maintenanceResult"]>;
    const heading = maintenanceResultHeading(result, "Atlantis Rising");
    expect(heading.title).toBe("Your mod is up to date");
    expect(heading.supporting).toBe("Version v1.0.0 is installed.");
    expect(heading.supporting).not.toMatch(/added|updated|stayed/);
    const { unmount } = render(<Ready state={{ ...readyState(), maintenanceResult: result }} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.getByText("Setup added 3 files and updated 12 files. 1 file stayed as it was.")).toBeInTheDocument();
    unmount();
    render(<Ready state={{ ...readyState(), readiness: null, removalSummary: { removed: 1239, changed: ["a.md", "b.md", "c.md", "d.md", "e.md"], modFiles: [] } }} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "What changed" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Setup removed" })).not.toBeInTheDocument();
  });

  it("does not call setup complete or done while the checks still run", () => {
    window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, ...readyState(), identity: { ...initialState.identity, ...readyState().identity }, screen: "ready", readiness: null };
    const first = render(<App />);
    expect(screen.getByRole("heading", { level: 1, name: "Checking your setup" })).toBeInTheDocument();
    expect(screen.queryByText("Setup complete")).not.toBeInTheDocument();
    expect(screen.getAllByText(/Setup is (still )?checking/)).toHaveLength(1);
    first.unmount();

    const result = { mode: "update", version: "8243380", added: 1, updated: 2, removed: 0, kept: 0 } as NonNullable<WizardState["maintenanceResult"]>;
    window.__HOI4_DOCUMENTATION_STATE__ = { ...initialState, ...readyState(), identity: { ...initialState.identity, ...readyState().identity }, screen: "ready", readiness: null, maintenanceResult: result };
    render(<App />);
    expect(screen.getByRole("heading", { level: 1, name: "Your mod is up to date" })).toBeInTheDocument();
    expect(screen.getByText("Version 8243380 is installed.")).toBeInTheDocument();
    expect(screen.getByText("Checking…")).toBeInTheDocument();
    expect(screen.queryByText("Done")).not.toBeInTheDocument();
  });

  it("titles an up-to-date Manage review as up to date, with no change-list claim", () => {
    window.__HOI4_DOCUMENTATION_STATE__ = {
      ...initialState, screen: "dry-run", mode: "existing", maintenanceMode: "update",
      plan: maintenancePlan([]),
    } as never;
    render(<App />);
    expect(screen.getByRole("heading", { level: 1, name: "Your setup is up to date" })).toBeInTheDocument();
    expect(screen.getByText("Nothing changes in this review.")).toBeInTheDocument();
    expect(screen.queryByText(/These files change/)).not.toBeInTheDocument();
    expect(screen.getByText("Nothing to apply")).toBeInTheDocument();
  });

  it("shows the Manage rail on the overview with its first step active, and the task once picked", () => {
    const overview = { ...initialState, screen: "update", mode: "existing", maintenanceTask: "pick" } as WizardState;
    expect(navigationSteps(overview).items.map((item) => item.label)).toEqual(["Overview", "Update", "Review", "Apply", "Result"]);
    expect(navigationSteps(overview).active).toBe(0);
    const picked = { ...overview, maintenanceTask: "parts" } as WizardState;
    expect(navigationSteps(picked).items.map((item) => item.label)).toEqual(["Overview", "Change parts", "Review", "Apply", "Result"]);
  });

  it("keeps one Live testing heading and one Coding clients heading on their steps", () => {
    window.history.replaceState({}, "", "/?screenshot=live-testing");
    const liveState = documentationFixture(initialState)!;
    const { unmount } = render(<LiveTestingSetup state={liveState} update={vi.fn()} />);
    expect(screen.queryByRole("heading", { name: "Live testing" })).not.toBeInTheDocument();
    unmount();
    render(<CodingEnvironments state={initialState} update={vi.fn()} />);
    expect(screen.queryByRole("heading", { name: "Coding clients" })).not.toBeInTheDocument();
  });

  it("names the 3D workflow key status in words and shows the key name once", () => {
    const { rerender } = render(<Mesh state={{ ...readyState(), meshKeyDraft: "", meshKeyStatus: "missing" } as WizardState} update={vi.fn()} />);
    expect(screen.getAllByText("Meshy API key")).toHaveLength(1);
    expect(screen.getByText("Key storage")).toBeInTheDocument();
    expect(screen.getByText("Not stored yet")).toBeInTheDocument();
    rerender(<Mesh state={{ ...readyState(), meshKeyDraft: "", meshKeyStatus: "present" } as WizardState} update={vi.fn()} />);
    expect(screen.getByText("Stored; checking…")).toBeInTheDocument();
  });

  it("shows a stopped scan as one detail in the panel, not a second Stopped heading", () => {
    render(<Scan state={{ ...initialState, mode: "existing" } as WizardState} complete={false} error="The selected folder could not be scanned. Choose an accessible project folder." progress={{ stage: "discovering_files", filesScanned: 0, directoriesScanned: 0, bytesRead: 0 } as never} partial={false} limitsHit={[]} canCancel={false} cancellationRequested={false} onCancel={vi.fn()} onChooseFolder={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("The selected folder could not be scanned. Choose an accessible project folder.");
    expect(screen.getByRole("button", { name: "Choose another folder" })).toBeInTheDocument();
    expect(screen.queryByText("Stopped")).not.toBeInTheDocument();
    expect(screen.queryByText("Scan needs attention")).not.toBeInTheDocument();
  });

  it("humanizes a post-install failure and keeps the raw record for Details", () => {
    expect(recoveryFailureHeadline("transaction error: post-install action mcp.hoi4_agent_tools could not use a file: Access is denied.")).toBe("A step after the install could not finish: HOI4 Agent Tools could not use a file (Access is denied).");
    expect(recoveryFailureHeadline("transaction error: the launcher descriptor path did not match the selected project root")).toBe("Setup stopped because the project folder no longer matches the one setup prepared for.");
    expect(recoveryFailureHeadline("readiness is blocked; success lock was not written: mcp.hoi4: Python is unavailable for the source-declared MCP bootstrap")).toBe("Setup could not finish its final checks.");
  });

  it("shows the recovery banner's plain sentence, with the technical record behind Show details", async () => {
    const raw = "transaction error: post-install action mcp.hoi4_agent_tools could not use a file: Access is denied.";
    vi.mocked(findInterruptedTransaction).mockResolvedValue({
      transaction_id: "post-install-transaction", state: "interrupted", last_checkpoint: "post-install-checks",
      recovery: { resume_allowed: false, rollback_allowed: true, discard_staging_allowed: false, project_apply_started: true, recommended_action: "rollback" },
      error: { code: "transaction_error", message: raw, stage: "post-install checks" },
    } as never);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /manage an existing project/i }));
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\mods\\loa" } });
    expect(await screen.findByText("A step after the install could not finish: HOI4 Agent Tools could not use a file (Access is denied).")).toBeInTheDocument();
    expect(screen.getByText(raw)).toBeInTheDocument();
    expect(screen.getByText("Show details")).toBeInTheDocument();
  });
});
