// The support state: what Setup writes with a synced project so ChaosX Bot can
// see where a setup got stuck, when the person allowed it (accounts contract,
// section 4). One builder serves the desktop app and the web edition, and the
// text of Copy diagnostics goes through the same scrubbing. Scrubbing is the
// client's duty before anything is written.

import type { ProjectDraft } from "./client";

export const SUPPORT_STATE_SCHEMA = 1;
export const SUPPORT_STATE_LIMIT = 32 * 1024;
export const LAST_ERRORS = 10;

/** Errors before a mod folder is chosen belong to no mod yet. They go up under this one fixed entry, which goes away once a mod is chosen. */
export const EARLY_SETUP_ID = "setup_start";
export function earlySetupDraft(): ProjectDraft {
  return { id: EARLY_SETUP_ID, name: "Setup, before a mod was chosen", mod_folder: "", git_remote: null, config: {}, preferences: {} };
}

const REMOVED = "[removed]";

/** Removes home paths (to ~), the user name, email addresses, tokens and keys, and the credentials of remote URLs. */
export function scrubText(input: string, userName?: string): string {
  let text = input;
  // Credentials inside a URL (https://user:token@host/...) go first, so the host stays readable.
  text = text.replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+(?::[^\s/@]*)?@/gi, "$1");
  // Home folders: Windows, macOS and Linux. The user name goes with them.
  text = text.replace(/[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'`]+/gi, "~");
  text = text.replace(/\/Users\/[^/\s"'`]+/g, "~");
  text = text.replace(/\/home\/[^/\s"'`]+/g, "~");
  text = text.replace(/\\\\Users\\\\[^\\\s"'`]+/gi, "~");
  text = text.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]");
  // Named secrets: key=value, key: value, and an Authorization header.
  text = text.replace(/\b(authorization\s*[:=]\s*(?:bearer|basic)\s+)[^\s"']+/gi, `$1${REMOVED}`);
  text = text.replace(/\b(bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, `$1${REMOVED}`);
  text = text.replace(/\b((?:api[_-]?key|token|secret|password|passwd|access[_-]?key|session)[\w-]*\s*["']?\s*[:=]\s*["']?)[^\s"',;&]+/gi, `$1${REMOVED}`);
  // Well-known token shapes, and any long unbroken mixed string that can only be a key.
  text = text.replace(/\b(?:sk|pk|rk|ghp|gho|ghu|ghs|github_pat|xox[abp]|AIza|glpat|hf)[-_][A-Za-z0-9_-]{10,}/g, REMOVED);
  text = text.replace(/\bAIza[A-Za-z0-9_-]{20,}/g, REMOVED);
  text = text.replace(/\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}\b/g, REMOVED);
  if (userName && userName.length >= 3) {
    const escaped = userName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    text = text.replace(new RegExp(escaped, "gi"), "~");
  }
  return text;
}

/** One recorded error: when, at which step, a short signature and the scrubbed message. */
export interface SupportError { at: string; step: string; signature: string; message: string }

/** The signature is the first CODE-LIKE word of the message (NODE_UNSUPPORTED), or ERROR. */
export function errorSignature(message: string): string {
  return /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/.exec(message)?.[0] ?? "ERROR";
}

/** Adds an error to the list: the same message twice in a row counts once, and only the last ten stay. */
export function recordError(list: SupportError[], step: string, message: string, now: Date = new Date()): SupportError[] {
  const clean = scrubText(message).slice(0, 500);
  if (!clean.trim()) return list;
  const last = list[list.length - 1];
  if (last && last.message === clean && last.step === step) return list;
  return [...list, { at: now.toISOString(), step, signature: errorSignature(message), message: clean }].slice(-LAST_ERRORS);
}

export interface SupportInput {
  edition: "desktop" | "web";
  appVersion: string;
  os: { family: "windows" | "macos" | "linux" | "web"; version?: string; arch?: string };
  goal?: string;
  step: string;
  stepsDone: string[];
  status: "in_progress" | "installed" | "failed";
  components: Array<{ id: string; chosen: boolean; installed_version?: string | null }>;
  clients: Array<{ id: string; version?: string | null }>;
  errors: SupportError[];
  /** The text Copy diagnostics copies (desktop). It is scrubbed here and kept short. */
  diagnosticsText?: string | null;
  updatedAt?: Date;
}

/** The support state of the contract, scrubbed, at most 32 KiB. */
export function buildSupportState(input: SupportInput): Record<string, unknown> {
  const state: Record<string, unknown> = {
    schema: SUPPORT_STATE_SCHEMA,
    edition: input.edition,
    app_version: input.appVersion,
    os: { family: input.os.family, version: input.os.version ?? "", arch: input.os.arch ?? "" },
    goal: scrubText(input.goal ?? "").slice(0, 300),
    step: input.step,
    steps_done: input.stepsDone,
    status: input.status,
    components: input.components.map((component) => ({ id: component.id, chosen: component.chosen, installed_version: component.installed_version ?? null })),
    clients: input.clients.map((client) => ({ id: client.id, version: client.version ?? null })),
    last_errors: input.errors.slice(-LAST_ERRORS).map((error) => ({ ...error, message: scrubText(error.message) })),
    diagnostics: input.diagnosticsText ? { log: scrubText(input.diagnosticsText).slice(-4000) } : {},
    updated_at: (input.updatedAt ?? new Date()).toISOString(),
  };
  // The server refuses more than 32 KiB, so the free-form part goes first.
  if (JSON.stringify(state).length > SUPPORT_STATE_LIMIT) state.diagnostics = {};
  if (JSON.stringify(state).length > SUPPORT_STATE_LIMIT) state.goal = "";
  return state;
}

/** The text Copy diagnostics copies is scrubbed by the same function the support state uses. */
export function scrubDiagnostics(text: string): string {
  return scrubText(text);
}

export interface SupportWriterOptions {
  put: (projectId: string, state: Record<string, unknown>) => Promise<unknown>;
  /** The state could not be stored after a second try, or null once it is stored. */
  onResult?: (problem: string | null) => void;
  delayMs?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/** The waits before a failed write is tried again. The first is short: the project itself may just be on its way. */
const RETRY_DELAYS = [3_000, 20_000, 60_000, 300_000];

/** What an answer of the server says went wrong, or null. */
function problemOf(answer: unknown): string | null {
  const result = answer as { ok?: boolean; error?: { message?: string } } | null | undefined;
  return result && result.ok === false ? result.error?.message || "The account server could not do that." : null;
}

/** Writes the latest state after a quiet moment. A failed write is tried again and then reported. It never blocks or breaks the flow. */
export function createSupportWriter(options: SupportWriterOptions) {
  const delay = options.delayMs ?? 1500;
  const set = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clear = options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  let handle: unknown = null;
  let pending: { projectId: string; state: Record<string, unknown> } | null = null;
  let tries = 0;
  let stopped = 0;
  const flush = async () => {
    handle = null;
    const next = pending;
    pending = null;
    if (!next) return;
    const run = stopped;
    let problem: string | null;
    try { problem = problemOf(await options.put(next.projectId, next.state)); } catch (error) { problem = error instanceof Error ? error.message : String(error); }
    if (run !== stopped) return;
    if (problem === null) { tries = 0; options.onResult?.(null); return; }
    if (tries > 0) options.onResult?.(problem);
    // A newer state is already waiting with its own timer.
    if (pending || tries >= RETRY_DELAYS.length) return;
    pending = next;
    handle = set(() => { void flush(); }, RETRY_DELAYS[tries]);
    tries += 1;
  };
  return {
    schedule(projectId: string, state: Record<string, unknown>) {
      pending = { projectId, state };
      tries = 0;
      if (handle !== null) clear(handle);
      handle = set(() => { void flush(); }, delay);
    },
    flush,
    cancel() { if (handle !== null) clear(handle); handle = null; pending = null; tries = 0; stopped += 1; },
  };
}
