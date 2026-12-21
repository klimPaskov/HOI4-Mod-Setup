// Presentation helpers for the Setup assistant card's three modes (Free model,
// Your account, API key). They only classify providers and pick which provider
// a tile or a link switches to; saved provider ids and state stay unchanged.

import type { AiProviderId } from "./types";

export type AssistantMode = "free" | "account" | "apikey";

/** Providers that sign in through an installed account client. */
export const ACCOUNT_PROVIDERS: readonly AiProviderId[] = ["claude_account", "codex", "gemini_account", "grok_account"];

/** Providers driven by an API key (or a local/custom endpoint). */
export const API_KEY_PROVIDERS: readonly AiProviderId[] = ["claude", "gemini", "grok", "kimi", "glm", "deepseek", "openrouter", "local", "custom"];

export function isAccountProvider(provider: AiProviderId): boolean {
  return ACCOUNT_PROVIDERS.includes(provider);
}

export function assistantMode(provider: AiProviderId | undefined): AssistantMode {
  if (provider === "free") return "free";
  if (provider && isAccountProvider(provider)) return "account";
  return "apikey";
}

/** The API-key provider that matches an account provider, where one exists. */
export function apiKeyCounterpart(provider: AiProviderId): AiProviderId | null {
  if (provider === "claude_account") return "claude";
  if (provider === "gemini_account") return "gemini";
  if (provider === "grok_account") return "grok";
  return null;
}

/** The account provider that matches an API-key provider, where one exists. */
export function accountCounterpart(provider: AiProviderId): AiProviderId | null {
  if (provider === "claude") return "claude_account";
  if (provider === "gemini") return "gemini_account";
  if (provider === "grok") return "grok_account";
  return null;
}

/** The link row's wording under an account provider, or null where no API key exists (Codex). */
export function apiKeyLinkLabel(provider: AiProviderId): string | null {
  if (provider === "claude_account") return "Use an Anthropic API key instead";
  if (provider === "gemini_account") return "Use a Gemini API key instead";
  if (provider === "grok_account") return "Use a Grok API key instead";
  return null;
}

/** The primary sign-in button's wording for each account provider. */
export function accountSignInLabel(provider: AiProviderId): string {
  if (provider === "claude_account") return "Sign in to Claude";
  if (provider === "codex") return "Sign in with ChatGPT";
  if (provider === "gemini_account") return "Sign in with Google";
  if (provider === "grok_account") return "Sign in with xAI";
  return "Sign in";
}

export function modeTileLabel(mode: AssistantMode): string {
  return mode === "free" ? "Free model" : mode === "account" ? "Your account" : "API key";
}

export interface ProfileOption { id: AiProviderId; display_name: string }

/**
 * The provider a tile switches to: keeps the current provider when it already
 * belongs to that mode, uses its account/API-key counterpart when one exists,
 * and otherwise takes the first offered provider of that mode.
 */
export function providerForMode(mode: AssistantMode, current: AiProviderId, profiles: ProfileOption[]): AiProviderId {
  const offered = (provider: AiProviderId) => profiles.some((profile) => profile.id === provider);
  if (mode === "free") return "free";
  if (assistantMode(current) === mode && offered(current)) return current;
  if (mode === "account") {
    const counterpart = accountCounterpart(current);
    if (counterpart && offered(counterpart)) return counterpart;
    return profiles.find((profile) => isAccountProvider(profile.id))?.id ?? "claude_account";
  }
  const counterpart = apiKeyCounterpart(current);
  if (counterpart && offered(counterpart)) return counterpart;
  return profiles.find((profile) => !isAccountProvider(profile.id) && profile.id !== "free")?.id ?? "claude";
}
