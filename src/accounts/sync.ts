// Sync that only adds. Setup works fully signed out and this module does
// nothing then. Signed in, it pulls on start and on demand and pushes each
// change with the version it was based on. A change that meets a newer one on
// the server is kept next to it as a conflict and waits for a person's choice:
// nothing is ever overwritten silently. Changes made offline wait in the saved
// snapshot (a dirty flag per record) and go out when the server is back.
//
// Pure logic: the client, the saved snapshot and the clock are injected.

import type { ApiError, PreferencesRecord, ProjectDraft, SyncProject } from "./client";
import { EARLY_SETUP_ID } from "./supportState";
import { copyName } from "./copyName";
import { normalizePreferences } from "./preferences";

export interface SyncClientLike {
  listProjects(): Promise<Result<SyncProject[]>>;
  putProject(draft: ProjectDraft, baseVersion: number): Promise<Result<SyncProject>>;
  deleteProject(id: string, version: number): Promise<Result<null>>;
  getPreferences(): Promise<Result<PreferencesRecord>>;
  putPreferences(preferences: Record<string, unknown>, baseVersion: number): Promise<Result<PreferencesRecord>>;
  /** Per-key change (PATCH /sync/preferences). A client without it falls back to the whole-object PUT. */
  patchPreferences?(set: Record<string, unknown>, remove?: string[]): Promise<Result<PreferencesRecord>>;
}
type Result<T> = { ok: true; value: T } | { ok: false; error: ApiError };

export interface LocalProjectState {
  draft: ProjectDraft;
  baseVersion: number;
  dirty: boolean;
  deleted: boolean;
  /** When this device last changed the project, so a conflict can date both sides. */
  changedAt?: string;
}
export interface ProjectConflict { local: ProjectDraft; remote: SyncProject; /** When this device changed its version. */ localChangedAt?: string }
export interface PreferencesConflict { local: Record<string, unknown>; remote: PreferencesRecord }

export interface SyncSnapshot {
  projects: Record<string, LocalProjectState>;
  conflicts: Record<string, ProjectConflict>;
  preferences: { value: Record<string, unknown>; baseVersion: number; dirty: boolean };
  preferencesConflict: PreferencesConflict | null;
  lastSyncedAt: string | null;
  /**
   * Single-key changes made offline, replayed as one PATCH {set, remove} when
   * the server is back. Never a whole-object PUT, which another device's or
   * the site's PATCH would turn into a conflict. Absent in older snapshots.
   */
  preferencesPatch?: PreferencesPatch | null;
}

/** Keys to set and keys to remove, the body of PATCH /sync/preferences. */
export interface PreferencesPatch { set: Record<string, unknown>; remove: string[] }

/** Adds a later change on top of an earlier one: the later one wins per key. */
export function combinePatch(earlier: PreferencesPatch | null | undefined, set: Record<string, unknown>, remove: string[]): PreferencesPatch {
  const next: PreferencesPatch = { set: { ...(earlier?.set ?? {}) }, remove: [...(earlier?.remove ?? [])] };
  for (const [key, value] of Object.entries(set)) { next.set[key] = value; next.remove = next.remove.filter((item) => item !== key); }
  for (const key of remove) { delete next.set[key]; if (!next.remove.includes(key)) next.remove.push(key); }
  return next;
}

function applyPatch(value: Record<string, unknown>, patch: PreferencesPatch | null | undefined): Record<string, unknown> {
  if (!patch) return value;
  const next = { ...value, ...patch.set };
  for (const key of patch.remove) delete next[key];
  return next;
}

export interface SyncStore {
  load(): Promise<SyncSnapshot | null>;
  save(snapshot: SyncSnapshot): Promise<void>;
}

export class MemorySyncStore implements SyncStore {
  saved: SyncSnapshot | null = null;
  async load() { return this.saved ? structuredClone(this.saved) : null; }
  async save(snapshot: SyncSnapshot) { this.saved = structuredClone(snapshot); }
}

