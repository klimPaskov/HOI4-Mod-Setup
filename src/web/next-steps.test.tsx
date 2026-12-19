import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MOD_FOLDER, enterAndStartCommand, nextSteps, nextStepsMarkdown, startCommand } from "./next-steps";
import DoneStep from "./steps/DoneStep";
import type { Platform, ReadinessCheck } from "./protocol";

const check = (id: string, label = id): ReadinessCheck => ({ id, label, state: "action", detail: "" });
const everything = [check("mcp.hoi4_agent_tools"), check("image.hoi4_imagegen"), check("client.claude_code", "Claude Code"), check("client.codex", "Codex")];
const text = (platform: Platform, checks = everything) => nextStepsMarkdown(nextSteps(platform, checks));

afterEach(cleanup);

describe("next steps after the download", () => {
  it("installs the tools and puts them on the PATH of the chosen system", () => {
    expect(text("linux")).toContain("python3 -I .tools/mcp/bootstrap_hoi4_agent_tools.py");
    expect(text("linux")).toContain('export PATH="$HOME/.local/share/hoi4-mod-setup/npm/bin:$PATH"');
    expect(text("macos")).toContain("Library/Application Support/hoi4-mod-setup/npm/node/bin");
    expect(text("macos")).toContain("xattr -d com.apple.quarantine");
    expect(text("windows")).toContain("py -3 -I .tools\\mcp\\bootstrap_hoi4_agent_tools.py");
    expect(text("windows")).toContain("%APPDATA%\\npm");
    expect(text("linux")).not.toContain("xattr");
  });

  it("says to approve the MCP servers in the chosen clients", () => {
    expect(text("linux")).toContain("Claude Code asks whether to use the MCP servers");
    expect(text("linux")).toContain("Codex asks whether you trust the folder");
    expect(text("linux")).toContain("hoi4-imagegen login");
  });

  it("names no program the setup does not use", () => {
    const plain = text("linux", [check("client.claude_code")]);
    expect(plain).not.toContain("bootstrap");
    expect(plain).not.toContain("hoi4-imagegen");
    expect(plain).not.toContain("MCP");
  });

  it("writes the unpack steps for the chosen system, and the switch changes them", () => {
    expect(MOD_FOLDER.linux).toBe("~/.local/share/Paradox Interactive/Hearts of Iron IV/mod/");
    const chosen: Platform[] = [];
    const view = (platform: Platform) => <DoneStep kind="new" removal={false} layout="overlay" projectId="iron_dawn" folderName={null} checks={[]} platform={platform} onPlatform={(next) => chosen.push(next)} steps={[]} onBack={() => undefined} onDownloadAgain={() => undefined} onLauncher={null} modName="Iron Dawn" clientId="claude_code" clientLabel="Claude Code" />;
    const { rerender } = render(view("linux"));
    expect(screen.getByRole("heading", { name: "Unpack the ZIP on Linux" })).toBeInTheDocument();
    expect(screen.getByText(/press Ctrl\+H/)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Linux" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Windows" }));
    expect(chosen).toEqual(["windows"]);
    rerender(view("windows"));
    expect(screen.getByText(/right-click the ZIP and choose Extract All/)).toBeInTheDocument();
    expect(screen.getByText(/Change the folder in the Extract All window so it ends in/)).toBeInTheDocument();
    rerender(view("macos"));
    expect(screen.getByText(/double-click the ZIP/)).toBeInTheDocument();
  });
});

describe("the command that opens the mod in the coding client", () => {
  it("is the client's own program, without the desktop's permission flag", () => {
    expect(startCommand("claude_code")).toBe("claude");
    expect(startCommand("codex")).toBe("codex");
  });

  it("is nothing for a client with no terminal program", () => {
    expect(startCommand("cursor")).toBeNull();
  });
});

describe("enterAndStartCommand", () => {
  it("enters the mod folder and starts the client in each system's shell", () => {
    expect(enterAndStartCommand("claude_code", "windows", "iron_dawn")).toBe(`Set-Location "$([Environment]::GetFolderPath('MyDocuments'))\\Paradox Interactive\\Hearts of Iron IV\\mod\\iron_dawn"; claude`);
    expect(enterAndStartCommand("claude_code", "macos", "iron_dawn")).toBe('cd "$HOME/Documents/Paradox Interactive/Hearts of Iron IV/mod/iron_dawn" && claude');
    expect(enterAndStartCommand("codex", "linux", "iron_dawn")).toBe('cd "$HOME/.local/share/Paradox Interactive/Hearts of Iron IV/mod/iron_dawn" && codex');
    expect(enterAndStartCommand("cursor", "linux", "iron_dawn")).toBeNull();
    expect(enterAndStartCommand("claude_code", "linux", "")).toBeNull();
  });
});
