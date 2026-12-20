// A small typed client for the HOI4 account and sync API. It returns a result
// instead of throwing, so a screen can show the problem where it happened.

import { API_PREFIX, type ServerConfig } from "./config";

export interface Account {
  id: string;
  email: string;
  email_verified: boolean;
  display_name?: string | null;
  /** The profile picture's version, or null (or absent) for the plain initial. GET /account/picture?v=N. */
  picture_version?: number | null;
  github_linked?: boolean;
  /** False for an account that signs in with GitHub only. Absent from an older server: treat as true. */
  has_password?: boolean;
  created_at?: string;
  /** The linked Discord user, or null (or absent from an older server) when none is linked. */
  discord?: { user_id: string; username: string; linked_at?: string } | null;
  /** Whether ChaosX Bot may read this account's setup state. Off by default and off again after unlink. */
  support_sharing?: boolean;
}

/** The answer to a request for a new verification email. */
export interface ResendResult {
  sent: boolean;
  already_verified: boolean;
}

/** The profile picture the client sends: a square of this many pixels, at most PICTURE_LIMIT bytes (the server takes 64 KiB and 1024 px). */
export const PICTURE_SIZE = 256;
export const PICTURE_LIMIT = 64 * 1024;

export interface SyncProject {
  id: string;
  name: string;
  mod_folder: string;
  git_remote: string | null;
  config: Record<string, unknown>;
  preferences: Record<string, unknown>;
  version: number;
  created_at?: string;
  updated_at?: string;
  /** The scrubbed setup state the app wrote for help in Discord, or null until written. */
  support_state?: Record<string, unknown> | null;
}

/** What the app owns about a project. The server adds version and times. */
export type ProjectDraft = Omit<SyncProject, "version" | "created_at" | "updated_at" | "support_state">;

export interface PreferencesRecord {
  preferences: Record<string, unknown>;
  version: number;
  updated_at?: string;
}

export interface SessionInfo {
  id: string;
  created_at: string;
  last_seen_at: string;
  user_agent: string | null;
  current: boolean;
}

export type ApiErrorKind = "network" | "unauthenticated" | "conflict" | "mail_unavailable" | "rate_limited" | "server";

export interface ApiError {
  kind: ApiErrorKind;
  status: number;
  code: string;
  message: string;
  /** The server's stored record, present on a `version_conflict`. */
  current?: unknown;
  /** The request field the server refused (`affected_ids.field`), present on a bad value. */
  field?: string;
}

/** The profile fields a person can change. A field left out stays as it is. */
export interface ProfileChange {
  /** At most 80 characters. Empty goes back to the address's local part. */
  display_name?: string;
}

export type ApiResult<T> = { ok: true; value: T } | { ok: false; error: ApiError };

export interface SignInResult {
  account: Account;
  sessionToken: string;
  verificationEmailSent?: boolean;
}

export interface ClientOptions {
  config: Pick<ServerConfig, "url">;
  getToken: () => string | null;
  fetchImpl?: typeof fetch;
}

const NETWORK_MESSAGE = "Could not reach the account server. Check your connection and try again.";

function failure(status: number, body: unknown): ApiError {
  const root = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const envelope = (root.error && typeof root.error === "object" ? root.error : root) as Record<string, unknown>;
  const code = typeof envelope.code === "string" ? envelope.code : "unknown";
  const message = typeof envelope.message === "string" && envelope.message ? envelope.message : "The account server could not do that.";
  const current = root.current ?? envelope.current;
  const affected = envelope.affected_ids && typeof envelope.affected_ids === "object" ? envelope.affected_ids as Record<string, unknown> : {};
  const field = typeof affected.field === "string" ? affected.field : undefined;
  let kind: ApiErrorKind = "server";
  if (status === 401) kind = "unauthenticated";
  else if (status === 409 && code === "version_conflict") kind = "conflict";
  else if (code === "mail_unavailable") kind = "mail_unavailable";
  else if (status === 429) kind = "rate_limited";
  return { kind, status, code, message, ...(current !== undefined ? { current } : {}), ...(field !== undefined ? { field } : {}) };
}

export class AccountsClient {
  private readonly fetchImpl: typeof fetch;
  constructor(private readonly options: ClientOptions) {
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
  }

