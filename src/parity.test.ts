// The standing parity guard: the desktop may not gain a screen, a command or a
// setup assistant, or reword a screen title, without the web edition either
// having it or declaring why a browser cannot. See src/ui/parity.ts.

import { describe, expect, it } from "vitest";
import commands from "../src-tauri/src/commands.rs?raw";
import { screenCopy } from "./App";
import { ASSISTANT_PARITY, DESKTOP_ONLY_COMMANDS, SCREEN_PARITY, WEB_COMMANDS } from "./ui/parity";
import { BROWSER_PROVIDERS } from "./web/assistant";
import appSource from "./App.tsx?raw";
import webSource from "./web/WebApp.tsx?raw";
import { DISCORD } from "./ui/copy";

const HINT = "Add or update the entry in src/ui/parity.ts, and build it in the web edition or say why a browser cannot.";

describe("desktop and web parity", () => {
  it("declares every desktop screen under its current title", () => {
    const desktop = Object.fromEntries(Object.entries(screenCopy).map(([id, copy]) => [id, copy.title]));
    const declared = Object.fromEntries(Object.entries(SCREEN_PARITY).map(([id, entry]) => [id, entry.title]));
    expect(declared, HINT).toEqual(desktop);
  });

  it("shows the same Discord link in the footer of both editions", () => {
    expect(DISCORD.url).toBe("https://discord.gg/rAXesGcT2t");
    expect(appSource).toContain("href={DISCORD.url}");
    expect(webSource).toContain("href={DISCORD.url}");
  });

  it("declares every desktop command once", () => {
    const source = commands;
    const block = /generate_handler!\[([\s\S]*?)\]\)/.exec(source)?.[1] ?? "";
    const desktop = block.split(",").map((name) => name.trim().split("::").pop() ?? "").filter(Boolean);
    const declared = [...Object.values(WEB_COMMANDS), ...Object.values(DESKTOP_ONLY_COMMANDS)].flat();
    expect(desktop.length).toBeGreaterThan(50);
    expect([...declared].sort(), HINT).toEqual([...desktop].sort());
  });

  it("offers on the web exactly the setup assistants declared for it", () => {
    const declared = Object.entries(ASSISTANT_PARITY).filter(([, where]) => where === "web").map(([id]) => id);
    expect(BROWSER_PROVIDERS.map((provider) => provider.id).sort(), HINT).toEqual(declared.sort());
  });
});
