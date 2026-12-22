import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App, { forwardReach, forwardSignature, initialState, railPagesOf, railTargets, setupPath } from "./App";
import { applyInstallationResult, approveInstallation, approveScanEvidence, buildInstallationPlanResult, buildMaintenancePlanResult, cancelClaudeLogin, cancelCodexLogin, checkForAppUpdate, checkInstallationRequirements, findInterruptedTransaction, installAppUpdate, logoutClaudeResult, logoutCodexResult, openCodexLoginUrlResult, openExternalUrlResult, pickProjectFolder, previewDescriptorsResult, previewInstallationConflict, previewSourceManifestResult, readAiAccount, readAiModels, readCodexAccount, readTransactionJournal, rollbackInstallationResult, runCodexAnalysisResult, scanProject, startClaudeLogin, startCodexLogin, suggestProjectPaths, waitForClaudeLoginResult, waitForCodexLoginResult, checkProjectLocation, detectCodingEnvironments, commandPermissionsStatus, setCommandPermissions, agentFeatures } from "./lib/tauri";
import type { AiProviderId, ScreenId, WizardState } from "./types";

// Forward navigation: after Back, the steps already visited reopen from the
// step rail and from Return to, with what was entered kept, until an input
// they were built from changes.


// These tests describe the app before the free relay is set; the free default has its own file.
vi.mock("./free-assistant.json", () => ({ default: { endpoint: null, model: "nvidia/nemotron-3-super-120b-a12b:free" } }));

vi.mock("./lib/tauri", async () => {
  const actual = await vi.importActual<typeof import("./lib/tauri")>("./lib/tauri");
  return { ...actual, applyInstallationResult: vi.fn(), approveInstallation: vi.fn(), approveScanEvidence: vi.fn(), buildInstallationPlanResult: vi.fn(), buildMaintenancePlanResult: vi.fn(), cancelClaudeLogin: vi.fn(), cancelCodexLogin: vi.fn(), checkForAppUpdate: vi.fn(), checkInstallationRequirements: vi.fn(), runAgentSetupResult: vi.fn(), confirmCodexAnalysis: vi.fn(), draftModDescription: vi.fn(), findInterruptedTransaction: vi.fn(), forgetContextAttachment: vi.fn(), installAppUpdate: vi.fn(), moveImageGenerationCredential: vi.fn(), logoutClaudeResult: vi.fn(), logoutCodexResult: vi.fn(), openCodexLoginUrlResult: vi.fn(), openExternalUrlResult: vi.fn(), openInCodex: vi.fn(), openInCodingEnvironment: vi.fn(), pickContextDocuments: vi.fn(), pickContextImages: vi.fn(), pickProjectFolder: vi.fn(), readDiagnostics: vi.fn(), previewDescriptorsResult: vi.fn(), previewInstallationConflict: vi.fn(), previewSourceManifestResult: vi.fn(), readAiAccount: vi.fn(), readAiModels: vi.fn(), readCodexAccount: vi.fn(), readTransactionJournal: vi.fn(), removeImageGenerationCredential: vi.fn(), rollbackInstallationResult: vi.fn(), runCodexAnalysisResult: vi.fn(), scanProject: vi.fn(), startClaudeLogin: vi.fn(), startCodexLogin: vi.fn(), storeImageGenerationCredential: vi.fn(), suggestProjectPaths: vi.fn(), checkProjectLocation: vi.fn(), waitForClaudeLoginResult: vi.fn(), waitForCodexLoginResult: vi.fn(), openThirdPartyLicensesResult: vi.fn(), detectCodingEnvironments: vi.fn(), commandPermissionsStatus: vi.fn(), setCommandPermissions: vi.fn(), agentFeatures: vi.fn() };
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

async function renderSignedIn() {
  vi.mocked(readCodexAccount).mockResolvedValue({ available: true, authenticated: true, auth_mode: "chatgpt", usage_limited: false });
  render(<App />);
  fireEvent.change(screen.getByLabelText("AI provider"), { target: { value: "codex" } });
  await waitFor(() => expect(screen.getByRole("button", { name: /continue/i })).toBeEnabled());
}

const rail = () => within(screen.getByRole("navigation", { name: "Setup phases" }));
/** A rail step the user can open now; one that is off is a disabled button with its reason as the tooltip. */
const railStep = (label: string) => rail().queryAllByRole("button", { name: new RegExp(`^${label}\\b`) }).find((button) => !(button as HTMLButtonElement).disabled) ?? null;
const heading = (name: string) => screen.findByRole("heading", { level: 1, name });
/** The footer's primary action: Next, or Review with the assistant on the findings. */
const primary = () => document.querySelector<HTMLButtonElement>(".footer-actions .button.primary")!;
const next = () => fireEvent.click(primary());
const back = () => fireEvent.click(screen.getByRole("button", { name: "Back" }));

/** A new mod starts empty, so both fields are typed before Next opens. */
function nameTheMod() {
  fireEvent.change(screen.getByLabelText("Mod name"), { target: { value: "Iron Dawn" } });
  fireEvent.change(screen.getByLabelText("Mod description"), { target: { value: "Balkan nations rise in 1936." } });
}

/** Home to the Git step of a new mod, with a description of its own. */
async function reachGit() {
  await renderSignedIn();
  fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await heading("Describe the mod");
  nameTheMod();
  next();
  await heading("Project identity");
  next();
  await heading("Coding clients");
  next();
  // Image generation is its own step between the coding clients and the parts list.
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).not.toBe("Coding clients"));
  if (screen.getByRole("heading", { level: 1 }).textContent === "Image generation") next();
  await heading("Choose what to install");
  next();
  await heading("Optional workflows");
  // Live testing, when ticked, and the integration check have screens of their own before Git.
  for (let step = 0; step < 4 && !screen.queryByRole("heading", { level: 1, name: "Choose Git setup" }); step += 1) {
    const before = screen.getByRole("heading", { level: 1 }).textContent;
    next();
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).not.toBe(before));
  }
  await heading("Choose Git setup");
  fireEvent.change(screen.getByLabelText("Default branch"), { target: { value: "develop" } });
}

