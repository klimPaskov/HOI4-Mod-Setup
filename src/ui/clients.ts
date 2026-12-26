// Coding client facts shared by the desktop app and the web edition: the
// offered clients, their MCP note and where to get each one.

import type { CodingEnvironmentId, McpSupport, SourceManifestPreview } from "../types";

export interface CodingEnvironmentOption { id: CodingEnvironmentId; label: string; detail: string; defaultPrimary?: boolean; mcpSupport?: McpSupport; documentationUrl?: string }

/** Every client Setup can set up, in the order of the setup package. A test holds this list against the catalog in
 * crates/hoi4-setup-core/src/coding_environment.rs. */
export const KNOWN_CLIENTS: { id: CodingEnvironmentId; label: string }[] = [
  { id: "claude_code", label: "Claude Code" },
  { id: "codex", label: "Codex" },
  { id: "cursor", label: "Cursor" },
  { id: "qoder", label: "Qoder" },
  { id: "opencode", label: "OpenCode" },
  { id: "github_copilot", label: "GitHub Copilot (VS Code)" },
  { id: "gemini_cli", label: "Gemini CLI" },
  { id: "antigravity", label: "Antigravity" },
  { id: "grok_build", label: "Grok Build" },
  { id: "kilo_code", label: "Kilo Code" },
  { id: "kiro", label: "Kiro" },
  { id: "qwen_code", label: "Qwen Code" },
  { id: "cline", label: "Cline" },
  { id: "devin_desktop", label: "Devin Desktop" },
  { id: "augment", label: "Augment (Auggie CLI)" },
  { id: "continue", label: "Continue" },
  { id: "aider", label: "Aider" },
];

/** Used until the source manifest is loaded, and for manifests that predate
 * environment declarations. */
export const CODING_ENVIRONMENTS: CodingEnvironmentOption[] = [
  { id: "claude_code", label: "Claude Code", detail: "Project instructions, skills, agents, and MCP", defaultPrimary: true },
  { id: "codex", label: "Codex", detail: "Project instructions, skills, agents, and MCP" },
  { id: "cursor", label: "Cursor", detail: "Project instructions, skills, agents, and MCP" },
  { id: "qoder", label: "Qoder", detail: "Project instructions, skills, agents, and MCP" },
  { id: "opencode", label: "OpenCode", detail: "Project instructions, skills, agents, and MCP" },
];

export const DEFAULT_PRIMARY_CODING_ENVIRONMENT: CodingEnvironmentId = "claude_code";

/** The environments offered by the loaded source manifest, in its order. */
export function codingEnvironmentOptions(manifest?: SourceManifestPreview | null): CodingEnvironmentOption[] {
  const declared = manifest?.coding_environments ?? [];
  if (declared.length === 0) return CODING_ENVIRONMENTS;
  return declared.map((environment) => {
    const mcpSupport = environment.mcp_support ?? (CODING_ENVIRONMENTS.some((candidate) => candidate.id === environment.id) ? "project" : undefined);
    return {
      id: environment.id,
      label: environment.display_name,
      detail: CODING_ENVIRONMENTS.find((candidate) => candidate.id === environment.id)?.detail
        ?? environment.description
        ?? (mcpSupport === "project" ? "Project instructions, skills, agents, and MCP" : "Project instructions, skills, and agents"),
      defaultPrimary: environment.default_primary === true,
      mcpSupport,
      documentationUrl: environment.documentation_url ?? undefined,
    };
  });
}

/** A short, non-color cue for clients whose MCP setup the installer cannot do. */
export function mcpSupportNote(option: Pick<CodingEnvironmentOption, "mcpSupport">): string | undefined {
  if (option.mcpSupport === "manual") return "MCP is set up in the client";
  if (option.mcpSupport === "none") return "No MCP support";
  return undefined;
}


export const OFFICIAL_INSTALL_PAGES: Partial<Record<CodingEnvironmentId, string>> = {
  claude_code: "https://code.claude.com/docs/en/setup",
  codex: "https://developers.openai.com/codex/cli",
};

/** Where a person gets a client that is not on this computer: its official install page or documentation. */
export function clientInstallPage(environment: CodingEnvironmentId, manifest?: SourceManifestPreview | null): string | undefined {
  return OFFICIAL_INSTALL_PAGES[environment] ?? codingEnvironmentOptions(manifest).find((option) => option.id === environment)?.documentationUrl;
}
