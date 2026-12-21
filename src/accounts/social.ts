// Sign-in with Discord, Google or GitHub: the account server's app flow
// (PKCE, RFC 7636, with a redirect to this device, RFC 8252).
//
// 1. The attempt makes a verifier only this app holds and a redirect address:
//    the desktop app's one-shot loopback listener (Rust), or the web edition's
//    own page (the verifier waits in this tab's sessionStorage).
// 2. POST /auth/{provider}/start with that address and the S256 challenge
//    answers the provider's page, which opens in the system browser (desktop)
//    or in this tab (web).
// 3. The server redirects back with a single-use hand-over code, or with
//    error=<provider>_<reason>.
// 4. POST /auth/handoff with the code and the verifier answers the same
//    session an email sign-in does, and the controller keeps it the same way.
//
// The code and the verifier are never logged, and the verifier is stored only
// by the web edition, in this tab's sessionStorage, until the tab comes back.

import type { ApiError } from "./client";
import type { AccountController } from "./session";
import { isTauriRuntime } from "../lib/tauri";

export type SocialProvider = "discord" | "google" | "github";

/** The server's button order. */
export const SOCIAL_PROVIDERS: readonly SocialProvider[] = ["discord", "google", "github"];

export const SOCIAL_LABELS: Record<SocialProvider, string> = { discord: "Discord", google: "Google", github: "GitHub" };

/** The server keeps a started sign-in for ten minutes; the app waits as long. */
export const SOCIAL_TIMEOUT_MS = 10 * 60_000;

export function isSocialProvider(value: unknown): value is SocialProvider {
  return typeof value === "string" && (SOCIAL_PROVIDERS as readonly string[]).includes(value);
}

/** How the browser came back. */
export type SocialOutcome =
  | { status: "signed_in"; handoff: string; code_verifier: string }
  | { status: "failed"; reason: string }
  | { status: "cancelled" }
  | { status: "timed_out" };

/** One sign-in in progress. Each edition has its own. */
export interface SocialAttempt {
  /** The redirect address and the S256 challenge for POST /auth/{provider}/start. */
  begin(): Promise<{ redirectUri: string; codeChallenge: string }>;
  /** Opens the provider's page. False when it could not, so the person copies the link instead. */
  open(url: string): Promise<boolean>;
  /** Waits for the browser to come back, at most ten minutes. */
  wait(): Promise<SocialOutcome>;
  /** Stops waiting. Safe to call at any time and more than once. */
  cancel(): Promise<void>;
}

export type SocialAttemptFactory = (provider: SocialProvider) => SocialAttempt;

type Invoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;

/** Desktop: the Rust loopback listener behind four commands (src-tauri/src/social_signin.rs). */
export function desktopAttempt(provider: SocialProvider, invoke: Invoke): SocialAttempt {
  let attempt: string | null = null;
  return {
    async begin() {
      const begun = await invoke<{ attempt: string; redirectUri: string; codeChallenge: string }>("account_social_begin", { provider });
      attempt = begun.attempt;
      return { redirectUri: begun.redirectUri, codeChallenge: begun.codeChallenge };
    },
    async open(url) {
      if (!attempt) return false;
      try {
        await invoke("account_social_open", { attempt, url });
        return true;
      } catch {
        return false;
      }
    },
    async wait() {
      if (!attempt) return { status: "cancelled" };
      return invoke<SocialOutcome>("account_social_wait", { attempt });
    },
    async cancel() {
      await invoke("account_social_cancel").catch(() => undefined);
    },
  };
}

/** Where the web edition keeps the sign-in it started, across the redirect. This tab only. */
export const SOCIAL_STORAGE_KEY = "hoi4-mod-setup-account-sign-in";
/** The query parameter that marks the return of a sign-in, with its state. */
export const SOCIAL_RETURN_PARAM = "account_signin";

interface SavedSignIn { provider: SocialProvider; state: string; verifier: string; startedAt: number }

type SessionStorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function base64Url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomText(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

/** base64url(SHA-256(verifier)): the 43 characters the server asks for. */
export async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

/** This page, without its query or fragment, with the return marker and state. */
export function webRedirectUri(pageUrl: string, state: string): string {
  const url = new URL(pageUrl);
  url.search = "";
  url.hash = "";
  url.searchParams.set(SOCIAL_RETURN_PARAM, state);
  return url.href;
}

function defaultStorage(): SessionStorageLike | null {
  try { return window.sessionStorage; } catch { return null; }
}

export interface WebAttemptOptions {
  pageUrl?: string;
  storage?: SessionStorageLike | null;
  navigate?: (url: string) => void;
}

/**
 * Web edition: the browser redirect. The verifier waits in this tab's
 * sessionStorage while the tab visits the provider; the server sends the tab
 * back to this page with the hand-over code, and the page redeems it on load
 * (`finishSocialReturn`).
 */
export function webAttempt(provider: SocialProvider, options: WebAttemptOptions = {}): SocialAttempt {
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  const navigate = options.navigate ?? ((url: string) => window.location.assign(url));
  const verifier = randomText(32);
  const state = randomText(16);
  let stop: (() => void) | null = null;
  return {
    async begin() {
      return { redirectUri: webRedirectUri(options.pageUrl ?? window.location.href, state), codeChallenge: await codeChallenge(verifier) };
    },
    async open(url) {
      const saved: SavedSignIn = { provider, state, verifier, startedAt: Date.now() };
      try {
        if (!storage) throw new Error("no storage");
        storage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(saved));
      } catch {
        // Without the verifier on return the sign-in cannot finish, so it does not start.
        throw "storage_blocked";
      }
      navigate(url);
      return true;
    },
    // The tab leaves for the provider; this resolves only when the person cancels first.
    wait() {
      return new Promise<SocialOutcome>((resolve) => { stop = () => resolve({ status: "cancelled" }); });
    },
    async cancel() {
      try { storage?.removeItem(SOCIAL_STORAGE_KEY); } catch { /* storage blocked */ }
      stop?.();
      stop = null;
    },
  };
}

function cleanReason(reason: string): string {
  return /^[a-z0-9_]{1,64}$/.test(reason) ? reason : "unknown";
}

/** The return of a web sign-in, read from the page's query. */
export interface SocialReturn { state: string; handoff: string | null; error: string | null }

export function readSocialReturn(search: string): SocialReturn | null {
  const query = new URLSearchParams(search);
  const state = query.get(SOCIAL_RETURN_PARAM);
  if (!state) return null;
  return { state, handoff: query.get("handoff"), error: query.get("error") };
}

let takenReturn: { value: SocialReturn | null } | null = null;

/**
 * Reads the return once and removes its parameters from the address, so a
 * reload or a shared address never repeats it and the code does not stay in
 * the address bar or the history entry.
 */
export function takeSocialReturn(location: Pick<Location, "search" | "pathname" | "hash"> = window.location, history: Pick<History, "replaceState"> = window.history): SocialReturn | null {
  if (takenReturn) return takenReturn.value;
  const value = readSocialReturn(location.search);
  takenReturn = { value };
  if (value) {
    const query = new URLSearchParams(location.search);
    for (const name of [SOCIAL_RETURN_PARAM, "handoff", "error"]) query.delete(name);
    const rest = query.toString();
    history.replaceState(null, "", `${location.pathname}${rest ? `?${rest}` : ""}${location.hash}`);
  }
  return value;
}

/** For tests: forget the return read so far. */
export function forgetSocialReturn(): void {
  takenReturn = null;
}

/** Finishes a web sign-in after the redirect. The saved verifier is removed whatever the outcome, so it works once. */
export async function finishSocialReturn(controller: AccountController, value: SocialReturn, storage: SessionStorageLike | null = defaultStorage(), now: number = Date.now()): Promise<SocialResult> {
  let saved: SavedSignIn | null = null;
  try {
    const text = storage?.getItem(SOCIAL_STORAGE_KEY) ?? null;
    storage?.removeItem(SOCIAL_STORAGE_KEY);
    const parsed = text ? JSON.parse(text) as Partial<SavedSignIn> : null;
    if (parsed && isSocialProvider(parsed.provider) && typeof parsed.state === "string" && typeof parsed.verifier === "string" && typeof parsed.startedAt === "number") saved = parsed as SavedSignIn;
  } catch {
    saved = null;
  }
  // Only the sign-in this tab started, within its ten minutes, may finish here (login CSRF).
  const fresh = saved !== null && now - saved.startedAt >= 0 && now - saved.startedAt <= SOCIAL_TIMEOUT_MS;
  if (!saved || !fresh || saved.state.length !== value.state.length || saved.state !== value.state) {
    return { ok: false, message: "This sign-in could not be matched to this browser tab. Start again." };
  }
  const provider = saved.provider;
  if (value.error) return { ok: false, message: socialProblem(provider, cleanReason(value.error)) };
  if (!value.handoff) return { ok: false, message: socialProblem(provider, "bad_response") };
  const result = await controller.redeemHandoff(value.handoff, saved.verifier);
  if (!result.ok) return { ok: false, message: socialApiProblem(provider, result.error) };
  return { ok: true };
}

let notice: string | null = null;

/** A problem to show on the next Sign in screen (a web sign-in that came back failed). */
export function setSocialNotice(message: string | null): void {
  notice = message;
}

export function takeSocialNotice(): string | null {
  const value = notice;
  notice = null;
  return value;
}