describe("desktop setup: forward navigation after Back", () => {
  it("returns forward through the rail after Back, with what was entered kept", async () => {
    await reachGit();
    // Every earlier step can be reopened; nothing after Git has been reached.
    expect(railStep("Project")).toBeInTheDocument();
    expect(railStep("Install")).toBeNull();
    back();
    const workflows = await screen.findByRole("heading", { level: 1 });
    expect(workflows.textContent).not.toBe("Choose Git setup");
    // The step just left is visited and can be reopened, by keyboard as well.
    const git = railStep("Git");
    expect(git).toBeInTheDocument();
    expect(git?.closest("li")).toHaveClass("visited");
    expect(git?.closest("li")).not.toHaveAttribute("aria-current");
    git?.focus();
    expect(git).toHaveFocus();
    fireEvent.click(git!);
    await heading("Choose Git setup");
    expect(rail().getByText("Git").closest("li")).toHaveAttribute("aria-current", "step");
    expect(screen.getByLabelText("Default branch")).toHaveValue("develop");
  });

  it("offers Return to the furthest step after going back more than one step", async () => {
    await reachGit();
    back();
    await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: "Choose Git setup" })).toBeNull());
    // One step back, Next already leads there: no second button for it.
    expect(screen.queryByRole("button", { name: /^Return to/ })).toBeNull();
    fireEvent.click(railStep("Components")!);
    await heading("Coding clients");
    fireEvent.click(screen.getByRole("button", { name: "Return to Git" }));
    await heading("Choose Git setup");
    expect(screen.getByLabelText("Default branch")).toHaveValue("develop");
    // From the Project step, the description and everything after it are as they were.
    fireEvent.click(railStep("Project")!);
    await heading("Describe the mod");
    expect(screen.getByLabelText("Mod description")).toHaveValue("Balkan nations rise in 1936.");
    expect(railStep("Workflows")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Return to Git" }));
    await heading("Choose Git setup");
  });

  it("closes the later steps once the description they were built from changes", async () => {
    await reachGit();
    fireEvent.click(railStep("Project")!);
    await heading("Describe the mod");
    expect(railStep("Git")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Mod description"), { target: { value: "A different mod about the Pacific." } });
    for (const label of ["Components", "Workflows", "Git"]) {
      expect(railStep(label)).toBeNull();
      expect(rail().getByText(label).closest("li")).not.toHaveClass("visited");
    }
    expect(screen.queryByRole("button", { name: /^Return to/ })).toBeNull();
    // Moving on reaches them anew, one step at a time.
    next();
    await heading("Project identity");
    expect(railStep("Components")).toBeNull();
    expect(railStep("Git")).toBeNull();
  });

  it("starts over when the kind of setup changes on Home", async () => {
    await reachGit();
    fireEvent.click(railStep("Project")!);
    await heading("Describe the mod");
    back();
    await screen.findByRole("button", { name: /import existing mod/i });
    expect(railStep("Git")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /import existing mod/i }));
    expect(railStep("Git")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    expect(railStep("Components")).toBeNull();
    expect(railStep("Git")).toBeNull();
  });
});

