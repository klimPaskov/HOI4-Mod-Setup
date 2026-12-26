// What the user still does on their computer after unpacking the ZIP. A browser
// cannot install programs, so the download page and the ZIP's change list say
// exactly how. Text between backticks is a command or a file name.

import type { Platform, ReadinessCheck } from "./protocol";

export interface NextStepGroup {
  id: string;
  title: string;
  steps: string[];
}

/** Where the Hearts of Iron IV launcher looks for mods. */
export const MOD_FOLDER: Record<Platform, string> = {
  windows: "Documents/Paradox Interactive/Hearts of Iron IV/mod/",
  linux: "~/.local/share/Paradox Interactive/Hearts of Iron IV/mod/",
  macos: "~/Documents/Paradox Interactive/Hearts of Iron IV/mod/",
};

export const IMAGEGEN_RELEASES = "https://github.com/hoopsmc/hoi4-imagegen-mcp/releases/latest";

const SYSTEM_NAME: Record<Platform, string> = { windows: "Windows", linux: "Linux", macos: "macOS" };
const BOOTSTRAP = ".tools/mcp/bootstrap_hoi4_agent_tools.py";

const AGENT_TOOLS: Record<Platform, string[]> = {
  windows: [
    "Install Git and Python 3.10 or newer, if you do not have them.",
    `Open PowerShell in the mod folder and run \`py -3 -I ${BOOTSTRAP.replace(/\//g, "\\")}\`. It also installs Node.js for your account if there is none.`,
    "Open a new PowerShell window and run `where.exe hoi4-agent-tools.cmd`. If it finds nothing, add `%APPDATA%\\npm` to your account's Path (search the Start menu for environment variables).",
  ],
  macos: [
    "Install Git and Python 3.10 or newer. HOI4 Agent Tools needs an Apple Silicon Mac.",
    `In Terminal, in the mod folder, run \`python3 -I ${BOOTSTRAP}\`. It brings its own Node.js.`,
    "Put the tools on your PATH: run `echo 'export PATH=\"$HOME/Library/Application Support/hoi4-mod-setup/npm/bin:$HOME/Library/Application Support/hoi4-mod-setup/npm/node/bin:$PATH\"' >> ~/.zprofile`, then open a new Terminal window.",
  ],
  linux: [
    "Install Git, Python 3.10 or newer, and Node.js 22 (22.19 or later) or 24 with npm. Some distributions ship an older Node.js, so check the version with `node --version`.",
    `In a terminal, in the mod folder, run \`python3 -I ${BOOTSTRAP}\`.`,
    "Put the tools on your PATH: run `echo 'export PATH=\"$HOME/.local/share/hoi4-mod-setup/npm/bin:$PATH\"' >> ~/.profile`, then log out and back in. With zsh, use `~/.zprofile`; if you set `XDG_DATA_HOME`, use that folder instead of `~/.local/share`.",
  ],
};

function imagegenSteps(platform: Platform): string[] {
  const place = platform === "windows" ? "a folder on your Path" : "a folder on your PATH, such as `~/.local/bin`";
  return [
    `Download the archive for ${SYSTEM_NAME[platform]} from ${IMAGEGEN_RELEASES} and unpack \`hoi4-imagegen\` and \`hoi4-imagegen-mcp\` into ${place}.`,
    ...(platform === "macos" ? ["In that folder, run `xattr -d com.apple.quarantine hoi4-imagegen hoi4-imagegen-mcp`, or macOS stops both programs."] : []),
    "Sign in once with your ChatGPT account: `hoi4-imagegen login`. Another backend reads its own key instead.",
    "Check it from the mod folder: `hoi4-imagegen --project-root . doctor`.",
  ];
}

/** The steps for the parts this setup holds, in the order to do them. */
export function nextSteps(platform: Platform, checks: ReadinessCheck[]): NextStepGroup[] {
  const has = (id: string) => checks.some((check) => check.id === id);
  const agentTools = has("mcp.hoi4_agent_tools");
  const imagegen = has("image.hoi4_imagegen");
  const groups: NextStepGroup[] = [];
  if (agentTools) groups.push({ id: "agent-tools", title: "Install HOI4 Agent Tools", steps: AGENT_TOOLS[platform] });
  if (imagegen) groups.push({ id: "imagegen", title: "Install hoi4-imagegen, if you want your agent to make art", steps: imagegenSteps(platform) });

  const servers = agentTools || imagegen;
  const client = [servers ? "Start your coding client from a terminal in the mod folder, so it finds the new programs." : "Open the mod folder in your coding client."];
  for (const check of servers ? checks.filter((item) => item.id.startsWith("client.")) : []) {
    if (check.id === "client.claude_code") client.push("Claude Code asks whether to use the MCP servers in `.mcp.json`: approve them. `/mcp` shows whether they connected.");
    else if (check.id === "client.codex") client.push("Codex asks whether you trust the folder: trust it, so it reads the MCP servers in `.codex/config.toml`.");
    else client.push(`In ${check.label}, approve or enable the project's MCP servers in its MCP settings.`);
  }
  groups.push({ id: "client", title: "Open your coding client", steps: client });

  groups.push({
    id: "later",
    title: "Good to know",
    steps: [
      "The project instructions name the default Steam folders. If your Steam library is somewhere else, change those lines.",
      "The mod's `.gitignore` leaves out `.tools/`. In a fresh clone, run Repair here or in the desktop app to bring it back.",
    ],
  });
  return groups;
}

export function nextStepsMarkdown(groups: NextStepGroup[]): string {
  const sections = groups.map((group) => `### ${group.title}\n\n${group.steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}\n`);
  return `## Next steps\n\n${sections.join("\n")}`;
}

/** The program that starts a client from a terminal, for the clients the desktop app also starts. */
export const CLIENT_PROGRAM: Record<string, string> = { claude_code: "claude", codex: "codex" };

/**
 * What the web edition offers where the desktop app has "Open in <client>": the
 * command that starts the client, to run in a terminal opened in the mod
 * folder. It is the desktop's hand-typed command without the permission flag,
 * which the desktop sets only when the user leaves its switch on. Null for a
 * client with no terminal program, which the user opens on the folder instead.
 */
/**
 * The one command that enters a new mod's folder and starts the client, in the
 * form of the visitor's system: PowerShell on Windows (its Documents folder may
 * be moved, so the path comes from Windows itself), a POSIX shell elsewhere.
 */
export function enterAndStartCommand(clientId: string, platform: Platform, projectId: string): string | null {
  const program = CLIENT_PROGRAM[clientId];
  if (!program || !projectId) return null;
  if (platform === "windows") return `Set-Location "$([Environment]::GetFolderPath('MyDocuments'))\\Paradox Interactive\\Hearts of Iron IV\\mod\\${projectId}"; ${program}`;
  const base = platform === "macos" ? "$HOME/Documents/Paradox Interactive/Hearts of Iron IV/mod" : "$HOME/.local/share/Paradox Interactive/Hearts of Iron IV/mod";
  return `cd "${base}/${projectId}" && ${program}`;
}

/** Where a person opens a command line on each system, in plain words. */
export const TERMINAL_LINE: Record<Platform, string> = {
  windows: "Open PowerShell (press Start, type PowerShell, press Enter), paste this and press Enter.",
  macos: "Open Terminal (press Command and Space, type Terminal, press Enter), paste this and press Enter.",
  linux: "Open a terminal (press Ctrl+Alt+T), paste this and press Enter.",
};

export function startCommand(clientId: string): string | null {
  return CLIENT_PROGRAM[clientId] ?? null;
}