  private async call<T>(method: string, path: string, body?: unknown, parse: (json: unknown) => T = (json) => json as T, auth = true): Promise<ApiResult<T>> {
    const base = this.options.config.url;
    if (!base) return { ok: false, error: { kind: "network", status: 0, code: "not_configured", message: "No account server is set up in this build." } };
    const headers: Record<string, string> = { Accept: "application/json" };
    // A picture goes as its own bytes, everything else as JSON.
    const raw = typeof Blob !== "undefined" && body instanceof Blob;
    if (body !== undefined) headers["Content-Type"] = raw ? (body as Blob).type || "application/octet-stream" : "application/json";
    const token = this.options.getToken();
    if (auth && token) headers.Authorization = `Bearer ${token}`;
    let response: Response;
    try {
      response = await this.fetchImpl(`${base}${API_PREFIX}${path}`, { method, headers, body: body === undefined ? undefined : raw ? body as Blob : JSON.stringify(body) });
    } catch {
      return { ok: false, error: { kind: "network", status: 0, code: "network", message: NETWORK_MESSAGE } };
    }
    // An error body may be plain text (a 413 from the framework), so it is read as text and parsed only when it is JSON.
    let json: unknown = null;
    if (response.status !== 204) {
      try {
        const text = await response.text();
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
    }
    if (!response.ok) return { ok: false, error: failure(response.status, json) };
    return { ok: true, value: parse(json) };
  }

  /** One authenticated call to a path under the API prefix, for the chat widget. Answers the status and the JSON body, or status 0 when the server cannot be reached. */
  async request(method: string, path: string, body?: unknown): Promise<{ status: number; json: unknown }> {
    const result = await this.call<unknown>(method, path, body);
    if (result.ok) return { status: result.value === null || result.value === undefined ? 204 : 200, json: result.value };
    if (result.error.kind === "network") return { status: 0, json: null };
    return { status: result.error.status, json: { error: { code: result.error.code, message: result.error.message } } };
  }
  signUp(email: string, password: string, displayName?: string): Promise<ApiResult<SignInResult>> {
    return this.call("POST", "/auth/signup", { email, password, session_token: true, ...(displayName ? { display_name: displayName } : {}) }, toSignIn, false);
  }
  signIn(email: string, password: string): Promise<ApiResult<SignInResult>> {
    return this.call("POST", "/auth/signin", { email, password, session_token: true }, toSignIn, false);
  }
  /** The providers this server signs in with, in button order (GET /auth/providers). */
  socialProviders(): Promise<ApiResult<string[] | null>> {
    return this.call("GET", "/auth/providers", undefined, (json) => {
      const list = (json as { providers?: unknown } | null)?.providers;
      // null: the answer holds no list (an older server), so the buttons stay as they are.
      return Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : null;
    }, false);
  }
  /** Starts a Discord, Google or GitHub sign-in that comes back to `redirectUri`. Answers the provider's page. */
  startSocial(provider: string, redirectUri: string, codeChallenge: string): Promise<ApiResult<string>> {
    return this.call("POST", `/auth/${encodeURIComponent(provider)}/start`, { redirect_uri: redirectUri, code_challenge: codeChallenge, code_challenge_method: "S256" }, (json) => {
      const url = (json as { url?: unknown } | null)?.url;
      return typeof url === "string" ? url : "";
    }, false);
  }
  /** Redeems the hand-over code of a provider sign-in with its verifier. The answer is the one sign-in gives. */
  redeemHandoff(handoff: string, codeVerifier: string): Promise<ApiResult<SignInResult>> {
    return this.call("POST", "/auth/handoff", { handoff, code_verifier: codeVerifier, session_token: true }, toSignIn, false);
  }
  signOut(): Promise<ApiResult<null>> {
    return this.call("POST", "/auth/signout", undefined, () => null);
  }
  /** Ends every session of the account, this one included. */
  signOutAll(): Promise<ApiResult<null>> {
    return this.call("POST", "/auth/signout-all", undefined, () => null);
  }
  /** Sends the verification email again. The server allows 3 in 5 minutes and answers 429 after that. */
  resendVerification(): Promise<ApiResult<ResendResult>> {
    return this.call("POST", "/auth/resend-verification", undefined, (json) => {
      const body = (json ?? {}) as Partial<ResendResult>;
      return { sent: body.sent === true, already_verified: body.already_verified === true };
    });
  }
  me(): Promise<ApiResult<Account>> {
    return this.call("GET", "/auth/me", undefined, (json) => (json as { account: Account }).account);
  }
  /** Changes the display name or the avatar colour. Only the fields given are sent. */
  updateProfile(change: ProfileChange): Promise<ApiResult<Account>> {
    const body: Record<string, unknown> = {};
    if (change.display_name !== undefined) body.display_name = change.display_name;
    return this.call("PATCH", "/account/profile", body, (json) => (json as { account: Account }).account);
  }
  /** Saves the profile picture as its raw bytes: a square the client already resized (PICTURE_SIZE, webp or png). Answers the new version. */
  uploadPicture(picture: Blob): Promise<ApiResult<number>> {
    return this.call("PUT", "/account/picture", picture, (json) => Number((json as { picture_version: number }).picture_version));
  }
  removePicture(): Promise<ApiResult<null>> {
    return this.call("DELETE", "/account/picture", undefined, () => null);
  }
  /** The picture itself. Only its owner may read it, so it comes with the token, as a blob for an object URL. */
  async getPicture(version: number): Promise<Blob | null> {
    const base = this.options.config.url;
    const token = this.options.getToken();
    if (!base || !token) return null;
    try {
      const response = await this.fetchImpl(`${base}${API_PREFIX}/account/picture?v=${encodeURIComponent(String(version))}`, { method: "GET", headers: { Authorization: `Bearer ${token}` } });
      return response.ok ? await response.blob() : null;
    } catch {
      return null;
    }
  }
  requestPasswordReset(email: string): Promise<ApiResult<null>> {
    return this.call("POST", "/auth/password-reset/request", { email }, () => null, false);
  }
  confirmPasswordReset(token: string, password: string): Promise<ApiResult<null>> {
    return this.call("POST", "/auth/password-reset/confirm", { token, password }, () => null, false);
  }
  /** Confirms the email address from the token in the confirmation mail. Needs no sign-in. */
  verifyEmail(token: string): Promise<ApiResult<null>> {
    return this.call("POST", "/auth/verify-email", { token }, () => null, false);
  }
  changePassword(currentPassword: string, newPassword: string): Promise<ApiResult<null>> {
    return this.call("POST", "/account/password", { current_password: currentPassword, new_password: newPassword }, () => null);
  }
  listSessions(): Promise<ApiResult<SessionInfo[]>> {
    return this.call("GET", "/account/sessions", undefined, (json) => (json as { sessions: SessionInfo[] }).sessions);
  }
  revokeSession(id: string): Promise<ApiResult<null>> {
    return this.call("DELETE", `/account/sessions/${encodeURIComponent(id)}`, undefined, () => null);
  }
  exportAccount(): Promise<ApiResult<unknown>> {
    return this.call("GET", "/account/export");
  }
  /** An account with a password sends it. One without sends its own email to confirm. */
  deleteAccount(proof: { password: string } | { confirmEmail: string }): Promise<ApiResult<null>> {
    const body = "password" in proof ? { password: proof.password } : { confirm_email: proof.confirmEmail };
    return this.call("DELETE", "/account", body, () => null);
  }
  /** Starts the Discord link: the answer is the Discord page to open (scope `identify` only). 404 while accounts 0.4.0 is not live. */
  startDiscordLink(): Promise<ApiResult<string>> {
    return this.call("POST", "/account/discord/start", undefined, (json) => String((json as { url: string }).url));
  }
  unlinkDiscord(): Promise<ApiResult<null>> {
    return this.call("DELETE", "/account/discord", undefined, () => null);
  }
  /** Turns the ChaosX Bot sharing switch on or off. Turning it on without a linked Discord user answers 409 `discord_not_linked`. */
  setSupportSharing(enabled: boolean): Promise<ApiResult<Account>> {
    return this.call("PUT", "/account/support-sharing", { enabled }, (json) => (json as { account: Account }).account);
  }
  /** Writes a project's support state. Last write wins and the project's own version does not change. */
  putSupportState(projectId: string, supportState: Record<string, unknown>): Promise<ApiResult<{ support_state: unknown; updated_at: string }>> {
    return this.call("PUT", `/sync/projects/${encodeURIComponent(projectId)}/support-state`, { support_state: supportState });
  }
  listProjects(): Promise<ApiResult<SyncProject[]>> {
    return this.call("GET", "/sync/projects", undefined, (json) => (json as { projects: SyncProject[] }).projects);
  }
  putProject(draft: ProjectDraft, baseVersion: number): Promise<ApiResult<SyncProject>> {
    const { id, ...fields } = draft;
    return this.call("PUT", `/sync/projects/${encodeURIComponent(id)}`, { ...fields, base_version: baseVersion });
  }
  deleteProject(id: string, version: number): Promise<ApiResult<null>> {
    return this.call("DELETE", `/sync/projects/${encodeURIComponent(id)}?version=${version}`, undefined, () => null);
  }
  getPreferences(): Promise<ApiResult<PreferencesRecord>> {
    return this.call("GET", "/sync/preferences");
  }
  /** Changes single keys and leaves every other key as the server holds it, so the clients never overwrite each other. */
  patchPreferences(set: Record<string, unknown>, remove: string[] = []): Promise<ApiResult<PreferencesRecord>> {
    return this.call("PATCH", "/sync/preferences", { set, remove });
  }
  putPreferences(preferences: Record<string, unknown>, baseVersion: number): Promise<ApiResult<PreferencesRecord>> {
    return this.call("PUT", "/sync/preferences", { preferences, base_version: baseVersion });
  }
}

function toSignIn(json: unknown): SignInResult {
  const body = json as { account: Account; session_token?: string; verification_email_sent?: boolean };
  return {
    account: body.account,
    sessionToken: body.session_token ?? "",
    ...(body.verification_email_sent !== undefined ? { verificationEmailSent: body.verification_email_sent } : {}),
  };
}
