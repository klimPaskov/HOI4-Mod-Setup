// The Tripo route sub-step under the 3D toggle. The MCP route is the
// default: Setup writes one `tripo` entry into each supported client's
// project MCP file. The website route writes nothing, and the kit's agent
// then uses the Tripo website. Mirrors crates/hoi4-setup-core/src/tripo_mcp.rs.

import type { TripoRoute, WizardState } from "./types";

export const TRIPO_MCP_URL = "https://msapi.tripo3d.ai/mcp";

export const TRIPO_ROUTE_OPTIONS: Array<{ id: TripoRoute; label: string; detail: string }> = [
  {
    id: "mcp",
    label: "Tripo MCP (recommended)",
    detail: "The agent makes the model, rig and animations by direct tool calls. Uses Tripo credits for steps the website gives free.",
  },
  {
    id: "website",
    label: "Tripo website",
    detail: "Cheaper. Free preset animations and free retries. The agent drives your browser (Claude in Chrome) or guides you. Slower, and needs Chrome.",
  },
];

/** The honest cost note shown under the choice. */
export const TRIPO_COST_NOTE = "Both routes use the same Tripo credits. Preset animations, free trials and free retries are free only on the website, so the MCP route can cost more credits for the same model.";

/** What the kit checks at the first 3D task. */
export const TRIPO_FIRST_TASK_NOTE = "At the first 3D task the agent checks that its tool list holds the Tripo tools and makes one free, read-only call.";

/** The one sign-in line for each client Setup writes a `tripo` entry for. */
export const TRIPO_SIGN_IN: Record<string, { line: string; notes?: string[]; cliCheck: boolean }> = {
  claude_code: {
    line: "Run claude mcp login tripo in a terminal in the mod folder, or type /mcp in a session, pick tripo and press Authenticate.",
    notes: [
      "Claude Code needs \"type\": \"http\" in the entry. Setup writes it.",
      "A project server reads Pending approval until you approve it in an interactive session.",
      "claude -p cannot sign in, so sign in from an interactive session first.",
    ],
    cliCheck: true,
  },
  codex: {
    line: "Run codex mcp login tripo, then open a new Codex session.",
    notes: ["Codex reads project servers only in a trusted project, so trust the mod folder when Codex asks."],
    cliCheck: true,
  },
  cursor: { line: "In Cursor Settings open Customize, then MCPs, and press Authenticate next to tripo.", cliCheck: false },
  antigravity: { line: "Open Customizations, Installed, MCP Servers, press Authenticate next to tripo and paste the code when asked.", cliCheck: false },
  gemini_cli: { line: "Gemini CLI signs in on first use, or type /mcp auth tripo in a session.", cliCheck: true },
  kiro: { line: "Kiro opens the sign-in page when it connects. Its MCP Servers panel then shows tripo as Connected.", cliCheck: false },
  qwen_code: { line: "Open the /mcp dialog in Qwen Code and sign in to tripo.", cliCheck: false },
  opencode: { line: "Run opencode mcp auth tripo.", cliCheck: false },
  kilo_code: { line: "Kilo Code signs in on first use. Click its needs_auth notice if one shows.", cliCheck: false },
  grok_build: { line: "Grok Build opens the sign-in page on first use, or type /mcps in a session and press i.", cliCheck: false },
};

/** Why a selected client gets the website route instead. */
export function tripoUnsupportedReason(clientId: string): string {
  if (clientId === "aider") return "has no remote MCP sign-in, so it uses the website route.";
  if (["devin_desktop", "augment", "cline", "continue"].includes(clientId)) {
    return `is set up by hand. To use the MCP there, add ${TRIPO_MCP_URL} as a Streamable HTTP server with OAuth on and no client id. Otherwise it uses the website route.`;
  }
  return "has no tested Tripo MCP setup yet, so it uses the website route.";
}

export function tripoMcpSupported(clientId: string): boolean {
  return clientId in TRIPO_SIGN_IN;
}

export function selectedClientIds(state: Pick<WizardState, "primaryCodingEnvironment" | "additionalCodingEnvironments">): string[] {
  return Array.from(new Set([state.primaryCodingEnvironment, ...(state.additionalCodingEnvironments ?? [])].filter(Boolean)));
}

/** The selected clients split by whether Setup writes a `tripo` entry. */
export function tripoClients(state: Pick<WizardState, "primaryCodingEnvironment" | "additionalCodingEnvironments">): { supported: string[]; unsupported: string[] } {
  const ids = selectedClientIds(state);
  return { supported: ids.filter(tripoMcpSupported), unsupported: ids.filter((id) => !tripoMcpSupported(id)) };
}

/** The route the plan uses: the user's choice, the MCP default, or the
 * website when no selected client can use the MCP. */
export function effectiveTripoRoute(state: Pick<WizardState, "tripoRoute" | "primaryCodingEnvironment" | "additionalCodingEnvironments">): TripoRoute {
  if (tripoClients(state).supported.length === 0) return "website";
  return state.tripoRoute ?? "mcp";
}

/** The installed route, read from whether any supported client's MCP file
 * holds a `tripo` entry. */
export function installedTripoRoute(configuredClientIds: string[]): TripoRoute {
  return configuredClientIds.length > 0 ? "mcp" : "website";
}

/** The page text for a client's check state. */
export function tripoCheckLabel(state: string): string {
  switch (state) {
    case "connected": return "Connected";
    case "needs_authentication": return "Needs authentication";
    case "pending_approval": return "Pending approval";
    case "failed": return "Not connected";
    case "listed": return "Listed";
    case "not_found": return "Not found";
    case "manual": return "Check in the client";
    default: return "Could not check";
  }
}
