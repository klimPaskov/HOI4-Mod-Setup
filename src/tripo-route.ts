// The Tripo route sub-step under the 3D toggle. The MCP route is the
// default: Setup writes one `tripo` entry into each supported client's
// project MCP file. The website route writes nothing, and the kit's agent
// then uses the Tripo website. Mirrors crates/hoi4-setup-core/src/tripo_mcp.rs.

import type { SourceManifestPreview, TripoRoute, WizardState } from "./types";

export const TRIPO_MCP_URL = "https://msapi.tripo3d.ai/mcp";

/** The kit tool that unpacks a model the Tripo MCP returns. A kit whose 3D
 * workflow does not ship it has no MCP route. Mirrors KIT_MCP_ROUTE_FILE in
 * crates/hoi4-setup-core/src/tripo_mcp.rs. */
export const KIT_MCP_ROUTE_FILE = ".tools/3d_pipeline/tripo/mcp_fetch.py";

/** Shown when the chosen kit version has no MCP route yet. */
export const TRIPO_KIT_LACKS_MCP_NOTE = "This version of the kit has only the website route. Update later to use the Tripo MCP.";

/** False only when the loaded kit manifest lists the 3D workflow's files and
 * the MCP route file is not among them. Before the manifest loads this is
 * true, and the plan still checks the real kit. */
export function kitShipsTripoMcp(manifest?: Pick<SourceManifestPreview, "components"> | null): boolean {
  const files = manifest?.components?.find((component) => component.id === "workflow.3d")?.expected_files;
  if (!files) return true;
  return files.some((file) => file.path === KIT_MCP_ROUTE_FILE);
}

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

/** The honest cost note shown under the choice: the tripo-mcp lane's
 * measurement of 5 December 2026, merged with the website's free steps. */
export const TRIPO_COST_NOTE = "Measured on 5 December 2026, the Tripo MCP charged about two thirds of Tripo's listed prices. The website stays cheaper for animated units, because preset clips, free trials and free retries are free only there, while each preset clip is a paid retarget on the MCP.";

/** Shown in every client's Details. */
export const TRIPO_ACCOUNT_NOTE = "Personal Tripo accounts only. Team accounts are not supported yet.";

/** What to do for each client Setup writes a `tripo` entry for. `how` is the
 * plain step, finished by `tripoSignInLine` with when to do it. `command`,
 * when there is one, is shown in mono. The technical notes sit behind a
 * Details disclosure. */
export const TRIPO_SIGN_IN: Record<string, { how: string; command?: string; details: string[]; cliCheck: boolean }> = {
  claude_code: {
    how: "open a terminal in the mod folder and run claude mcp login tripo. Your browser opens. Approve",
    command: "claude mcp login tripo",
    details: [
      "Or type /mcp in a Claude Code session, pick tripo and press Authenticate.",
      "Claude Code needs \"type\": \"http\" in the entry. Setup writes it.",
      "A project server reads Pending approval until you approve it in an interactive session.",
      "claude -p cannot sign in, so sign in from an interactive session first.",
    ],
    cliCheck: true,
  },
  codex: {
    how: "run codex mcp login tripo in the mod folder. Your browser opens. Approve",
    command: "codex mcp login tripo",
    details: ["Start a new Codex chat after signing in, so Codex loads the Tripo tools.", "Codex reads project servers only in a trusted project, so trust the mod folder when Codex asks."],
    cliCheck: true,
  },
  cursor: {
    how: "open Cursor Settings, go to MCPs and click Authenticate next to tripo. Approve in your browser",
    details: ["The MCPs page is under Customize in Cursor Settings."],
    cliCheck: false,
  },
  antigravity: {
    how: "open MCP Servers in Antigravity and click Authenticate next to tripo. Approve in your browser",
    details: ["MCP Servers is under Customizations, Installed. Paste the code Antigravity shows if it asks for one."],
    cliCheck: false,
  },
  gemini_cli: {
    how: "start Gemini CLI in the mod folder and type /mcp auth tripo. Your browser opens. Approve",
    command: "/mcp auth tripo",
    details: ["Gemini CLI also opens the sign-in page the first time it uses tripo.", "Sign-in needs a browser on this computer, not over SSH."],
    cliCheck: true,
  },
  kiro: {
    how: "open the mod folder in Kiro. Your browser opens when it connects. Approve",
    details: ["Its MCP Servers panel then shows tripo as Connected."],
    cliCheck: false,
  },
  qwen_code: { how: "in Qwen Code type /mcp and sign in to tripo. Approve in your browser", command: "/mcp", details: [], cliCheck: false },
  opencode: { how: "run opencode mcp auth tripo in the mod folder. Your browser opens. Approve", command: "opencode mcp auth tripo", details: [], cliCheck: false },
  kilo_code: {
    how: "open the mod folder in Kilo Code and sign in when it asks. Approve in your browser",
    details: ["If a needs_auth notice shows, click it to sign in."],
    cliCheck: false,
  },
  grok_build: {
    how: "start Grok Build in the mod folder. Your browser opens. Approve",
    details: ["To sign in again, type /mcps in a session and press i."],
    cliCheck: false,
  },
};

