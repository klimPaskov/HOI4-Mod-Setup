// The Setup defaults kept in the account's synced preferences, one snake_case
// key each. src/ui/accounts/ACCOUNT-FIELDS.md is the one list of keys, labels
// and values. A key is offered on the account page only where the edition's
// install flow reads it (the host passes its fields), so no setting is shown
// that changes nothing.

import { ASSISTANT_PREFERENCE, normalizePreferences } from "./preferences";

export const SETUP_DEFAULT_KEYS = [
  ASSISTANT_PREFERENCE,
  "coding_client",
  "extra_clients",
  "agent_permissions",
  "components",
  "workflows",
  "git_mode",
  "imagegen_route",
  "portraits_route",
  "models_3d_route",
  "mod_folder",
] as const;
export type SetupDefaultKey = typeof SETUP_DEFAULT_KEYS[number];

/** One choice of a field: the value stored in the account and the name this edition shows for it. */
export interface ChoiceOption { id: string; label: string }

/** A Setup default the host's install flow reads, with the choices this edition offers. */
export interface SetupDefaultField {
  key: SetupDefaultKey;
  options: ChoiceOption[];
  /** A list of ids (extra clients, components, workflows) instead of one. */
  multiple?: boolean;
}

/** The stored value of one key: a string for a single choice, a list for a multiple one, or null when none is saved. */
export function readSetupDefault(preferences: Record<string, unknown>, key: SetupDefaultKey, multiple = false): string | string[] | null {
  const value = normalizePreferences(preferences)[key];
  if (multiple) return Array.isArray(value) && value.every((item) => typeof item === "string") ? value as string[] : null;
  return typeof value === "string" && value ? value : null;
}

/** A single-choice default, only when it is one of the ids this edition offers. */
export function readChoice(preferences: Record<string, unknown>, key: SetupDefaultKey, offered: readonly string[]): string | null {
  const value = readSetupDefault(preferences, key);
  return typeof value === "string" && offered.includes(value) ? value : null;
}

/** A list default, keeping only the ids this edition offers. Null when none is saved. */
export function readList(preferences: Record<string, unknown>, key: SetupDefaultKey, offered: readonly string[]): string[] | null {
  const value = readSetupDefault(preferences, key, true);
  return Array.isArray(value) ? value.filter((id) => offered.includes(id)) : null;
}

/** One key as a per-key change (PATCH /sync/preferences): set it, or remove it for null or an empty choice. */
export function setupDefaultChange(key: SetupDefaultKey, value: string | string[] | null): [Record<string, unknown>, string[]] {
  const empty = value === null || value === "" || (Array.isArray(value) && value.length === 0 && key !== "extra_clients");
  return empty ? [{}, [key]] : [{ [key]: value }, []];
}

/** The preferences with one key set, or removed for null. Every other key is kept, because other clients share the object. */
export function withSetupDefault(preferences: Record<string, unknown>, key: SetupDefaultKey, value: string | string[] | null): Record<string, unknown> {
  const next = { ...normalizePreferences(preferences) };
  if (value === null || value === "" || (Array.isArray(value) && value.length === 0 && key !== "extra_clients")) delete next[key];
  else next[key] = value;
  return next;
}