export type SyncStatus =
  | { kind: "signed-out" }
  | { kind: "idle" }
  | { kind: "syncing" }
  | { kind: "synced"; at: string }
  | { kind: "offline"; queued: number }
  | { kind: "conflict"; count: number }
  | { kind: "error"; message: string };

export type ConflictChoice = "mine" | "theirs" | "both";

export interface SyncDeps {
  client: SyncClientLike;
  store: SyncStore;
  isSignedIn: () => boolean;
  now?: () => Date;
  newId?: () => string;
  /** The server refused the sign-in (it ended elsewhere). */
  onUnauthenticated?: () => void;
}

function emptySnapshot(): SyncSnapshot {
  return { projects: {}, conflicts: {}, preferences: { value: {}, baseVersion: 0, dirty: false }, preferencesConflict: null, lastSyncedAt: null };
}

function draftOf(project: SyncProject): ProjectDraft {
  return { id: project.id, name: project.name, mod_folder: project.mod_folder, git_remote: project.git_remote, config: project.config, preferences: project.preferences };
}

/** JSON with object keys sorted, so equal content compares equal whatever the key order. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/** Equal content is never a conflict: two devices that hold the same values agree. */
export function sameContent(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}

function sameDraft(local: ProjectDraft, remote: SyncProject): boolean {
  return sameContent({ ...local, git_remote: local.git_remote ?? null }, { ...draftOf(remote), git_remote: remote.git_remote ?? null });
}

export class SyncEngine {
  private snapshot: SyncSnapshot = emptySnapshot();
  private loaded = false;
  private syncing = false;
  private offline = false;
  private lastError: string | null = null;
  private supportProblem: string | null = null;
  private listeners = new Set<() => void>();
  private chain: Promise<unknown> = Promise.resolve();
  private readonly now: () => Date;
  private readonly newId: () => string;

