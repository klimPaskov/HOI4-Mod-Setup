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

/** Shown in every client's Details. */
export const TRIPO_ACCOUNT_NOTE = "Personal Tripo accounts only. Team accounts are not supported yet.";

/** What to do next for each client Setup writes a `tripo` entry for: one
 * plain `line`, and the technical notes behind a Details disclosure. */
export const TRIPO_SIGN_IN: Record<string, { line: string; details: string[]; cliCheck: boolean }> = {
  claude_code: {
    line: "Now sign in to Tripo: open a terminal in the mod folder and run claude mcp login tripo. Your browser opens. Approve, then press Check.",
    details: [
      "Or type /mcp in a Claude Code session, pick tripo and press Authenticate.",
      "Claude Code needs \"type\": \"http\" in the entry. Setup writes it.",
      "A project server reads Pending approval until you approve it in an interactive session.",
      "claude -p cannot sign in, so sign in from an interactive session first.",
    ],
    cliCheck: true,
  },
  codex: {
    line: "Now sign in to Tripo: run codex mcp login tripo in the mod folder. Your browser opens. Approve, then press Check.",
    details: ["Start a new Codex chat after signing in, so Codex loads the Tripo tools.", "Codex reads project servers only in a trusted project, so trust the mod folder when Codex asks."],
    cliCheck: true,
  },
  cursor: {
    line: "Now sign in to Tripo: open Cursor Settings, go to MCPs and click Authenticate next to tripo. Approve in your browser, then press Check.",
    details: ["The MCPs page is under Customize in Cursor Settings."],
    cliCheck: false,
  },
  antigravity: {
    line: "Now sign in to Tripo: open MCP Servers in Antigravity and click Authenticate next to tripo. Approve in your browser, then press Check.",
    details: ["MCP Servers is under Customizations, Installed. Paste the code Antigravity shows if it asks for one."],
    cliCheck: false,
  },
  gemini_cli: {
    line: "Now sign in to Tripo: start Gemini CLI in the mod folder and type /mcp auth tripo. Your browser opens. Approve, then press Check.",
    details: ["Gemini CLI also opens the sign-in page the first time it uses tripo.", "Sign-in needs a browser on this computer, not over SSH."],
    cliCheck: true,
  },
  kiro: {
    line: "Now sign in to Tripo: open the mod folder in Kiro. Your browser opens when it connects. Approve, then press Check.",
    details: ["Its MCP Servers panel then shows tripo as Connected."],
    cliCheck: false,
  },
  qwen_code: { line: "Now sign in to Tripo: in Qwen Code type /mcp and sign in to tripo. Approve in your browser, then press Check.", details: [], cliCheck: false },
  opencode: { line: "Now sign in to Tripo: run opencode mcp auth tripo in the mod folder. Your browser opens. Approve, then press Check.", details: [], cliCheck: false },
  kilo_code: {
    line: "Now sign in to Tripo: open the mod folder in Kilo Code and sign in when it asks. Approve in your browser, then press Check.",
    details: ["If a needs_auth notice shows, click it to sign in."],
    cliCheck: false,
  },
  grok_build: {
    line: "Now sign in to Tripo: start Grok Build in the mod folder. Your browser opens. Approve, then press Check.",
    details: ["To sign in again, type /mcps in a session and press i."],
    cliCheck: false,
  },
};

/** The plain reason a selected client gets the website route instead. */
export function tripoUnsupportedReason(clientId: string): string {
  if (clientId === "aider") return "has no remote MCP sign-in, so it uses the website route.";
  if (tripoHandSetupClient(clientId)) return "is set up by hand, so it uses the website route unless you add Tripo there yourself.";
  return "has no tested Tripo MCP setup yet, so it uses the website route.";
}

function tripoHandSetupClient(clientId: string): boolean {
  return ["devin_desktop", "augment", "cline", "continue"].includes(clientId);
}

/** The technical note for a client set up by hand, shown under Details. */
export function tripoUnsupportedDetail(clientId: string): string | undefined {
  return tripoHandSetupClient(clientId)
    ? `To use the MCP there, add ${TRIPO_MCP_URL} as a Streamable HTTP server with OAuth on and no client id.`
    : undefined;
}

/** When to sign in, said above the lines. */
export const TRIPO_SIGN_IN_NOW = "Sign in once for each client below. Do it now, then press Check.";
export const TRIPO_SIGN_IN_AFTER_INSTALL = "You sign in once for each client below after Setup installs the files. The last screen shows these lines again with a Check button.";

/** Check states that mean the user still has to sign in. */
export function tripoNeedsSignIn(state: string): boolean {
  return state === "needs_authentication" || state === "listed" || state === "failed";
}

/** What pressing Check does, said next to the button. */
export const TRIPO_CHECK_NOTE = "Check asks each client to list its MCP servers. That can start the mod's own tool servers for a moment.";

// "I signed in" ticks for clients Setup cannot ask, kept for this session
// only and never written to disk.
const signInConfirmations = new Set<string>();

function confirmationKey(projectRoot: string, clientId: string): string {
  return `${projectRoot}\n${clientId}`;
}

export function tripoSignInConfirmed(projectRoot: string, clientId: string): boolean {
  return signInConfirmations.has(confirmationKey(projectRoot, clientId));
}

export function setTripoSignInConfirmed(projectRoot: string, clientId: string, confirmed: boolean): void {
  if (confirmed) signInConfirmations.add(confirmationKey(projectRoot, clientId));
  else signInConfirmations.delete(confirmationKey(projectRoot, clientId));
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

/** The state after the project folder changes: a route chosen for, or read
 * from, one folder says nothing about another, so both go. */
export function withoutTripoRoute<T extends Pick<WizardState, "tripoRoute" | "tripoRouteReadFor">>(current: T): T {
  if (current.tripoRoute === undefined && current.tripoRouteReadFor === undefined) return current;
  return { ...current, tripoRoute: undefined, tripoRouteReadFor: undefined };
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
    case "needs_authentication": return "Not signed in yet";
    case "pending_approval": return "Pending approval";
    case "failed": return "Not connected";
    case "listed": return "Listed";
    case "not_found": return "Not found";
    case "manual": return "Check in the client";
    default: return "Could not check";
  }
}
