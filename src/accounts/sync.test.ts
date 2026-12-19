import { describe, expect, it } from "vitest";
import type { ApiError, PreferencesRecord, ProjectDraft, SyncProject } from "./client";
import { MemorySyncStore, SyncEngine } from "./sync";
import type { SyncClientLike } from "./sync";

const draft = (id: string, name = id): ProjectDraft => ({ id, name, mod_folder: `/mods/${id}`, git_remote: null, config: { a: 1 }, preferences: {} });
const record = (d: ProjectDraft, version: number): SyncProject => ({ ...d, version });
const ok = <T,>(value: T) => ({ ok: true as const, value });
const fail = (kind: ApiError["kind"], status: number, current?: unknown) => ({ ok: false as const, error: { kind, status, code: kind === "conflict" ? "version_conflict" : kind, message: kind, current } as ApiError });

class FakeServer implements SyncClientLike {
  projects = new Map<string, SyncProject>();
  prefs: PreferencesRecord = { preferences: {}, version: 0 };
  online = true;
  puts: Array<{ id: string; base: number }> = [];
  async listProjects() { return this.online ? ok([...this.projects.values()]) : fail("network", 0); }
  async putProject(d: ProjectDraft, base: number) {
    if (!this.online) return fail("network", 0);
    this.puts.push({ id: d.id, base });
    const stored = this.projects.get(d.id);
    if ((stored?.version ?? 0) !== base) return fail("conflict", 409, stored);
    const next = record(d, base + 1);
    this.projects.set(d.id, next);
    return ok(next);
  }
  async deleteProject(id: string, version: number) {
    if (!this.online) return fail("network", 0);
    const stored = this.projects.get(id);
    if (!stored) return fail("server", 404);
    if (stored.version !== version) return fail("conflict", 409, stored);
    this.projects.delete(id);
    return ok(null);
  }
  async getPreferences() { return this.online ? ok(this.prefs) : fail("network", 0); }
  async putPreferences(preferences: Record<string, unknown>, base: number) {
    if (!this.online) return fail("network", 0);
    if (this.prefs.version !== base) return fail("conflict", 409, this.prefs);
    this.prefs = { preferences, version: base + 1 };
    return ok(this.prefs);
  }
}

async function setup(signedIn = true) {
  const server = new FakeServer();
  const store = new MemorySyncStore();
  const state = { signedIn };
  let counter = 0;
  const engine = new SyncEngine({ client: server, store, isSignedIn: () => state.signedIn, now: () => new Date("2026-12-19T10:00:00Z"), newId: () => `copy-${++counter}` });
  await engine.init();
  return { server, store, state, engine };
}