/** When the sign-in happens: `now` where the entry exists (the Ready screen
 * and Update and repair), `after` on a new install's Workflows step. */
export type TripoSignInWhen = "now" | "after";

/** A client's full sign-in line. */
export function tripoSignInLine(clientId: string, when: TripoSignInWhen, terminalButton = false): string {
  const how = TRIPO_SIGN_IN[clientId]?.how ?? "";
  // The Ready screen's own "Open project terminal" button opens a terminal
  // in the mod folder, so the terminal clients point at it.
  const command = TRIPO_SIGN_IN[clientId]?.command;
  if (when === "now" && terminalButton && command && TERMINAL_CLIENTS.includes(clientId)) {
    return `Press Open project terminal at the top of this screen, then paste: ${command}. Your browser opens. Approve, then press Check.`;
  }
  // Where the entry exists the section title already says "Sign in to
  // Tripo", so the line starts with the verb.
  return when === "now"
    ? `${how.charAt(0).toUpperCase()}${how.slice(1)}, then press Check.`
    : `After the install, sign in to Tripo: ${how}, then press Check on the last screen.`;
}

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
export const TRIPO_SIGN_IN_WHEN: Record<TripoSignInWhen, string> = {
  now: "Sign in once per client below, and the agent checks the connection at its first 3D task.",
  after: "After the install you sign in once per client, and the agent checks the connection at its first 3D task.",
};

const TERMINAL_CLIENTS = ["claude_code", "codex"];

/** The website route's summary: what the user still does, and what Claude
 * in Chrome is. */
export const TRIPO_WEBSITE_NOTE = "Setup writes no Tripo MCP entry. The agent uses the Tripo website through Claude in Chrome, the Chrome extension that lets the agent use your browser. Before your first 3D task, sign in to tripo3d.ai in Chrome. Nothing else to set up here.";

/** Shown under Check until a client is connected. */
export const TRIPO_REACHABLE_NOTE = "Tripo's server can be reached. This does not mean you are signed in yet.";

/** The colour of a client's check state: green when connected, amber when
 * the user still has something to do, grey when Setup could not tell. */
export function tripoCheckTone(state: string): "pass" | "review" | "muted" {
  if (state === "connected") return "pass";
  if (["needs_authentication", "pending_approval", "failed", "listed"].includes(state)) return "review";
  return "muted";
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
export function effectiveTripoRoute(state: Pick<WizardState, "tripoRoute" | "primaryCodingEnvironment" | "additionalCodingEnvironments" | "manifestPreview">): TripoRoute {
  if (tripoClients(state).supported.length === 0) return "website";
  if (!kitShipsTripoMcp(state.manifestPreview)) return "website";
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
    case "manual":
    case "unavailable": return "Could not ask this client";
    default: return "Could not check";
  }
}
