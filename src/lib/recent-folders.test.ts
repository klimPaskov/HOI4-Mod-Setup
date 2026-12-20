import { afterEach, describe, expect, it } from "vitest";
import { launcherPickerStart, parentFolder, projectPickerStart, rememberLauncherFolder, rememberProjectFolder } from "./recent-folders";

afterEach(() => localStorage.clear());

describe("folders the pickers open in", () => {
  it("opens the mod folder picker beside the last mod folder, and the mod directory picker in the last one", () => {
    expect(projectPickerStart()).toBeUndefined();
    expect(launcherPickerStart()).toBeUndefined();
    rememberProjectFolder("C:\\Users\\Player\\Documents\\Paradox Interactive\\Hearts of Iron IV\\mod\\atlantis");
    rememberLauncherFolder("/home/player/.local/share/Paradox Interactive/Hearts of Iron IV/mod");
    expect(projectPickerStart()).toBe("C:\\Users\\Player\\Documents\\Paradox Interactive\\Hearts of Iron IV\\mod");
    expect(launcherPickerStart()).toBe("/home/player/.local/share/Paradox Interactive/Hearts of Iron IV/mod");
  });

  it("finds the folder above a path on every system", () => {
    expect(parentFolder("C:\\mods\\atlantis\\")).toBe("C:\\mods");
    expect(parentFolder("C:\\atlantis")).toBe("C:\\");
    expect(parentFolder("/home/player/mods/atlantis")).toBe("/home/player/mods");
    expect(parentFolder("/atlantis")).toBeUndefined();
    expect(parentFolder("atlantis")).toBeUndefined();
  });
});