describe("desktop import: the scan is kept on the way back and forward", () => {
  const snapshot = (root: string, scanId: string) => ({
    findings: [{ id: "descriptor.name", category: "descriptor", label: "Name", value: "Example", status: "accepted", confidence: 1, evidencePath: "descriptor.mod", evidenceExcerpt: "name=\"Example\"" }],
    scanId, projectRoot: root, partial: false, cancelled: false, limitsHit: [], completedAt: "2026-12-20T00:00:00Z", filesScanned: 3, directoriesScanned: 1, bytesRead: 120,
  }) as never;

  it("does not scan again when the user comes back forward, and does when the folder changes", async () => {
    vi.mocked(scanProject).mockImplementation(async (root) => snapshot(root, `scan-${vi.mocked(scanProject).mock.calls.length}`));
    await renderSignedIn();
    fireEvent.click(screen.getByRole("button", { name: /import existing mod/i }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\mods\\atlantis" } });
    next();
    await waitFor(() => expect(primary()).toBeEnabled());
    expect(scanProject).toHaveBeenCalledTimes(1);
    next();
    await heading("Confirm scan findings");
    next();
    await heading("Coding clients");
    // Back to the folder and forward again through Next: the finished scan is reused.
    back();
    await heading("Confirm scan findings");
    back();
    await waitFor(() => expect(primary()).toBeEnabled());
    back();
    expect(screen.getByLabelText("Project folder")).toHaveValue("C:\\mods\\atlantis");
    next();
    await waitFor(() => expect(primary()).toBeEnabled());
    expect(scanProject).toHaveBeenCalledTimes(1);
    fireEvent.click(railStep("Components")!);
    await heading("Coding clients");
    expect(scanProject).toHaveBeenCalledTimes(1);
    // Another folder: the Scan and later steps are closed, and Next scans the new folder.
    fireEvent.click(railStep("Project")!);
    fireEvent.change(screen.getByLabelText("Project folder"), { target: { value: "C:\\mods\\lemuria" } });
    expect(railStep("Scan")).toBeNull();
    expect(railStep("Components")).toBeNull();
    next();
    await waitFor(() => expect(scanProject).toHaveBeenCalledTimes(2));
    expect(vi.mocked(scanProject).mock.calls[1][0]).toBe("C:\\mods\\lemuria");
  });
});

describe("forward reach", () => {
  const state = (patch: Partial<WizardState>): WizardState => ({ ...initialState, ...patch });
  const visitedAll = (base: WizardState): WizardState => ({ ...base, visitedScreens: Object.fromEntries(setupPath(base).map((screen) => [screen, forwardSignature(screen, base)])) as Partial<Record<ScreenId, string>> });

  it("lists the later screens visited with the inputs they still have, and stops at a changed one", () => {
    const base = visitedAll(state({ screen: "components", description: "Balkans", selectedComponents: ["core.skills"] }));
    expect(forwardReach(base, () => true)).toEqual(setupPath(base).slice(setupPath(base).indexOf("components") + 1));
    expect(forwardReach({ ...base, description: "Pacific" }, () => true)).toEqual([]);
    expect(forwardReach({ ...base, sourceMode: "pinned_release" }, () => true)).toEqual([]);
    // A screen that cannot be left ends the list there.
    expect(forwardReach(base, (screen) => screen !== "workflows")).toEqual(["workflows"]);
  });

  it("unfolds only the pages of the step on screen, and opens the finished ones", () => {
    const base = state({ screen: "components", description: "Balkans" });
    expect(railPagesOf(base, [])).toEqual([
      { id: "environments", label: "Coding clients", state: "done", target: "environments" },
      { id: "image-generation", label: "Image generation", state: "done", target: "image-generation" },
      { id: "components", label: "Parts", state: "current", target: undefined },
    ]);
    // While something runs nothing opens, and a step with one page shows none.
    expect(railPagesOf(base, [], true).every((page) => page.target === undefined)).toBe(true);
    expect(railPagesOf({ ...base, screen: "git" }, [])).toEqual([]);
  });

  it("maps rail steps to screens only inside a setup", () => {
    const base = visitedAll(state({ screen: "workflows", description: "Balkans" }));
    const reach = forwardReach(base, () => true);
    const targets = railTargets(base, reach);
    expect(targets[0]).toBe("description");
    expect(targets).toContain("git");
    expect(railTargets({ ...base, screen: "update", maintenanceMode: "update" }, reach).every((target) => target === null)).toBe(true);
  });
});

describe("desktop setup: the rail as a way back, locked while files are written", () => {
  it("goes straight back to an earlier step from the review, with every choice kept", async () => {
    vi.mocked(buildInstallationPlanResult).mockResolvedValue({ value: { plan_id: "plan", operations: [], conflicts: [], generated_artifacts: [], external_actions: [] } as never });
    await reachGit();
    next();
    await heading("Review changes");
    fireEvent.click(railStep("Git")!);
    await heading("Choose Git setup");
    expect(screen.getByLabelText("Default branch")).toHaveValue("develop");
    fireEvent.click(railStep("Project")!);
    await heading("Describe the mod");
    expect(screen.getByLabelText("Mod description")).toHaveValue("Balkan nations rise in 1936.");
    // A step not reached yet is off and says why.
    const ready = rail().getByRole("button", { name: /^Ready/ });
    expect(ready).toBeDisabled();
    expect(ready).toHaveAttribute("title", "Not reached yet. Use Next to get here.");
    fireEvent.click(ready);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Describe the mod");
  });

  it("locks every rail step while the install runs, and says so", async () => {
    vi.mocked(buildInstallationPlanResult).mockResolvedValue({ value: { plan_id: "plan", operations: [], conflicts: [], generated_artifacts: [], external_actions: [] } as never });
    let finish: ((result: { value: unknown }) => void) | undefined;
    vi.mocked(applyInstallationResult).mockImplementation(() => new Promise((resolve) => { finish = resolve as (result: { value: unknown }) => void; }));
    await reachGit();
    next();
    await heading("Review changes");
    fireEvent.click(screen.getByRole("button", { name: "Prepare changes" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /start installation/i })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /start installation/i }));
    await heading("Installing components");
    await waitFor(() => expect(applyInstallationResult).toHaveBeenCalled());
    for (const label of ["Project", "Components", "Git", "Ready"]) {
      const step = rail().getByRole("button", { name: new RegExp(`^${label}`) });
      expect(step).toBeDisabled();
      expect(step).toHaveAttribute("title", "Locked while the install runs, so nothing interrupts it.");
    }
    fireEvent.click(rail().getByRole("button", { name: /^Project/ }));
    fireEvent.keyDown(document.body, { key: "ArrowLeft", altKey: true });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Installing components");
    await act(async () => finish?.({ value: null }));
  });
});

