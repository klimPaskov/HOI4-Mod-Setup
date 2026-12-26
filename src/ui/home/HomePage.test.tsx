import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../App";
import { findInterruptedTransaction, forgetProject, knownProjectCover, knownProjects, openInCodingEnvironment, rememberProjectUse, scanProject, type KnownProject } from "../../lib/tauri";
import { resetHomeCache } from "./HomePage";

vi.mock("../../lib/tauri", async () => {
  const actual = await vi.importActual<typeof import("../../lib/tauri")>("../../lib/tauri");
  return { ...actual, checkForAppUpdate: vi.fn(async () => ({ value: null })), findInterruptedTransaction: vi.fn(), forgetProject: vi.fn(), knownProjectCover: vi.fn(), knownProjects: vi.fn(), openInCodingEnvironment: vi.fn(), rememberProjectUse: vi.fn(), scanProject: vi.fn(), readAiAccount: vi.fn(async (provider: string, model: string) => ({ available: true, authenticated: true, provider, model, auth_mode: "claude_account", usage_limited: false })), readCodexAccount: vi.fn(async () => null), homeToolVersions: vi.fn(async () => []), previewSourceManifestResult: vi.fn(async () => ({ value: null })) };
});

function mod(name: string, patch: Partial<KnownProject> = {}): KnownProject {
  return { project_root: `C:/mods/${name}`, shown_path: `mods/${name}`, name, last_used: new Date().toISOString(), clients: ["codex"], primary_client: "codex", state: "ready", interrupted: null, source_commit: null, ...patch };
}

beforeEach(() => {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  resetHomeCache();
  vi.mocked(knownProjectCover).mockResolvedValue(null);
  vi.mocked(findInterruptedTransaction).mockResolvedValue(null);
  vi.mocked(forgetProject).mockResolvedValue({ value: undefined });
});

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  cleanup();
  vi.clearAllMocks();
});

describe("desktop Home", () => {
  it("opens a mod in its own coding client and remembers the use", async () => {
    vi.mocked(knownProjects).mockResolvedValue({ value: [mod("Iron Meridian")] });
    vi.mocked(openInCodingEnvironment).mockResolvedValue({ opened: true, message: "Codex opened." });
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Open in Codex: Iron Meridian" }));
    expect(await screen.findByText("Codex opened.")).toBeInTheDocument();
    expect(openInCodingEnvironment).toHaveBeenCalledWith("C:/mods/Iron Meridian", "codex");
    expect(rememberProjectUse).toHaveBeenCalledWith("C:/mods/Iron Meridian");
  });

  it("names the button of a stopped setup by what its journal allows, and removes it from the list only", async () => {
    const stopped = (name: string, action?: string) => mod(name, { state: "interrupted", interrupted: { transaction_id: "t", state: "applying", action } });
    vi.mocked(knownProjects).mockResolvedValue({ value: [stopped("One", "resume"), stopped("Two", "rollback"), stopped("Three", "discard_staging"), stopped("Four")] });
    render(<App />);
    for (const name of ["Continue setup: One", "Undo changes: Two", "Start again: Three", "Manage Four"]) expect(await screen.findByRole("button", { name })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove Two from the list" }));
    await vi.waitFor(() => expect(screen.queryByRole("article", { name: "Two" })).not.toBeInTheDocument());
    expect(forgetProject).toHaveBeenCalledWith("C:/mods/Two");
  });

  it("lets only the last click count when two mods are scanned at once", async () => {
    vi.mocked(knownProjects).mockResolvedValue({ value: [mod("First"), mod("Second")] });
    const done: Record<string, (value: never) => void> = {};
    vi.mocked(scanProject).mockImplementation((root) => new Promise((resolve) => { done[root] = resolve; }));
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Manage First" }));
    fireEvent.click(screen.getByRole("button", { name: "Manage Second" }));
    const scan = { findings: [], partial: false, cancelled: false } as never;
    await act(async () => { done["C:/mods/First"](scan); });
    expect(screen.getByRole("heading", { level: 1, name: "Your mods" })).toBeInTheDocument();
    await act(async () => { done["C:/mods/Second"](scan); });
    expect(await screen.findAllByText(/Second/)).not.toHaveLength(0);
    expect(screen.queryByRole("heading", { level: 1, name: "Your mods" })).not.toBeInTheDocument();
    expect(rememberProjectUse).toHaveBeenCalledTimes(1);
    expect(rememberProjectUse).toHaveBeenCalledWith("C:/mods/Second");
  });

  it("opens the recovery of the stopped mod", async () => {
    vi.mocked(knownProjects).mockResolvedValue({ value: [mod("Winter Crown", { state: "interrupted", interrupted: { transaction_id: "t", state: "applying", action: "resume" } })] });
    vi.mocked(findInterruptedTransaction).mockResolvedValue({ transaction_id: "t", state: "applying", recovery: { resume_allowed: true, rollback_allowed: false, discard_staging_allowed: false, recommended_action: "resume", project_apply_started: false }, stages: [], operations: [] } as never);
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Continue setup: Winter Crown" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Installation was interrupted" })).toBeInTheDocument();
    expect(findInterruptedTransaction).toHaveBeenCalledWith("C:/mods/Winter Crown");
  });

  it("offers no Open for a folder that is gone or has lost its record, and sets the second up again", async () => {
    vi.mocked(knownProjects).mockResolvedValue({ value: [mod("Amber Coast", { state: "missing" }), mod("Pale Harbor", { state: "unrecorded" })] });
    render(<App />);
    expect(await screen.findByText(/Setup has no record of this mod/)).toBeInTheDocument();
    expect(screen.getByText("Folder not found:")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Open in/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Set up Pale Harbor again" }));
    expect(within(screen.getByRole("navigation", { name: "Setup phases" })).getByText("Scan")).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByLabelText("Project folder")).toHaveValue("C:/mods/Pale Harbor");
  });

  it("keeps New mod and Import when the list cannot be read", async () => {
    vi.mocked(knownProjects).mockResolvedValue({ value: null, error: "The list file could not be read." });
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Your mods could not be loaded");
    expect(screen.getByRole("button", { name: "New mod" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Import a mod" })).toBeEnabled();
  });
});