describe("sync engine", () => {
  it("does nothing while signed out", async () => {
    const { engine, server, store } = await setup(false);
    await engine.setProject(draft("p1"));
    await engine.setPreferences({ theme: "dark" });
    await engine.sync();
    expect(server.puts).toEqual([]);
    expect(engine.projects()).toEqual([]);
    expect(engine.status()).toEqual({ kind: "signed-out" });
    expect(store.saved).toBeNull();
  });

  it("pushes a new project and a change with its base version", async () => {
    const { engine, server } = await setup();
    await engine.setProject(draft("p1"));
    await engine.setProject({ ...draft("p1"), name: "renamed" });
    expect(server.puts).toEqual([{ id: "p1", base: 0 }, { id: "p1", base: 1 }]);
    expect(server.projects.get("p1")?.version).toBe(2);
    expect(engine.status()).toMatchObject({ kind: "idle" });
    await engine.sync();
    expect(engine.status()).toEqual({ kind: "synced", at: "2026-12-19T10:00:00.000Z" });
  });

  it("pulls projects from the server and takes a newer version of a clean one", async () => {
    const { engine, server } = await setup();
    server.projects.set("r1", record(draft("r1", "remote one"), 3));
    await engine.sync();
    expect(engine.projects().map((p) => p.name)).toEqual(["remote one"]);
    server.projects.set("r1", record(draft("r1", "remote two"), 4));
    await engine.sync();
    expect(engine.projects()[0].name).toBe("remote two");
    expect(server.puts).toEqual([]);
  });

  it("queues changes while offline, shows offline, and sends them when back", async () => {
    const { engine, server } = await setup();
    server.online = false;
    await engine.setProject(draft("p1"));
    await engine.setPreferences({ a: 1 });
    expect(engine.status()).toEqual({ kind: "offline", queued: 2 });
    server.online = true;
    await engine.sync();
    expect(server.projects.get("p1")?.version).toBe(1);
    expect(server.prefs.version).toBe(1);
    expect(engine.queued()).toBe(0);
    expect(engine.status().kind).toBe("synced");
  });

  it("keeps the queue across a restart", async () => {
    const { engine, server, store, state } = await setup();
    server.online = false;
    await engine.setProject(draft("p1"));
    const again = new SyncEngine({ client: server, store, isSignedIn: () => state.signedIn });
    await again.init();
    server.online = true;
    await again.sync();
    expect(server.projects.has("p1")).toBe(true);
  });

  it("keeps both versions on a conflict and never overwrites", async () => {
    const { engine, server } = await setup();
    await engine.setProject(draft("p1", "mine v1"));
    server.projects.set("p1", record(draft("p1", "theirs"), 2));
    await engine.setProject(draft("p1", "mine v2"));
    expect(engine.status()).toEqual({ kind: "conflict", count: 1 });
    expect(server.projects.get("p1")?.name).toBe("theirs");
    expect(engine.projects()[0].name).toBe("mine v2");
    const [conflict] = engine.conflicts();
    expect(conflict.remote.name).toBe("theirs");
    // A later sync does not overwrite either side.
    await engine.sync();
    expect(server.projects.get("p1")?.name).toBe("theirs");
    expect(engine.projects()[0].name).toBe("mine v2");
  });

  it("dates this device's side of a conflict", async () => {
    const { server, store, state } = await setup();
    const engine = new SyncEngine({ client: server, store, isSignedIn: () => state.signedIn, now: () => new Date("2026-12-02T09:30:00Z") });
    await engine.init();
    await engine.setProject(draft("p1", "mine v1"));
    server.projects.set("p1", record(draft("p1", "theirs"), 2));
    await engine.setProject(draft("p1", "mine v2"));
    expect(engine.conflicts()[0].localChangedAt).toBe("2026-12-02T09:30:00.000Z");
  });

  it("resolves a conflict: mine, theirs and both", async () => {
    const make = async () => {
      const s = await setup();
      await s.engine.setProject(draft("p1", "mine v1"));
      s.server.projects.set("p1", record(draft("p1", "theirs"), 2));
      await s.engine.setProject(draft("p1", "mine v2"));
      return s;
    };
    const a = await make();
    await a.engine.resolve("p1", "mine");
    expect(a.server.projects.get("p1")).toMatchObject({ name: "mine v2", version: 3 });
    const b = await make();
    await b.engine.resolve("p1", "theirs");
    expect(b.engine.projects()[0].name).toBe("theirs");
    expect(b.engine.status().kind).not.toBe("conflict");
    const c = await make();
    await c.engine.resolve("p1", "both", "Firefox on Linux");
    expect(c.server.projects.get("p1")?.name).toBe("theirs");
    expect(c.server.projects.get("copy-1")?.name).toBe("mine v2, copy from Firefox on Linux");
    expect(c.engine.projects()).toHaveLength(2);
  });

  it("keeps preferences in conflict too", async () => {
    const { engine, server } = await setup();
    await engine.setPreferences({ v: 1 });
    server.prefs = { preferences: { v: "theirs" }, version: 5 };
    await engine.setPreferences({ v: 2 });
    expect(engine.status()).toEqual({ kind: "conflict", count: 1 });
    await engine.resolvePreferences("theirs");
    expect(engine.preferences()).toEqual({ v: "theirs" });
  });

  it("reads an account saved under the old aiProvider key as assistant, without a conflict, and writes only assistant", async () => {
    const { engine, server } = await setup();
    server.prefs = { preferences: { aiProvider: "codex" }, version: 3 };
    await engine.sync();
    expect(engine.preferences()).toEqual({ assistant: "codex" });
    // The pull marks the old record, and the same sync stores it under the new key.
    expect(server.prefs).toEqual({ preferences: { assistant: "codex" }, version: 4 });
    await engine.setPreferences({ assistant: "codex" });
    expect(engine.status().kind).not.toBe("conflict");
  });

  it("migrates the old key on a write that meets it on the server", async () => {
    const { engine, server } = await setup();
    await engine.setPreferences({ aiProvider: "free" });
    expect(server.prefs.preferences).toEqual({ assistant: "free" });
    server.prefs = { preferences: { aiProvider: "claude" }, version: 7 };
    await engine.setPreferences({ assistant: "claude" });
    expect(engine.status().kind).not.toBe("conflict");
    await engine.sync();
    expect(server.prefs).toEqual({ preferences: { assistant: "claude" }, version: 8 });
  });

  it("sends a delete with its version and keeps the project if it changed elsewhere", async () => {
    const { engine, server } = await setup();
    await engine.setProject(draft("p1"));
    await engine.removeProject("p1");
    expect(server.projects.has("p1")).toBe(false);
    await engine.setProject(draft("p2"));
    server.projects.set("p2", record(draft("p2", "edited elsewhere"), 5));
    await engine.removeProject("p2");
    expect(server.projects.has("p2")).toBe(true);
    expect(engine.status()).toEqual({ kind: "conflict", count: 1 });
  });

  it("re-sends a project the server lost, instead of deleting the local copy", async () => {
    const { engine, server } = await setup();
    await engine.setProject(draft("p1"));
    server.projects.clear();
    await engine.sync();
    expect(server.projects.get("p1")?.version).toBe(1);
    expect(engine.projects()).toHaveLength(1);
  });

  it("uploads existing local projects after sign-in without replacing server ones", async () => {
    const { engine, server } = await setup();
    server.projects.set("p1", record(draft("p1", "server"), 2));
    await engine.sync();
    await engine.adoptLocal([draft("p1", "local"), draft("p2")]);
    await engine.sync();
    expect(server.projects.get("p1")?.name).toBe("server");
    expect(server.projects.has("p2")).toBe(true);
  });

  it("reports a refused sign-in", async () => {
    let refused = 0;
    const server = new FakeServer();
    server.listProjects = async () => fail("unauthenticated", 401);
    const engine = new SyncEngine({ client: server, store: new MemorySyncStore(), isSignedIn: () => true, onUnauthenticated: () => { refused += 1; } });
    await engine.init();
    await engine.sync();
    expect(refused).toBe(1);
  });
  it("adopts the server's version when a second device holds the same settings", async () => {
    const { engine, server } = await setup();
    server.prefs = { preferences: { theme: "dark", lang: "en" }, version: 1 };
    // Never synced, same content, keys in another order.
    await engine.adoptLocal([], { lang: "en", theme: "dark" });
    await engine.sync();
    expect(engine.status().kind).toBe("synced");
    expect(engine.preferencesConflict()).toBeNull();
    expect(server.prefs.version).toBe(1);
  });

  it("never reports a conflict for a project with equal content", async () => {
    const { engine, server } = await setup();
    server.projects.set("p1", record(draft("p1", "same"), 3));
    await engine.adoptLocal([draft("p1", "same")]);
    await engine.sync();
    expect(engine.conflicts()).toEqual([]);
    expect(engine.status().kind).toBe("synced");
    expect(server.puts).toEqual([]);
    // A later change goes out on the adopted version.
    await engine.setProject(draft("p1", "changed"));
    expect(server.projects.get("p1")).toMatchObject({ name: "changed", version: 4 });
  });

  it("settles a refused write whose content already matches the server", async () => {
    const { engine, server } = await setup();
    await engine.setPreferences({ v: 1 });
    server.prefs = { preferences: { v: 2 }, version: 7 };
    await engine.setPreferences({ v: 2 });
    expect(engine.status().kind).not.toBe("conflict");
    expect(server.prefs.version).toBe(7);
  });
});
