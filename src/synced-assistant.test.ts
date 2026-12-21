import { afterEach, describe, expect, it } from "vitest";
import { initialState, providerSelectionPatch, syncedAssistantSafe, welcomeKeyDraft } from "./App";
import type { WizardState } from "./types";

afterEach(() => { welcomeKeyDraft.current = ""; });

const home = { ...initialState, screen: "welcome" } as WizardState;

describe("desktop: when the synced assistant may replace the local choice", () => {
  it("is safe on Home with nothing typed, picked or found", () => {
    expect(syncedAssistantSafe(home)).toBe(true);
  });

  it("never replaces the provider a key was typed for", () => {
    welcomeKeyDraft.current = "sk-typed";
    expect(syncedAssistantSafe(home)).toBe(false);
  });

  it("waits during a sign-in, after a model picked by hand, after an analysis and off Home", () => {
    expect(syncedAssistantSafe({ ...home, codexLoginPending: true })).toBe(false);
    expect(syncedAssistantSafe({ ...home, aiModelChoiceExplicit: true })).toBe(false);
    expect(syncedAssistantSafe({ ...home, codexAnalysisRecord: { analysis_id: "a" } } as unknown as WizardState)).toBe(false);
    expect(syncedAssistantSafe({ ...home, screen: "identity" } as WizardState)).toBe(false);
  });

  it("switches the provider with its own defaults, as picking it on Home does", () => {
    const patch = providerSelectionPatch("claude", [{ id: "claude", display_name: "Claude API key", protocol: "anthropic_messages", requires_credential: true, optimization_profile: "x", default_model: "m", default_reasoning_effort: "medium", default_endpoint: "https://e" }]);
    expect(patch).toMatchObject({ aiProvider: "claude", aiModel: "m", aiReasoningEffort: "medium", aiEndpoint: "https://e", aiAccount: null, aiModelChoiceExplicit: false });
  });
});
