// Where the account server is: the build's VITE_HOI4_ACCOUNTS_URL when set,
// otherwise the public service, and a person can override it in settings.

export const API_PREFIX = "/api/v1";

/** The public account service (D-403). */
export const DEFAULT_SERVER_URL = "https://api.hoi4factory.app";

interface AccountsEnv { VITE_HOI4_ACCOUNTS_URL?: string }

/** The address baked in at build time, or the public service when the build names none. */
export function buildTimeServerUrl(): string {
  const env = (import.meta as unknown as { env?: AccountsEnv }).env;
  return normalizeServerUrl(env?.VITE_HOI4_ACCOUNTS_URL ?? "") ?? DEFAULT_SERVER_URL;
}

/** Accepts an address with or without a trailing slash or `/api/v1`. Returns null when it is not an http(s) address. */
export function normalizeServerUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  const path = url.pathname.replace(/\/+$/, "").replace(/\/api\/v1$/, "");
  return `${url.origin}${path}`;
}

/** The one config value both the client and the settings screen read. */
export class ServerConfig {
  private override: string | null;
  constructor(private readonly defaultUrl: string = buildTimeServerUrl(), override: string | null = null) {
    this.override = override ? normalizeServerUrl(override) : null;
  }
  /** The address in use, or an empty string when none is set up. */
  get url(): string {
    return this.override ?? this.defaultUrl;
  }
  /** The address used when no override is set: the build's address or the public service. */
  get builtInUrl(): string {
    return this.defaultUrl;
  }
  get configured(): boolean {
    return this.url !== "";
  }
  get overridden(): boolean {
    return this.override !== null;
  }
  /** Returns false when the address is not usable. An empty value goes back to the default. */
  setOverride(value: string | null): boolean {
    if (value === null || value.trim() === "") {
      this.override = null;
      return true;
    }
    const normalized = normalizeServerUrl(value);
    if (!normalized) return false;
    this.override = normalized;
    return true;
  }
}
