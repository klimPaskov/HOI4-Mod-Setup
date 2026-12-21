import { describe, expect, it } from "vitest";
import { SETUP_PREFERENCE_KEYS, assistantPreferences, assistantToApply, normalizePreferences, readAssistantPreference } from "./preferences";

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

describe("applying the synced assistant", () => {
  const usable = (id: string) => ["free", "claude", "openrouter"].includes(id);
  it("switches to a different provider this edition can use when it is safe", () => {
    expect(assistantToApply({ assistant: "openrouter" }, "free", usable, true)).toBe("openrouter");
    expect(assistantToApply({ aiProvider: "claude" }, "free", usable, true)).toBe("claude");
  });
  it("keeps the local choice for a provider this edition cannot use, when unsafe, or when nothing differs", () => {
    expect(assistantToApply({ assistant: "codex" }, "free", usable, true)).toBeNull();
    expect(assistantToApply({ assistant: "openrouter" }, "free", usable, false)).toBeNull();
    expect(assistantToApply({ assistant: "free" }, "free", usable, true)).toBeNull();
    expect(assistantToApply({}, "free", usable, true)).toBeNull();
  });
});
