import { describe, expect, it, vi } from "vitest";
import { accountDraft, initialState } from "../App";
import { appendHistory, chooseContinueFolder, continueProjectState, historyEventFor } from "./continueProject";
import type { ProjectDraft } from "./client";

// Device A made and synced this project. Device B continues it.
const deviceA = { ...initialState, identity: { ...initialState.identity, projectId: "atlantis", displayName: "Atlantis", projectRoot: "C:\\mods\\atlantis" }, primaryCodingEnvironment: "codex" as const, additionalCodingEnvironments: ["claude_code" as const], selectedComponents: ["mcp.hoi4_agent_tools", "workflow.live_tools"], meshSelected: true, gitMode: "preserve" as const, screen: "ready" as const, accountHistory: [{ event: "set_up" as const, at: "2026-12-01T10:00:00Z", app_version: "1.0.0" }] };
const synced = accountDraft(deviceA) as ProjectDraft;

describe("what the account keeps", () => {
  it("holds the choices, the step, completed and the history, and no path", () => {
    expect(synced.config).toMatchObject({ primaryCodingEnvironment: "codex", additionalCodingEnvironments: ["claude_code"], selectedComponents: ["mcp.hoi4_agent_tools", "workflow.live_tools"], workflows: { mesh: true }, integrations: { git: "preserve" }, step: "ready", completed: true });
    expect((synced.config.history as unknown[]).length).toBe(1);
    expect(JSON.stringify(synced)).not.toContain("C:\\\\mods");
    expect(synced.mod_folder).toBe("atlantis");
  });
  it("adds one history entry per finished run, newest last", () => {
    expect(historyEventFor({ maintenanceMode: undefined, maintenanceResult: undefined, removalSummary: undefined })).toBe("set_up");
    expect(historyEventFor({ maintenanceMode: "update", maintenanceResult: undefined, removalSummary: undefined })).toBe("updated");
    expect(historyEventFor({ maintenanceMode: "repair", maintenanceResult: undefined, removalSummary: undefined })).toBe("repaired");
    expect(historyEventFor({ maintenanceMode: "remove", maintenanceResult: undefined, removalSummary: undefined })).toBeNull();
    const list = appendHistory(synced.config.history, { event: "updated", at: "2026-12-05T10:00:00Z", app_version: "1.0.1" });
    expect(list.map((item) => item.event)).toEqual(["set_up", "updated"]);
  });
});

describe("Continue on this computer", () => {
  const deviceB = { ...initialState };

  it("restores the choices as pre-selections and asks only for this computer's folder", () => {
    const next = continueProjectState(deviceB, synced, { path: "D:\\hoi4\\atlantis", exists: false });
    expect(next.primaryCodingEnvironment).toBe("codex");
    expect(next.additionalCodingEnvironments).toEqual(["claude_code"]);
    expect(next.selectedComponents).toEqual(["mcp.hoi4_agent_tools", "workflow.live_tools"]);
    expect(next.meshSelected).toBe(true);
    expect(next.identity).toMatchObject({ projectId: "atlantis", displayName: "Atlantis", projectRoot: "D:\\hoi4\\atlantis" });
    expect(next.accountHistory).toHaveLength(1);
  });

  it("an existing folder goes through the existing-mod scan, never the new-mod path", () => {
    const next = continueProjectState(deviceB, synced, { path: "D:\\hoi4\\atlantis", exists: true });
    expect(next.mode).toBe("existing");
    expect(next.screen).toBe("scan");
    expect(next.plan).toBeUndefined();
    expect(next.codexAnalysis).toBeUndefined();
  });

  it("a folder that is not there yet takes the new-mod path", () => {
    const next = continueProjectState(deviceB, synced, { path: "D:\\hoi4\\fresh", exists: false });
    expect(next.mode).toBe("new");
    expect(next.screen).toBe("description");
  });

  it("asks for the folder, checks whether it exists here, and does nothing when cancelled", async () => {
    const checkLocation = vi.fn().mockResolvedValue({ value: { project_exists: true } });
    expect(await chooseContinueFolder({ pickFolder: async () => ({ path: "D:\\x", cancelled: false }), checkLocation })).toEqual({ path: "D:\\x", exists: true });
    expect(await chooseContinueFolder({ pickFolder: async () => ({ cancelled: true }), checkLocation })).toBeNull();
    expect(checkLocation).toHaveBeenCalledTimes(1);
  });
});
