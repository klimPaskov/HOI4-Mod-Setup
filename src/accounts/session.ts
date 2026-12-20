// The account session: the token store (one interface, two homes) and the
// controller the screens read. The desktop app keeps the token in the system
// key store through three narrow commands. The web edition keeps it in this
// browser's IndexedDB, as the source cache does, because the lint rule forbids
// localStorage writes.

import { AccountsClient, type Account, type ApiError, type ApiResult, type ProfileChange, type SignInResult } from "./client";
import { ServerConfig } from "./config";
import { isTauriRuntime } from "../lib/tauri";

export interface SessionStore {
  loadToken(): Promise<string | null>;
  saveToken(token: string): Promise<void>;
  clearToken(): Promise<void>;
  /** The server address a person set in settings, if any. */
  loadServerUrl(): Promise<string | null>;
  saveServerUrl(url: string | null): Promise<void>;
}

type Slot = "session" | "server_url";

export class MemorySessionStore implements SessionStore {
  private values = new Map<Slot, string>();
  loadSlot(slot: Slot): string | null { return this.values.get(slot) ?? null; }
  setSlot(slot: Slot, value: string | null): void { if (value === null) this.values.delete(slot); else this.values.set(slot, value); }
  async loadToken() { return this.loadSlot("session"); }
  async saveToken(token: string) { this.setSlot("session", token); }
  async clearToken() { this.setSlot("session", null); }
  async loadServerUrl() { return this.loadSlot("server_url"); }
  async saveServerUrl(url: string | null) { this.setSlot("server_url", url); }
}

type Invoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;

/** Desktop: the OS key store, through `account_secret_store`, `account_secret_read` and `account_secret_clear`. */
export class KeyStoreSessionStore implements SessionStore {
  constructor(private readonly invoke: Invoke) {}
  private read(name: Slot) { return this.invoke<string | null>("account_secret_read", { name }).catch(() => null); }
  private async write(name: Slot, value: string | null) {
    if (value) await this.invoke("account_secret_store", { name, value });
    else await this.invoke("account_secret_clear", { name });
  }
  loadToken() { return this.read("session"); }
  saveToken(token: string) { return this.write("session", token); }
  clearToken() { return this.write("session", null).catch(() => undefined); }
  loadServerUrl() { return this.read("server_url"); }
  saveServerUrl(url: string | null) { return this.write("server_url", url); }
}

const DATABASE = "hoi4-mod-setup-account";
const STORE = "kv";

