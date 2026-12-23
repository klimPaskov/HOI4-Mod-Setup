import { describe, expect, it } from "vitest";
import type { ProjectDraft } from "./client";
import { MemorySyncStore, SyncEngine } from "./sync";
import { EARLY_SETUP_ID, earlySetupDraft } from "./supportState";

const draft: ProjectDraft = { id: "new_mod", name: "New Mod", mod_folder: "new_mod", git_remote: null, config: {}, preferences: {} };
const refused = { ok: false as const, error: { kind: "server" as const, status: 404, code: "not_found", message: "Not found." } };

/** An account server that keeps what it gets, or refuses every project. */
function engine(accept: boolean) {
  const stored = new Map<string, ProjectDraft & { version: number }>();
  const client = {
    listProjects: async () => ({ ok: true, value: [...stored.values()] }),
    putProject: async (sent: ProjectDraft, base: number) => { if (!accept) return refused; const record = { ...sent, version: base + 1 }; stored.set(sent.id, record); return { ok: true, value: record }; },
    deleteProject: async (id: string) => { stored.delete(id); return { ok: true, value: null }; },
    getPreferences: async () => ({ ok: true, value: { preferences: {}, version: 0 } }),
    putPreferences: async () => ({ ok: true, value: { preferences: {}, version: 1 } }),
  };
  return { stored, sync: new SyncEngine({ client: client as never, store: new MemorySyncStore(), isSignedIn: () => true }) };
}

describe("a failed sync is visible", () => {
  it("names the mod that could not be saved", async () => {
    const { sync } = engine(false);
    await sync.init();
    await sync.setProject(draft);
    expect(sync.status()).toEqual({ kind: "error", message: "New Mod could not be saved to your account. Not found." });
  });

  it("shows a setup state that could not be saved, until it is stored", async () => {
    const { sync } = engine(true);
    await sync.init();
    await sync.setProject(draft);
    sync.noteSupport("Not found.");
    expect(sync.status()).toEqual({ kind: "error", message: "Your setup state could not be saved to your account. Not found." });
    sync.noteSupport(null);
    expect(sync.status().kind).not.toBe("error");
  });

  it("keeps the entry for errors before a mod was chosen out of the list, and removes it with the first mod", async () => {
    const { stored, sync } = engine(true);
    await sync.init();
    await sync.setProject(earlySetupDraft());
    expect([...stored.keys()]).toEqual([EARLY_SETUP_ID]);
    expect(sync.projects()).toEqual([]);
    await sync.removeProject(EARLY_SETUP_ID);
    await sync.setProject(draft);
    expect([...stored.keys()]).toEqual(["new_mod"]);
    expect(sync.projects().map((project) => project.id)).toEqual(["new_mod"]);
  });
});