describe("desktop setup: keyboard shortcuts and focus", () => {
  it("goes back with Alt+Left and forward again with Alt+Right", async () => {
    await reachGit();
    fireEvent.keyDown(document.body, { key: "ArrowLeft", altKey: true });
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).not.toHaveTextContent("Choose Git setup"));
    fireEvent.keyDown(document.body, { key: "ArrowRight", altKey: true });
    await heading("Choose Git setup");
    expect(screen.getByLabelText("Default branch")).toHaveValue("develop");
    // Forward with nothing visited ahead does nothing.
    fireEvent.keyDown(document.body, { key: "ArrowRight", altKey: true });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Choose Git setup");
  });

  it("continues with Enter outside a text area, and never installs with it", async () => {
    vi.mocked(buildInstallationPlanResult).mockResolvedValue({ value: { plan_id: "plan", operations: [], conflicts: [], generated_artifacts: [], external_actions: [] } as never });
    await renderSignedIn();
    fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
    fireEvent.keyDown(document.body, { key: "Enter" });
    await heading("Describe the mod");
    nameTheMod();
    // Enter in the description is a new line, not Continue.
    fireEvent.keyDown(screen.getByLabelText("Mod description"), { key: "Enter" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Describe the mod");
    fireEvent.keyDown(screen.getByLabelText("Mod name"), { key: "Enter" });
    await heading("Project identity");
    // Image generation is its own step when the layout branch is in; Enter passes through it like any other.
    while (screen.getByRole("heading", { level: 1 }).textContent !== "Optional workflows") {
      const before = screen.getByRole("heading", { level: 1 }).textContent;
      fireEvent.keyDown(document.body, { key: "Enter" });
      await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).not.toBe(before));
    }
    while (screen.getByRole("heading", { level: 1 }).textContent !== "Choose Git setup") {
      const before = screen.getByRole("heading", { level: 1 }).textContent;
      fireEvent.keyDown(document.body, { key: "Enter" });
      await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).not.toBe(before));
    }
    fireEvent.keyDown(document.body, { key: "Enter" });
    await heading("Review changes");
    fireEvent.click(screen.getByRole("button", { name: "Prepare changes" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /start installation/i })).toBeEnabled());
    fireEvent.keyDown(document.body, { key: "Enter" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Review changes");
    expect(applyInstallationResult).not.toHaveBeenCalled();
  });

  it("moves focus to the new step's heading and scrolls its content to the top", async () => {
    const scrollTo = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollTo", { value: scrollTo, configurable: true, writable: true });
    try {
      await renderSignedIn();
      fireEvent.click(screen.getByRole("button", { name: /create new mod/i }));
      scrollTo.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      const title = await heading("Describe the mod");
      await waitFor(() => expect(title).toHaveFocus());
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 0 });
      expect(scrollTo.mock.contexts.at(-1)).toHaveClass("content-scroll");
      nameTheMod();
      next();
      await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Project identity" })).toHaveFocus());
    } finally {
      delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
    }
  });
});
