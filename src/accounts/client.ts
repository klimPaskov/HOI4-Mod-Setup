// A small typed client for the HOI4 account and sync API. It returns a result
// instead of throwing, so a screen can show the problem where it happened.

import { API_PREFIX, type ServerConfig } from "./config";

export interface Account {
  id: string;
  email: string;
  email_verified: boolean;
  display_name?: string | null;
  github_linked?: boolean;
  created_at?: string;
}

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
}

/** What the app owns about a project. The server adds version and times. */
export type ProjectDraft = Omit<SyncProject, "version" | "created_at" | "updated_at">;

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
  let kind: ApiErrorKind = "server";
  if (status === 401) kind = "unauthenticated";
  else if (status === 409 && code === "version_conflict") kind = "conflict";
  else if (code === "mail_unavailable") kind = "mail_unavailable";
  else if (status === 429) kind = "rate_limited";
  return { kind, status, code, message, ...(current !== undefined ? { current } : {}) };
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
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const token = this.options.getToken();
    if (auth && token) headers.Authorization = `Bearer ${token}`;
    let response: Response;
    try {
      response = await this.fetchImpl(`${base}${API_PREFIX}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch {
      return { ok: false, error: { kind: "network", status: 0, code: "network", message: NETWORK_MESSAGE } };
    }
    let json: unknown = null;
    if (response.status !== 204) {
      try {
        json = await response.json();
      } catch {
        json = null;
      }
    }
    if (!response.ok) return { ok: false, error: failure(response.status, json) };
    return { ok: true, value: parse(json) };
  }

  signUp(email: string, password: string, displayName?: string): Promise<ApiResult<SignInResult>> {
    return this.call("POST", "/auth/signup", { email, password, session_token: true, ...(displayName ? { display_name: displayName } : {}) }, toSignIn, false);
  }
  signIn(email: string, password: string): Promise<ApiResult<SignInResult>> {
    return this.call("POST", "/auth/signin", { email, password, session_token: true }, toSignIn, false);
  }
  signOut(): Promise<ApiResult<null>> {
    return this.call("POST", "/auth/signout", undefined, () => null);
  }
  me(): Promise<ApiResult<Account>> {
    return this.call("GET", "/auth/me", undefined, (json) => (json as { account: Account }).account);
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
