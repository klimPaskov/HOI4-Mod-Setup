// The values Setup uses when the account has saved no Setup default. These are
// the app's own defaults, not stored preferences: the account page and the
// Settings screen show them marked "(default)" and never save them. The same
// mapping is on the website (hoi4-factory deploy/site/src/account-prefs.js).

import freeAssistantConfig from "../free-assistant.json";
import type { ChoiceOption, SetupDefaultField, SetupDefaultKey } from "./setupDefaults";

const FREE_ASSISTANT = freeAssistantConfig as { endpoint: string | null; model: string };

/**
 * The default a single-choice Setup default shows when nothing is saved.
 * Source-backed:
 *   assistant          App.tsx aiProvider: free while src/free-assistant.json has an endpoint, else claude_account
 *   coding_client      src/ui/clients.ts DEFAULT_PRIMARY_CODING_ENVIRONMENT (claude_code)
 *   agent_permissions  src/lib/tauri.ts agent command permission default (run_without_asking)
 *   git_mode           App.tsx initialState gitMode (initialize)
 *   imagegen_route     the setup package manifest's default imagegen backend (chatgpt_login)
 *   portraits_route    App.tsx DEFAULT_PORTRAIT_PIPELINE provider (disabled)
 *   models_3d_route    src/tripo-route.ts effectiveTripoRoute (website)
 * The list keys (extra_clients, components, workflows) default to none.
 */
export const APP_SETUP_DEFAULTS: Readonly<Partial<Record<SetupDefaultKey, string>>> = {
  assistant: FREE_ASSISTANT.endpoint ? "free" : "claude_account",
  coding_client: "claude_code",
  agent_permissions: "run_without_asking",
  git_mode: "initialize",
  imagegen_route: "chatgpt_login",
  portraits_route: "disabled",
  models_3d_route: "mcp",
};

/** The default id when this edition offers it, otherwise null. */
export function setupDefaultOption(key: SetupDefaultKey, options: readonly ChoiceOption[]): string | null {
  const value = APP_SETUP_DEFAULTS[key];
  return value && options.some((option) => option.id === value) ? value : null;
}

/** The value a single-choice select shows: the saved one, else the app's default, else empty. */
export function shownSetupDefault(saved: string | null, defaultOption: string | null): string {
  return saved ?? defaultOption ?? "";
}

/** Whether the field is showing the app's default, which the UI marks "(default)". */
export function setupDefaultAtDefault(field: SetupDefaultField, saved: string | string[] | null, defaultOption: string | null): boolean {
  if (field.multiple) return saved === null;
  return defaultOption !== null && shownSetupDefault(typeof saved === "string" ? saved : null, defaultOption) === defaultOption;
}

/** What a single choice saves: the default (or nothing) is unset (null), never stored. */
export function setupDefaultChoiceToSave(value: string, defaultOption: string | null): string | null {
  return value && value !== defaultOption ? value : null;
}
