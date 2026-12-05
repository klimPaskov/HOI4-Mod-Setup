import { describe, expect, it } from "vitest";
import { deriveGeneratedIdentity, launcherRuleProblem } from "./identity";

describe("generated project identity", () => {
  it("derives valid editable conventions from a name and brief", () => {
    const generated = deriveGeneratedIdentity(
      "Iron Dawn",
      "An alternate-history event and decisions mod with new countries.",
    );

    expect(generated.projectId).toBe("iron_dawn");
    expect(generated.scriptPrefix).toBe("id");
    expect(generated.primaryNamespace).toBe("id");
    expect(generated.descriptorTags).toEqual(["Alternative History", "Events", "Gameplay"]);
    expect(generated.folderProfile).toEqual(["common", "events", "localisation/english", "gfx", "interface", "docs", "history"]);
  });

  it("keeps identifiers valid for accented and numeric names", () => {
    const accented = deriveGeneratedIdentity("Üks", "A small gameplay mod.");
    const numeric = deriveGeneratedIdentity("1944", "A focused scenario.");

    expect(accented.projectId).toMatch(/^[a-z][a-z0-9_]{1,63}$/);
    expect(accented.scriptPrefix).toMatch(/^[a-z_][a-z0-9_]{0,63}$/);
    expect(numeric.projectId).toBe("mod_1944");
  });
});

describe("launcherRuleProblem", () => {
  it("accepts <id>.mod beside the project folder on both path styles", () => {
    expect(launcherRuleProblem("C:\\Users\\me\\Documents\\Paradox Interactive\\Hearts of Iron IV\\mod\\iron_dawn", "C:\\Users\\me\\Documents\\Paradox Interactive\\Hearts of Iron IV\\mod\\iron_dawn.mod", "iron_dawn")).toBeUndefined();
    expect(launcherRuleProblem("/home/me/mods/iron_dawn", "/home/me/mods/iron_dawn.mod", "iron_dawn")).toBeUndefined();
  });
  it("says what is wrong with the name and the place", () => {
    expect(launcherRuleProblem("/home/me/mods/iron_dawn", "/home/me/mods/other.mod", "iron_dawn")).toMatch(/must be named iron_dawn\.mod/);
    expect(launcherRuleProblem("/home/me/mods/iron_dawn", "/home/me/elsewhere/iron_dawn.mod", "iron_dawn")).toMatch(/beside the project folder/);
  });
  it("stays quiet while a path is still empty", () => {
    expect(launcherRuleProblem("", "/x/a.mod", "a")).toBeUndefined();
    expect(launcherRuleProblem("/x/a", "", "a")).toBeUndefined();
  });
});
