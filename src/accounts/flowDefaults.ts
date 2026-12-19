// The Setup defaults the desktop app's install flow reads (ACCOUNT-FIELDS.md).
// Each is applied to a new mod on Home, before the person reaches its screen,
// and only to a value the person has not changed on that screen. Every screen
// stays changeable. Signed out, nothing here runs and the flow is as before.

import { readChoice } from "./setupDefaults";
import type { SetupDefaultKey } from "./setupDefaults";

/** The keys the desktop flow reads today. A key joins this list only with its flow code and a test. */
export const DESKTOP_DEFAULT_KEYS = ["git_mode", "models_3d_route"] as const satisfies readonly SetupDefaultKey[];
export type DesktopDefaultKey = typeof DESKTOP_DEFAULT_KEYS[number];

/** The values a new mod offers for each key: the flow's own ids. */
export const DESKTOP_DEFAULT_VALUES: Record<DesktopDefaultKey, readonly string[]> = {
  // A new mod has no repository to keep, so "preserve" is not offered there.
  git_mode: ["initialize", "skip"],
  models_3d_route: ["mcp", "website"],
};

export interface FlowDefaultsState {
  screen: string;
  mode: "new" | "existing";
  gitMode: "initialize" | "preserve" | "skip";
  tripoRoute?: "mcp" | "website";
  /** The keys whose value came from the account, so their screens can say so. */
  accountDefaultKeys?: string[];
}

/** What a new mod takes from the account. */
export type FlowDefaultsPatch = Partial<Pick<FlowDefaultsState, "gitMode" | "tripoRoute" | "accountDefaultKeys">>;

/**
 * The change that makes a new mod start from the account's defaults, or null
 * when nothing changes. Only on Home with a new mod, so nothing the person
 * chose on a later screen is replaced.
 */
export function flowDefaultsPatch(preferences: Record<string, unknown>, state: FlowDefaultsState): FlowDefaultsPatch | null {
  if (state.screen !== "welcome" || state.mode !== "new") return null;
  const patch: FlowDefaultsPatch = {};
  const applied: string[] = [];
  const git = readChoice(preferences, "git_mode", DESKTOP_DEFAULT_VALUES.git_mode) as FlowDefaultsState["gitMode"] | null;
  const had = (key: string) => state.accountDefaultKeys?.includes(key) === true;
  if (git) { applied.push("git_mode"); if (git !== state.gitMode) patch.gitMode = git; }
  // A default removed from the account (or a sign-out) gives the flow's own default back.
  else if (had("git_mode") && state.gitMode !== "initialize") patch.gitMode = "initialize";
  const route = readChoice(preferences, "models_3d_route", DESKTOP_DEFAULT_VALUES.models_3d_route) as FlowDefaultsState["tripoRoute"] | null;
  if (route) { applied.push("models_3d_route"); if (route !== (state.tripoRoute ?? "mcp")) patch.tripoRoute = route; }
  else if (had("models_3d_route") && state.tripoRoute !== undefined) patch.tripoRoute = undefined;
  const before = [...(state.accountDefaultKeys ?? [])].sort().join(",");
  if (applied.sort().join(",") !== before) patch.accountDefaultKeys = applied;
  return Object.keys(patch).length ? patch : null;
}

/** Whether a screen's value is the account's default, which the screen then says in one small line. */
export function isAccountDefault(preferences: Record<string, unknown>, keys: readonly string[] | undefined, key: DesktopDefaultKey, value: string | undefined): boolean {
  if (!keys?.includes(key)) return false;
  return readChoice(preferences, key, DESKTOP_DEFAULT_VALUES[key]) === value;
}
