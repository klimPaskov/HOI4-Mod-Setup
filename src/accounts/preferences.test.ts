import { describe, expect, it } from "vitest";
import { SETUP_PREFERENCE_KEYS, assistantPreferences, normalizePreferences, readAssistantPreference } from "./preferences";

describe("synced preference keys", () => {
  it("writes the setup assistant under one key, the same in both editions", () => {
    expect(assistantPreferences("free")).toEqual({ assistant: "free" });
    expect(assistantPreferences(undefined)).toEqual({});
    expect(SETUP_PREFERENCE_KEYS).toEqual(["assistant"]);
  });

  it("reads the desktop app's old aiProvider key as a fallback and drops it", () => {
    expect(readAssistantPreference({ aiProvider: "codex" })).toBe("codex");
    expect(normalizePreferences({ aiProvider: "codex", other: 1 })).toEqual({ assistant: "codex", other: 1 });
  });

  it("lets a present assistant key win over the old one", () => {
    expect(normalizePreferences({ aiProvider: "codex", assistant: "free" })).toEqual({ assistant: "free" });
    expect(readAssistantPreference({})).toBeNull();
  });

  it("returns the same object when there is nothing to migrate", () => {
    const value = { assistant: "claude" };
    expect(normalizePreferences(value)).toBe(value);
  });
});