/** Web: IndexedDB. If storage is blocked, the sign-in lasts until the page closes. */
export class BrowserSessionStore implements SessionStore {
  private fallback = new MemorySessionStore();
  private opened: Promise<IDBDatabase | null> | undefined;
  private open(): Promise<IDBDatabase | null> {
    this.opened ??= new Promise((resolve) => {
      try {
        const request = indexedDB.open(DATABASE, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.opened;
  }
  private async run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
    const database = await this.open();
    if (!database) return null;
    return new Promise((resolve) => {
      try {
        const request = action(database.transaction(STORE, mode).objectStore(STORE));
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  private async get(slot: Slot): Promise<string | null> {
    const stored = await this.run<unknown>("readonly", (store) => store.get(slot));
    return typeof stored === "string" ? stored : this.fallback.loadSlot(slot);
  }
  private async put(slot: Slot, value: string | null) {
    this.fallback.setSlot(slot, value);
    await this.run("readwrite", (store) => (value === null ? (store.delete(slot) as IDBRequest<unknown>) : (store.put(value, slot) as IDBRequest<unknown>)));
  }
  loadToken() { return this.get("session"); }
  saveToken(token: string) { return this.put("session", token); }
  clearToken() { return this.put("session", null); }
  loadServerUrl() { return this.get("server_url"); }
  saveServerUrl(url: string | null) { return this.put("server_url", url); }
}

/** Picks the store the same way the rest of the app picks its edition. */
export async function createSessionStore(): Promise<SessionStore> {
  if (isTauriRuntime()) {
    try {
      const module = await import("@tauri-apps/api/core");
      return new KeyStoreSessionStore(module.invoke as Invoke);
    } catch {
      // Fall through: the bridge is missing, so the sign-in lasts until the app closes.
      return new MemorySessionStore();
    }
  }
  return new BrowserSessionStore();
}

export type AuthState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "signed-in"; account: Account };

export type Listener = () => void;

export interface ControllerOptions {
  store: SessionStore;
  config?: ServerConfig;
  fetchImpl?: typeof fetch;
}

/** Holds the token and the signed-in account. Screens subscribe to it. */
export class AccountController {
  readonly config: ServerConfig;
  readonly client: AccountsClient;
  private token: string | null = null;
  private current: AuthState = { status: "loading" };
  private listeners = new Set<Listener>();
  private readonly store: SessionStore;

  constructor(options: ControllerOptions) {
    this.store = options.store;
    this.config = options.config ?? new ServerConfig();
    this.client = new AccountsClient({ config: this.config, getToken: () => this.token, fetchImpl: options.fetchImpl });
  }

  get state(): AuthState { return this.current; }
  getToken(): string | null { return this.token; }
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  private set(state: AuthState) {
    this.current = state;
    for (const listener of [...this.listeners]) listener();
  }

  /** Reads the saved server address and token, then checks the token with the server. Offline keeps the sign-in. */
  async start(): Promise<void> {
    const savedUrl = await this.store.loadServerUrl();
    if (savedUrl) this.config.setOverride(savedUrl);
    this.token = await this.store.loadToken();
    if (!this.token) { this.set({ status: "signed-out" }); return; }
    const me = await this.client.me();
    if (me.ok) this.set({ status: "signed-in", account: me.value });
    else if (me.error.kind === "unauthenticated") await this.forget();
    else this.set({ status: "signed-in", account: { id: "", email: "", email_verified: false } });
  }

  async setServerUrl(value: string | null): Promise<boolean> {
    if (!this.config.setOverride(value)) return false;
    await this.store.saveServerUrl(this.config.overridden ? this.config.url : null);
    return true;
  }

  private async adopt(result: ApiResult<SignInResult>): Promise<ApiResult<SignInResult>> {
    if (!result.ok) return result;
    if (!result.value.sessionToken) {
      return { ok: false, error: { kind: "server", status: 200, code: "no_session_token", message: "The account server did not return a sign-in for this app." } };
    }
    this.token = result.value.sessionToken;
    await this.store.saveToken(this.token);
    this.set({ status: "signed-in", account: result.value.account });
    return result;
  }

  async signIn(email: string, password: string) { return this.adopt(await this.client.signIn(email, password)); }
  async signUp(email: string, password: string, displayName?: string) { return this.adopt(await this.client.signUp(email, password, displayName)); }
  /** Finishes a Discord, Google or GitHub sign-in: the session is kept exactly as an email sign-in's. */
  async redeemHandoff(handoff: string, codeVerifier: string) { return this.adopt(await this.client.redeemHandoff(handoff, codeVerifier)); }

  /** Signs out here even when the server cannot be reached. */
  async signOut(): Promise<void> {
    if (this.token) await this.client.signOut();
    await this.forget();
  }

  /**
   * Ends every session of the account on the server, then signs out here.
   * Returns the server's problem and stays signed in when it refused or could not be reached.
   */
  async signOutEverywhere(): Promise<ApiResult<null>> {
    const result = await this.client.signOutAll();
    // 401: the session had already ended, so everything is signed out anyway.
    if (result.ok || result.error.kind === "unauthenticated") { await this.forget(); return { ok: true, value: null }; }
    return result;
  }

  /** The token is gone or refused: go back to signed out. */
  async forget(): Promise<void> {
    this.token = null;
    await this.store.clearToken();
    this.set({ status: "signed-out" });
  }

  async refreshAccount(): Promise<void> {
    const me = await this.client.me();
    if (me.ok) this.set({ status: "signed-in", account: me.value });
    else if (me.error.kind === "unauthenticated") await this.forget();
  }

  /** Saves a profile change and shows the account the server returns. */
  async updateProfile(change: ProfileChange): Promise<ApiResult<Account>> {
    const result = await this.client.updateProfile(change);
    if (result.ok) this.set({ status: "signed-in", account: result.value });
    else await this.noteError(result.error);
    return result;
  }

  /** Saves the profile picture, or removes it with null, and shows the account with its new picture version. */
  async setPicture(picture: Blob | null): Promise<ApiResult<number | null>> {
    let result: ApiResult<number | null> = picture ? await this.client.uploadPicture(picture) : await this.client.removePicture();
    // DELETE of a picture that is already gone (404) leaves the account without one, which is what was asked.
    if (!picture && !result.ok && result.error.status === 404) result = { ok: true, value: null };
    if (result.ok && this.current.status === "signed-in") {
      // The bytes just sent are the picture at its new version, kept for display and for Undo.
      if (picture && result.value != null) this.keepPicture(result.value, picture);
      this.set({ status: "signed-in", account: { ...this.current.account, picture_version: result.value } });
    }
    else if (!result.ok) await this.noteError(result.error);
    return result;
  }

  private pictures = new Map<string, Promise<string | null>>();
  private pictureBlobs = new Map<string, Blob>();
  private pictureKey(version: number) { return `${this.current.status === "signed-in" ? this.current.account.id : ""}:${version}`; }
  private keepPicture(version: number, blob: Blob) {
    const key = this.pictureKey(version);
    this.pictureBlobs.set(key, blob);
    this.pictures.set(key, Promise.resolve(typeof URL.createObjectURL === "function" ? URL.createObjectURL(blob) : null));
  }
  /**
   * The bytes of the picture at one version, when this app has them in memory.
   * The server keeps only the current picture, so Undo sends these bytes again
   * instead of asking the server for an older version.
   */
  pictureBytes(version: number): Blob | null { return this.pictureBlobs.get(this.pictureKey(version)) ?? null; }
  /** An object URL of the account's picture at one version, fetched once and kept with its bytes. */
  pictureUrl(version: number): Promise<string | null> {
    const key = this.pictureKey(version);
    let url = this.pictures.get(key);
    if (!url) {
      url = this.client.getPicture(version).then((blob) => {
        if (!blob) return null;
        this.pictureBlobs.set(key, blob);
        return typeof URL.createObjectURL === "function" ? URL.createObjectURL(blob) : null;
      });
      this.pictures.set(key, url);
      // A failed fetch is tried again next time.
      void url.then((value) => { if (!value) this.pictures.delete(key); });
    }
    return url;
  }

  /** Call after any request that can return 401 so an ended session shows as signed out. */
  async noteError(error: ApiError): Promise<void> {
    if (error.kind === "unauthenticated") await this.forget();
  }
}