/** The attempt this edition uses. */
export const createSocialAttempt: SocialAttemptFactory = (provider) => {
  if (!isTauriRuntime()) return webAttempt(provider);
  let resolved: Promise<Invoke> | null = null;
  const invoke: Invoke = async (command, args) => {
    resolved ??= import("@tauri-apps/api/core").then((module) => module.invoke as Invoke);
    return (await resolved)(command, args);
  };
  return desktopAttempt(provider, invoke);
};

/** The words for a server reason (`discord_denied`) or error code (`google_not_configured`). */
export function socialProblem(provider: SocialProvider, code: string): string {
  const name = SOCIAL_LABELS[provider];
  const reason = code.startsWith(`${provider}_`) ? code.slice(provider.length + 1) : code;
  switch (reason) {
    case "denied": return `${name} sign-in was cancelled.`;
    case "state_mismatch":
    case "state_invalid": return `The ${name} sign-in expired or was already used. Start again.`;
    case "invalid_handoff": return "This sign-in expired or was already used. Start again.";
    case "not_configured": return `${name} sign-in is not available on this account server yet. Use your email address instead.`;
    case "email_unavailable": return `${name} did not share a verified email address. Verify your address at ${name} and try again, or use your email address.`;
    case "email_conflict": return `This email address belongs to an account linked to a different ${name} account. Sign in another way.`;
    case "already_linked": return `This ${name} account is already linked to another account.`;
    case "code_rejected": return `${name} did not accept the sign-in. Start again.`;
    case "unreachable": return `${name} could not be reached. Try again.`;
    case "bad_response": return `${name} sent an unexpected answer. Try again later.`;
    case "account_disabled": return "This account is disabled. Contact the maintainer if you think that is a mistake.";
    case "signup_closed": return "Sign-up is invite-only for now, and this address is not on the list yet.";
    case "rate_limited": return "Too many attempts. Wait a minute and try again.";
    case "timed_out": return `The ${name} sign-in took longer than ten minutes. Start again.`;
    case "storage_blocked": return "This browser blocks the storage the sign-in needs. Allow site data for this page, or use your email address.";
    case "redirect_refused": return `This account server does not accept ${name} sign-in from here. Use your email address instead.`;
    default: return `${name} sign-in did not finish. Try again.`;
  }
}

/** The words for a failed request to the account server during the flow. */
export function socialApiProblem(provider: SocialProvider, error: ApiError): string {
  if (error.kind === "network") return error.message;
  if (error.status === 429) return socialProblem(provider, "rate_limited");
  if (error.code === "invalid_request" && error.field === "redirect_uri") return socialProblem(provider, "redirect_refused");
  if (error.status === 404 && (error.code === "unknown" || error.code === "not_found")) return socialProblem(provider, "not_configured");
  return socialProblem(provider, error.code);
}

export type SocialResult = { ok: true } | { ok: false; cancelled: true } | { ok: false; cancelled?: false; message: string };

export interface SocialHooks {
  /** The provider's page is ready: show the waiting state with this link. */
  onWaiting?: (url: string, opened: boolean) => void;
}

/** Runs one sign-in from start to session. The attempt is cancelled on every failure, which closes its port. */
export async function signInWithProvider(controller: AccountController, provider: SocialProvider, attempt: SocialAttempt, hooks: SocialHooks = {}): Promise<SocialResult> {
  let begun: { redirectUri: string; codeChallenge: string };
  try {
    begun = await attempt.begin();
  } catch (error) {
    await attempt.cancel();
    return { ok: false, message: typeof error === "string" && error ? error : socialProblem(provider, "unknown") };
  }
  const started = await controller.client.startSocial(provider, begun.redirectUri, begun.codeChallenge);
  if (!started.ok || !started.value) {
    await attempt.cancel();
    return { ok: false, message: started.ok ? socialProblem(provider, "bad_response") : socialApiProblem(provider, started.error) };
  }
  let opened: boolean;
  try {
    opened = await attempt.open(started.value);
  } catch (error) {
    await attempt.cancel();
    return { ok: false, message: socialProblem(provider, typeof error === "string" ? error : "unknown") };
  }
  hooks.onWaiting?.(started.value, opened);
  let outcome: SocialOutcome;
  try {
    outcome = await attempt.wait();
  } catch (error) {
    await attempt.cancel();
    return { ok: false, message: typeof error === "string" && error ? error : socialProblem(provider, "unknown") };
  }
  if (outcome.status === "cancelled") return { ok: false, cancelled: true };
  if (outcome.status === "timed_out") return { ok: false, message: socialProblem(provider, "timed_out") };
  if (outcome.status === "failed") return { ok: false, message: socialProblem(provider, outcome.reason) };
  const result = await controller.redeemHandoff(outcome.handoff, outcome.code_verifier);
  if (!result.ok) return { ok: false, message: socialApiProblem(provider, result.error) };
  return { ok: true };
}
