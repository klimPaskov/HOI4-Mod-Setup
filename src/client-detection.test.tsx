import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CODING_ENVIRONMENTS, CodingEnvironments, codingEnvironmentDetectionPatch } from "./App";
import { detectCodingEnvironments } from "./lib/tauri";
import type { WizardState } from "./types";

vi.mock("./lib/tauri", async () => {
  const actual = await vi.importActual<typeof import("./lib/tauri")>("./lib/tauri");
  return { ...actual, detectCodingEnvironments: vi.fn() };
});

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  cleanup();
  vi.clearAllMocks();
});

// 1.0 click audit: the app asked which coding client to use even when only one was installed.
describe("coding clients found on this computer", () => {
  it("selects the found clients for a new mod, the first as primary", () => {
    const patch = codingEnvironmentDetectionPatch({ mode: "new" }, ["codex", "opencode"], CODING_ENVIRONMENTS);
    expect(patch).toMatchObject({ clientsOnComputer: ["codex", "opencode"], primaryCodingEnvironment: "codex", additionalCodingEnvironments: ["opencode"] });
  });

  it("never overrides a choice the user made, or an existing mod's recorded clients", () => {
    expect(codingEnvironmentDetectionPatch({ mode: "new", codingEnvironmentsChosen: true }, ["codex"], CODING_ENVIRONMENTS)).toEqual({ clientsOnComputer: ["codex"] });
    expect(codingEnvironmentDetectionPatch({ mode: "existing" }, ["codex"], CODING_ENVIRONMENTS)).toEqual({ clientsOnComputer: ["codex"] });
  });

  it("keeps the default when nothing known is found", () => {
    expect(codingEnvironmentDetectionPatch({ mode: "new" }, ["unknown_client"], CODING_ENVIRONMENTS)).toEqual({ clientsOnComputer: ["unknown_client"] });
  });

  it("keeps a found client whose card loads later, so Gemini CLI shows as found once the kit list arrives", () => {
    expect(codingEnvironmentDetectionPatch({ mode: "new" }, ["gemini_cli"], CODING_ENVIRONMENTS.filter((option) => option.id !== "gemini_cli")).clientsOnComputer).toEqual(["gemini_cli"]);
  });

  it("marks found clients and pre-selects them on the step", async () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    vi.mocked(detectCodingEnvironments).mockResolvedValue(["codex"]);
    function Step() {
      const [state, setState] = useState({ mode: "new", primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: [] } as unknown as WizardState);
      return <CodingEnvironments state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
    }
    render(<Step />);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /^Codex/ })).toBeChecked());
    expect(screen.getByRole("checkbox", { name: /^Claude Code/ })).not.toBeChecked();
    expect(screen.getAllByText("Found on this computer")).toHaveLength(1);
    expect(detectCodingEnvironments).toHaveBeenCalledTimes(1);
  });
});