  constructor(private readonly deps: SyncDeps) {
    this.now = deps.now ?? (() => new Date());
    this.newId = deps.newId ?? (() => crypto.randomUUID());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  private notify() { for (const listener of [...this.listeners]) listener(); }

  /** Loads the saved snapshot. Call once when the app starts. */
  async init(): Promise<void> {
    this.snapshot = (await this.deps.store.load()) ?? emptySnapshot();
    this.loaded = true;
    this.notify();
  }

  status(): SyncStatus {
    if (!this.deps.isSignedIn()) return { kind: "signed-out" };
    if (this.syncing) return { kind: "syncing" };
    const conflicts = Object.keys(this.snapshot.conflicts).length + (this.snapshot.preferencesConflict ? 1 : 0);
    if (conflicts > 0) return { kind: "conflict", count: conflicts };
    if (this.offline) return { kind: "offline", queued: this.queued() };
    if (this.lastError) return { kind: "error", message: this.lastError };
    if (this.supportProblem) return { kind: "error", message: `Your setup state could not be saved to your account. ${this.supportProblem}` };
    if (this.snapshot.lastSyncedAt) return { kind: "synced", at: this.snapshot.lastSyncedAt };
    return { kind: "idle" };
  }

  /** The setup state is written apart from the projects. Its failure shows in the same status line. */
  noteSupport(problem: string | null): void {
    if (problem === this.supportProblem) return;
    this.supportProblem = problem;
    this.notify();
  }

  /** Changes waiting to go to the server. */
  queued(): number {
    const projects = Object.values(this.snapshot.projects).filter((state) => state.dirty).length;
    return projects + (this.snapshot.preferences.dirty || this.snapshot.preferencesPatch ? 1 : 0);
  }
  /** The projects this device holds, not counting ones deleted and waiting to be sent. */
  projects(): ProjectDraft[] {
    return Object.values(this.snapshot.projects).filter((state) => !state.deleted && state.draft.id !== EARLY_SETUP_ID).map((state) => state.draft);
  }
  preferences(): Record<string, unknown> { return this.snapshot.preferences.value; }
  conflicts(): Array<{ id: string } & ProjectConflict> {
    return Object.entries(this.snapshot.conflicts).map(([id, conflict]) => ({ id, ...conflict }));
  }
  preferencesConflict(): PreferencesConflict | null { return this.snapshot.preferencesConflict; }
  /** True when the preferences hold the account's stored value: synced once, nothing waiting to go up, no conflict. */
  preferencesSettled(): boolean {
    const prefs = this.snapshot.preferences;
    return prefs.baseVersion > 0 && !prefs.dirty && !this.snapshot.preferencesPatch && !this.snapshot.preferencesConflict;
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.chain.then(work, work);
    this.chain = run.catch(() => undefined);
    return run;
  }
  private async persist() {
    await this.deps.store.save(this.snapshot);
    this.notify();
  }

  /** Signed out, these do nothing. Setup keeps working from its own files. */
  async setProject(draft: ProjectDraft): Promise<void> {
    if (!this.deps.isSignedIn() || !this.loaded) return;
    const existing = this.snapshot.projects[draft.id];
    const changedAt = this.now().toISOString();
    this.snapshot.projects[draft.id] = { draft, baseVersion: existing?.baseVersion ?? 0, dirty: true, deleted: false, changedAt };
    const conflict = this.snapshot.conflicts[draft.id];
    if (conflict) { conflict.local = draft; conflict.localChangedAt = changedAt; }
    await this.persist();
    await this.push();
  }

  async removeProject(id: string): Promise<void> {
    if (!this.deps.isSignedIn() || !this.loaded) return;
    const state = this.snapshot.projects[id];
    if (!state) return;
    if (state.baseVersion === 0) delete this.snapshot.projects[id];
    else this.snapshot.projects[id] = { ...state, dirty: true, deleted: true };
    delete this.snapshot.conflicts[id];
    await this.persist();
    await this.push();
  }

  async setPreferences(value: Record<string, unknown>): Promise<void> {
    if (!this.deps.isSignedIn() || !this.loaded) return;
    value = normalizePreferences(value);
    // The same value as the stored one is no change, so a value taken from the account is never sent back.
    if (!this.snapshot.preferences.dirty && !this.snapshot.preferencesConflict && sameContent(value, this.snapshot.preferences.value)) return;
    this.snapshot.preferences = { ...this.snapshot.preferences, value, dirty: true };
    if (this.snapshot.preferencesConflict) this.snapshot.preferencesConflict.local = value;
    await this.persist();
    await this.push();
  }

  /**
   * Changes single keys on the server (PATCH), so the desktop app, the web
   * edition and the site never overwrite each other's keys. Offline the change
   * is queued per key and goes out as one PATCH {set, remove} when the server
   * is back. Answers "saved", "queued", or the server's problem.
   */
  async changePreferences(set: Record<string, unknown>, remove: string[] = []): Promise<"saved" | "queued" | ApiError> {
    if (!this.deps.isSignedIn() || !this.loaded) return "queued";
    if (!this.deps.client.patchPreferences) {
      // A client without PATCH (an older test double) keeps the whole-object path.
      const value = applyPatch(this.snapshot.preferences.value, { set, remove });
      await this.setPreferences(value);
      return this.offline ? "queued" : "saved";
    }
    this.snapshot.preferencesPatch = combinePatch(this.snapshot.preferencesPatch, set, remove);
    this.snapshot.preferences = { ...this.snapshot.preferences, value: applyPatch(this.snapshot.preferences.value, { set, remove }) };
    if (this.snapshot.preferencesConflict) this.snapshot.preferencesConflict.local = applyPatch(this.snapshot.preferencesConflict.local, { set, remove });
    await this.persist();
    // In the same queue as sync, so a PATCH never overtakes a pull or a push.
    return this.enqueue(() => this.sendPatch());
  }

  /** Sends the queued single-key changes as one PATCH. */
  private async sendPatch(): Promise<"saved" | "queued" | ApiError> {
    const patch = this.deps.client.patchPreferences;
    const sent = this.snapshot.preferencesPatch;
    if (!patch || !sent) return "saved";
    const result = await patch.call(this.deps.client, sent.set, sent.remove);
    if (result.ok) {
      this.offline = false;
      // The server's merged object is the account's value now. Changes queued while it was on its way stay on top.
      const now = this.snapshot.preferencesPatch;
      const later = now === sent ? null : now ?? null;
      this.snapshot.preferencesPatch = later;
      const merged = normalizePreferences(result.value.preferences ?? {});
      // A whole-object change still waiting keeps its own value until its PUT.
      if (!this.snapshot.preferences.dirty) this.snapshot.preferences = { value: applyPatch(merged, later), baseVersion: result.value.version, dirty: false };
      await this.persist();
      return "saved";
    }
    if (result.error.kind === "network") {
      this.offline = true;
      this.notify();
      return "queued";
    }
    if (result.error.kind === "unauthenticated") this.deps.onUnauthenticated?.();
    // A refused change is dropped from the queue so it is not sent again and again.
    if (this.snapshot.preferencesPatch === sent) this.snapshot.preferencesPatch = null;
    await this.persist();
    return result.error;
  }

  /** After signing in: upload the projects this device already has, as new records. Existing ones are never replaced. */
  async adoptLocal(drafts: ProjectDraft[], preferences?: Record<string, unknown>): Promise<void> {
    if (!this.deps.isSignedIn() || !this.loaded) return;
    for (const draft of drafts) {
      if (this.snapshot.projects[draft.id]) continue;
      this.snapshot.projects[draft.id] = { draft, baseVersion: 0, dirty: true, deleted: false };
    }
    if (preferences && !this.snapshot.preferences.dirty && this.snapshot.preferences.baseVersion === 0) {
      preferences = normalizePreferences(preferences);
      this.snapshot.preferences = { value: preferences, baseVersion: 0, dirty: Object.keys(preferences).length > 0 };
    }
    await this.persist();
  }

  /** Pull then push. Safe to call as often as wanted. */
  sync(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.deps.isSignedIn() || !this.loaded) return;
      await this.run(async () => {
        if (await this.pullNow()) await this.pushNow();
      });
    });
  }
  pull(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.deps.isSignedIn() || !this.loaded) return;
      await this.run(() => this.pullNow().then(() => undefined));
    });
  }
  push(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.deps.isSignedIn() || !this.loaded) return;
      await this.run(() => this.pushNow().then(() => undefined));
    });
  }

  private async run(work: () => Promise<void>) {
    this.syncing = true;
    this.lastError = null;
    this.notify();
    try {
      await work();
    } finally {
      this.syncing = false;
      await this.persist();
    }
  }

  /** True when the server answered, so the caller may go on. */
  private async handle(error: ApiError): Promise<void> {
    if (error.kind === "network") this.offline = true;
    else if (error.kind === "unauthenticated") this.deps.onUnauthenticated?.();
    else this.lastError = error.message;
  }

  private async pullNow(): Promise<boolean> {
    const listed = await this.deps.client.listProjects();
    if (!listed.ok) { await this.handle(listed.error); return false; }
    this.offline = false;
    const remoteIds = new Set<string>();
    for (const remote of listed.value) {
      remoteIds.add(remote.id);
      const local = this.snapshot.projects[remote.id];
      if (!local) {
        this.snapshot.projects[remote.id] = { draft: draftOf(remote), baseVersion: remote.version, dirty: false, deleted: false };
      } else if (!local.dirty) {
        if (remote.version !== local.baseVersion) this.snapshot.projects[remote.id] = { draft: draftOf(remote), baseVersion: remote.version, dirty: false, deleted: false };
      } else if (remote.version !== local.baseVersion && sameDraft(local.draft, remote) && !local.deleted) {
        this.snapshot.projects[remote.id] = { draft: draftOf(remote), baseVersion: remote.version, dirty: false, deleted: false };
        delete this.snapshot.conflicts[remote.id];
      } else if (remote.version !== local.baseVersion) {
        this.snapshot.conflicts[remote.id] = { local: local.draft, remote, localChangedAt: local.changedAt };
        if (local.deleted) this.snapshot.projects[remote.id] = { ...local, deleted: false };
      } else if (this.snapshot.conflicts[remote.id]) {
        this.snapshot.conflicts[remote.id].remote = remote;
      }
    }
    for (const [id, local] of Object.entries(this.snapshot.projects)) {
      if (remoteIds.has(id) || local.baseVersion === 0) continue;
      // Gone from the server. Keep this copy and send it again as a new record.
      if (local.deleted) delete this.snapshot.projects[id];
      else this.snapshot.projects[id] = { ...local, baseVersion: 0, dirty: true };
    }
    const prefs = await this.deps.client.getPreferences();
    if (!prefs.ok) { await this.handle(prefs.error); return false; }
    const local = this.snapshot.preferences;
    // An account saved by an older app reads under today's keys, so it is not a conflict.
    // An old key on the server marks the record dirty, so the next push stores it under today's keys.
    const remote = { ...prefs.value, preferences: normalizePreferences(prefs.value.preferences ?? {}) };
    const legacy = remote.preferences !== prefs.value.preferences;
    if (!local.dirty) {
      if (remote.version !== local.baseVersion) this.snapshot.preferences = { value: applyPatch(remote.preferences, this.snapshot.preferencesPatch), baseVersion: remote.version, dirty: legacy };
    } else if (remote.version !== local.baseVersion) {
      if (sameContent(local.value, remote.preferences)) {
        this.snapshot.preferences = { value: remote.preferences, baseVersion: remote.version, dirty: legacy };
        this.snapshot.preferencesConflict = null;
      } else {
        this.snapshot.preferencesConflict = { local: local.value, remote };
      }
    }
    this.snapshot.lastSyncedAt = this.now().toISOString();
    return true;
  }

  private async pushNow(): Promise<boolean> {
    for (const [id, state] of Object.entries({ ...this.snapshot.projects })) {
      if (!state.dirty || this.snapshot.conflicts[id]) continue;
      if (state.deleted) {
        const result = await this.deps.client.deleteProject(id, state.baseVersion);
        if (result.ok || result.error.status === 404) delete this.snapshot.projects[id];
        else if (result.error.kind === "conflict") this.keepBoth(id, state, result.error.current);
        else { await this.handle(result.error); if (result.error.kind === "network" || result.error.kind === "unauthenticated") return false; }
        continue;
      }
      const sent = state.draft;
      const result = await this.deps.client.putProject(sent, state.baseVersion);
      if (result.ok) {
        const now = this.snapshot.projects[id];
        this.snapshot.projects[id] = { draft: now?.draft ?? sent, baseVersion: result.value.version, dirty: now ? now.draft !== sent : false, deleted: false, changedAt: now?.changedAt };
      } else if (result.error.kind === "conflict") {
        this.keepBoth(id, state, result.error.current);
      } else {
        await this.handle(result.error);
        if (result.error.kind !== "network" && result.error.kind !== "unauthenticated") this.lastError = `${sent.name} could not be saved to your account. ${result.error.message}`;
        if (result.error.kind === "network" || result.error.kind === "unauthenticated") return false;
      }
    }
    const prefs = this.snapshot.preferences;
    if (prefs.dirty && !this.snapshot.preferencesConflict) {
      const sent = prefs.value;
      const result = await this.deps.client.putPreferences(sent, prefs.baseVersion);
      if (result.ok) {
        const now = this.snapshot.preferences;
        this.snapshot.preferences = { value: now.value, baseVersion: result.value.version, dirty: now.value !== sent };
      } else if (result.error.kind === "conflict" && isPreferences(result.error.current) && sameContent(sent, normalizePreferences(result.error.current.preferences))) {
        const now = this.snapshot.preferences;
        const legacy = normalizePreferences(result.error.current.preferences) !== result.error.current.preferences;
        this.snapshot.preferences = { value: now.value, baseVersion: result.error.current.version, dirty: now.value !== sent || legacy };
      } else if (result.error.kind === "conflict" && isPreferences(result.error.current)) {
        this.snapshot.preferencesConflict = { local: sent, remote: { ...result.error.current, preferences: normalizePreferences(result.error.current.preferences) } };
      } else {
        await this.handle(result.error);
        if (result.error.kind === "network" || result.error.kind === "unauthenticated") return false;
      }
    }
    if (this.snapshot.preferencesPatch && this.deps.client.patchPreferences) {
      const sent = await this.sendPatch();
      if (sent === "queued") return false;
    }
    this.offline = false;
    return true;
  }

  private keepBoth(id: string, state: LocalProjectState, current: unknown) {
    if (!isProject(current)) { this.lastError = "A project changed on another device and could not be compared."; return; }
    if (!state.deleted && sameDraft(state.draft, current)) {
      const now = this.snapshot.projects[id];
      this.snapshot.projects[id] = { draft: now?.draft ?? state.draft, baseVersion: current.version, dirty: now ? now.draft !== state.draft : false, deleted: false, changedAt: now?.changedAt };
      return;
    }
    this.snapshot.conflicts[id] = { local: state.draft, remote: current, localChangedAt: state.changedAt };
    if (state.deleted) this.snapshot.projects[id] = { ...state, deleted: false };
  }

  /**
   * mine: send this device's version over the other one. theirs: take the other one.
   * both: take the other one and keep this device's version as a new project.
   */
  resolve(id: string, choice: ConflictChoice, deviceName?: string): Promise<void> {
    return this.enqueue(async () => {
      const conflict = this.snapshot.conflicts[id];
      if (!conflict) return;
      delete this.snapshot.conflicts[id];
      if (choice === "mine") {
        this.snapshot.projects[id] = { draft: conflict.local, baseVersion: conflict.remote.version, dirty: true, deleted: false, changedAt: conflict.localChangedAt };
      } else {
        this.snapshot.projects[id] = { draft: draftOf(conflict.remote), baseVersion: conflict.remote.version, dirty: false, deleted: false };
        if (choice === "both") {
          const copyId = this.newId();
          this.snapshot.projects[copyId] = { draft: { ...conflict.local, id: copyId, name: copyName(conflict.local.name, deviceName) }, baseVersion: 0, dirty: true, deleted: false };
        }
      }
      await this.persist();
      if (this.deps.isSignedIn()) await this.run(() => this.pushNow().then(() => undefined));
    });
  }

  resolvePreferences(choice: "mine" | "theirs"): Promise<void> {
    return this.enqueue(async () => {
      const conflict = this.snapshot.preferencesConflict;
      if (!conflict) return;
      this.snapshot.preferencesConflict = null;
      this.snapshot.preferences = choice === "mine"
        ? { value: conflict.local, baseVersion: conflict.remote.version, dirty: true }
        : { value: conflict.remote.preferences, baseVersion: conflict.remote.version, dirty: false };
      await this.persist();
      if (this.deps.isSignedIn()) await this.run(() => this.pushNow().then(() => undefined));
    });
  }

  /** Forget this device's copy of the sync state, for example after signing out of another account. */
  async reset(): Promise<void> {
    this.snapshot = emptySnapshot();
    this.offline = false;
    this.lastError = null;
    this.supportProblem = null;
    await this.persist();
  }
}

function isProject(value: unknown): value is SyncProject {
  return !!value && typeof value === "object" && typeof (value as SyncProject).id === "string" && typeof (value as SyncProject).version === "number";
}
function isPreferences(value: unknown): value is PreferencesRecord {
  return !!value && typeof value === "object" && typeof (value as PreferencesRecord).version === "number" && typeof (value as PreferencesRecord).preferences === "object";
}
