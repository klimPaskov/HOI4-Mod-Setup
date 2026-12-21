// The keys Setup keeps in the account's synced preferences. The server reads no
// key itself, so these are the contract between the desktop app and the web
// edition. Both write through assistantPreferences, so they write one key set.

/** The setup assistant's provider id, such as "free", "claude" or "openrouter". */
export const ASSISTANT_PREFERENCE = "assistant";
/** The desktop app's old name for the same choice. Read once, never written. */
export const LEGACY_ASSISTANT_PREFERENCE = "aiProvider";

/** Every key Setup writes into the synced preferences. */
export const SETUP_PREFERENCE_KEYS = [ASSISTANT_PREFERENCE] as const;

/** The preferences Setup writes for the chosen setup assistant. */
export function assistantPreferences(provider: string | null | undefined): Record<string, unknown> {
  return provider ? { [ASSISTANT_PREFERENCE]: provider } : {};
}

/**
 * Moves the old `aiProvider` key to `assistant`, so an account saved by an older
 * desktop app reads the same as a new one. A present `assistant` wins.
 */
export function normalizePreferences(preferences: Record<string, unknown>): Record<string, unknown> {
  if (!(LEGACY_ASSISTANT_PREFERENCE in preferences)) return preferences;
  const { [LEGACY_ASSISTANT_PREFERENCE]: legacy, ...rest } = preferences;
  if (typeof rest[ASSISTANT_PREFERENCE] !== "string" && typeof legacy === "string" && legacy) rest[ASSISTANT_PREFERENCE] = legacy;
  return rest;
}

/** The synced setup assistant, or null when none is saved. */
export function readAssistantPreference(preferences: Record<string, unknown>): string | null {
  const value = normalizePreferences(preferences)[ASSISTANT_PREFERENCE];
  return typeof value === "string" && value ? value : null;
}

/**
 * The synced assistant to switch to, or null to keep this device's choice:
 * only a different provider this edition can use, and only when switching
 * loses nothing the person typed (`safe`).
 */
export function assistantToApply(preferences: Record<string, unknown>, current: string | null | undefined, usable: (id: string) => boolean, safe: boolean): string | null {
  const next = readAssistantPreference(preferences);
  if (!next || next === current || !safe || !usable(next)) return null;
  return next;
}
