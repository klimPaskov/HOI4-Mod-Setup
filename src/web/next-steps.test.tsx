import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MOD_FOLDER, nextSteps, nextStepsMarkdown, startCommand } from "./next-steps";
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

  it("names the mod folder of the chosen system", () => {
    expect(MOD_FOLDER.linux).toBe("~/.local/share/Paradox Interactive/Hearts of Iron IV/mod/");
    render(<DoneStep kind="new" removal={false} layout="overlay" projectId="iron_dawn" folderName={null} checks={[]} platform="linux" steps={[]} onBack={() => undefined} onDownloadAgain={() => undefined} onLauncher={null} clientId="claude_code" clientLabel="Claude Code" />);
    expect(screen.getByText(MOD_FOLDER.linux)).toBeInTheDocument();
    expect(screen.queryByText(MOD_FOLDER.windows)).toBeNull();
  });
});

describe("the command that opens the mod in the coding client", () => {
  it("goes to the new mod's folder and starts the client, in each system's own shell", () => {
    expect(startCommand("windows", "claude_code", "iron_dawn")).toBe(`cd "$([Environment]::GetFolderPath('MyDocuments'))\\Paradox Interactive\\Hearts of Iron IV\\mod\\iron_dawn"; claude`);
    expect(startCommand("macos", "codex", "iron_dawn")).toBe(`cd "$HOME/Documents/Paradox Interactive/Hearts of Iron IV/mod/iron_dawn" && codex`);
    expect(startCommand("linux", "claude_code", "iron_dawn")).toBe(`cd "$HOME/.local/share/Paradox Interactive/Hearts of Iron IV/mod/iron_dawn" && claude`);
  });

  it("is the program alone for an existing mod, and nothing for a client with no terminal program", () => {
    expect(startCommand("linux", "codex", null)).toBe("codex");
    expect(startCommand("windows", "cursor", "iron_dawn")).toBeNull();
  });
});
