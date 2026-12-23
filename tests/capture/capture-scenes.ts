import { findingsFixture, scenes as auditScenes, type Scene, type Step as AuditStep } from "../browser/maintenance-scenes";
import { setupFilePaths } from "../../src/documentation-paths";
import type { WizardState } from "../../src/types";
import type { DocumentationScenario } from "../../src/documentation-scenarios";

// Every screen and state of the app, in the order the contact sheet shows them.
// A scene starts from a documentation fixture scenario, merges a patch over it
// (plain objects merge one level deep) and clicks through `steps`, exactly as
// the maintenance audit does. A scene with `skip` has no state in the current
// UI: it stays on the list with its reason so it is captured the day the UI
// can show it. Remove `skip` then.

export type Step = AuditStep | { focus: string };

export interface CaptureScene {
  id: string;
  scenario: DocumentationScenario;
  patch?: Scene["patch"];
  scan?: Scene["scan"];
  steps?: Step[];
  /** Desktop commands the page may call, with the value each returns (a Tauri bridge stand-in). */
  backend?: Record<string, unknown>;
  /** Candidate selectors of one element to capture alone, the first that exists wins. */
  element?: string[];
  /** Device scale factor for an element capture. */
  scale?: number;
  /** A heading the contact sheet puts this state under. */
  group?: string;
  /** A window size other than the default 1280x820, for a phone-width state. */
  size?: { width: number; height: number };
  /** A browser name other than the Windows default, for a state that differs by system. */
  userAgent?: string;
  /** Why the current UI cannot show this state. */
  skip?: string;
}

const projectRoot = "C:\\Users\\Player\\Documents\\Paradox Interactive\\Hearts of Iron IV\\mod\\atlantis_rising";
const planId = "documentation-preview";

/** A scene of the maintenance audit, reused so the two lists never drift apart. */
function audit(id: string, as = id): CaptureScene {
  const scene = auditScenes.find((candidate) => candidate.id === id);
  if (!scene) throw new Error(`The maintenance audit has no scene "${id}".`);
  return { id: as, scenario: scene.scenario, patch: scene.patch, scan: scene.scan, steps: scene.steps };
}

const stageIds = ["preflight", "repository source resolution", "selective download", "checksum verification", "dry-run review", "backup", "staging", "validation", "apply", "post-install checks", "readiness report", "rollback record"];
const stagesUpTo = (active: number) => stageIds.map((id, index) => ({ id, status: index < active ? "complete" : index === active ? "active" : "pending" }));

// The messages below are the backend's own words: src-tauri/src/commands.rs
// (planning_user_message, git_requirement, python_requirement,
// node_requirement), agent_launch.rs and the OS error texts Rust prints.
const modRoot = `${projectRoot}\\`;
const diagnosticsLog = "C:\\Users\\Player\\AppData\\Local\\HOI4 Mod Setup\\logs\\diagnostics.log";
const SOURCE_FAILED = `The setup source could not be downloaded or prepared. Check your connection and try again; nothing was changed. Technical details: ${diagnosticsLog}`;
const requirements = (missing: "git" | "python" | "node") => ({
  planId,
  items: [
    { id: "git.project", label: "Git", status: missing === "git" ? "missing" : "ready", detail: missing === "git" ? "Git is not installed. Install it from git-scm.com, then choose Check again. Or go back to Choose Git setup and pick Skip Git setup, which continues without it." : "Git was found (C:\\Program Files\\Git\\cmd\\git.exe)." },
    { id: "python.agent_tools_bootstrap", label: "Python for HOI4 Agent Tools", status: missing === "python" ? "missing" : "ready", detail: missing === "python" ? "Python 3.9 or newer was not found. C:\\Users\\Player\\AppData\\Local\\Programs\\Python\\Python38\\python.exe is older than Python 3.9. Install it from python.org (the Python install manager or the classic installer both work), then choose Check again." : "Python from python.org was found (C:\\Users\\Player\\AppData\\Local\\Programs\\Python\\Python312\\python.exe)." },
    { id: "node.hoi4_agent_tools", label: "Node.js for HOI4 Agent Tools", status: missing === "node" ? "missing" : "ready", detail: missing === "node" ? "HOI4 Agent Tools needs Node.js 24 LTS, or Node.js 22.19 or later (64-bit), but this PC has Node.js 18.20.4. Install Node.js 24 LTS from https://nodejs.org/en/download (pick version 24 there; the newest LTS, 26, is not supported yet), or uninstall the current Node.js so Setup installs Node.js 24 for you. Then choose Check again. You can also turn off HOI4 Agent Tools in the setup choices." : "Node.js v24.11.1 was found (C:\\Program Files\\nodejs\\node.exe)." },
  ],
});
const linuxNodeMissing = { planId, items: [{ id: "node.hoi4_agent_tools", label: "Node.js for HOI4 Agent Tools", status: "missing", detail: "HOI4 Agent Tools needs Node.js 24, and none is installed at /usr/bin/node. Install Node.js 24 with your package manager, on Ubuntu and Debian from NodeSource. A Node.js from nodejs.org, nvm or a snap is not used." }] };
const journalError = (message: string, stage: string) => ({ error: { code: "transaction_error", message, stage } });
const recoveryOperations = (staged: number, status: string) => setupFilePaths(1145).map((path, index) => ({ id: `op-${index + 1}`, status: index < staged ? status : "pending", destination: `${modRoot}${path.replace(/\//g, "\\")}`, action: "create", external: false }));
const installTransaction = (state: string, checkpoint: string, active: number, done: number, doneStatus: string, project: boolean) => ({
  state,
  last_checkpoint: checkpoint,
  stages: stagesUpTo(active) as never,
  error: null,
  operations: recoveryOperations(done, doneStatus) as never,
  recovery: { resume_allowed: !project, rollback_allowed: project, discard_staging_allowed: !project, project_apply_started: project, recommended_action: project ? "rollback" : "resume" },
});

const localModel = { aiProvider: "local" as const, aiModel: "qwen3-coder", aiEndpoint: "http://127.0.0.1:11434/v1/chat/completions" };
const localSilent = { available: false, authenticated: false, provider: "local" as const, model: localModel.aiModel, auth_mode: "local_or_user_configured", usage_limited: false, error: "Nothing answers at this address. Start your local model app, then connect again." };
const removalOperation = (id: number, action: string, destination: string, local_state: string, resolution: string) => ({ id: `r${id}`, component_id: "core.skills", action, destination, local_state, local_sha256: "a".repeat(64), resolution, rollback: "restore_backup" });
const removalPlan = {
  plan_id: planId,
  conflicts: [], external_actions: [], generated_artifacts: [],
  operations: [
    removalOperation(1, "delete_managed", ".claude/skills/a/SKILL.md", "unmodified", "managed_remove"),
    removalOperation(2, "skip", "AGENTS.md", "modified", "keep_user_modification"),
    removalOperation(3, "skip", "CLAUDE.md", "unmodified", "reverse_merge_required"),
    removalOperation(4, "skip", "descriptor.mod", "unmodified", "mcp_route_release"),
  ],
  transaction: { stages: [], directories: [], backup_root: "b", staging_root: "s", project_root_mode: "existing", project_root_identity: "x" },
  approvals: { dry_run_reviewed: false, external_actions_reviewed: false, git_remote_approved: false, push_approved: false },
};

const emptyIdentity = { displayName: "", projectId: "", author: "", version: "0.1.0", supportedGameVersion: "1.19.*", projectRoot: "", defaultBranch: "main", scriptPrefix: "", primaryNamespace: "", descriptorTags: [], launcherDescriptorPath: "" };
const claudeCommand = { opened: false, problem: "not_verified", fix: "manual", command: "claude --permission-mode bypassPermissions", folder: projectRoot, message: "Claude Code was found on this computer, but Setup can start only the build from the official installer, because it can check who published it. To use the copy you have, open a terminal in the mod folder and run the command below." };
const conflictContent = {
  path: "CLAUDE.md",
  kind: "text",
  base: "# Atlantis Rising\n\nRules for the AI agent.\n\n- Edit only files under this folder.\n- Run the validator before every commit.\n",
  local: "# Atlantis Rising\n\nRules for the AI agent.\n\n- Edit only files under this folder.\n- Run the validator before every commit.\n- Keep every focus id prefixed with atr_.\n",
  incoming: "# Atlantis Rising\n\nRules for the AI agent.\n\n- Edit only files under this folder.\n- Run the validator before every commit.\n- Read the skill for a file type before editing it.\n",
  truncated: false,
  redacted: false,
};
const notAMod = [{ id: "descriptor.project.missing", label: "Project descriptor", value: "false", displayValue: "Project descriptor was not found.", confidence: 1, status: "needs_review" as const, evidence: "Project descriptor was not found.", evidencePath: "descriptor.mod" }];

/** The completion screen's green hero, which holds the "Open in <client>" block since 1.0, then the block alone as a fallback. */
const OPEN_IN_BLOCK = [".completion-hero", '[data-testid="open-in-client"]', ".agent-launch", ".open-in-client", ".ready-action", ".agent-start-panel"];
const OPEN_IN_PRIMARY = '.agent-launch .button.primary, [data-testid="open-in-client"] .button.primary, .open-in-client .button.primary, .ready-action .button.primary, .ready-action button';
const centrepiece = { group: "Centrepiece", scale: 2, element: OPEN_IN_BLOCK, scenario: "ready" as const };

// The relay's list as the desktop core hands it over.
const freeModelList = [["google/gemma-4-26b-a4b-it", "Gemma 4 26B", "Cloudflare", "best answers, about 20 seconds", "ready"], ["openai/gpt-oss-20b", "GPT-OSS 20B", "Cloudflare", "fastest, simpler texts", "ready"], ["z-ai/glm-5.3:free", "GLM 5.3", "OpenRouter", "large model, often busy", "busy"]]
  .map(([id, display_name, host, good_at, state], index) => ({ id, display_name, host, good_at, state, free: true, is_default: index === 0, default_reasoning_effort: "high", supported_reasoning_efforts: ["high"] }));

export const captureScenes: CaptureScene[] = [
  // Centrepiece
  { ...centrepiece, id: "centrepiece-open-in-normal" },
  { ...centrepiece, id: "centrepiece-open-in-focused", steps: [{ focus: OPEN_IN_PRIMARY }] },
  { ...centrepiece, id: "centrepiece-open-in-not-verified", backend: { open_in_coding_environment: claudeCommand }, patch: { primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: [] }, steps: [{ click: "Open in" }] },
  // Start
  { id: "home-welcome", scenario: "welcome" },
  { id: "provider-choice-own", scenario: "provider", steps: [{ open: "Claude API key" }] },
  // Home shows the three assistant tiles. The free one opens its model list; the old "Use my own AI" fold is the web edition's.
  { id: "provider-choice-free", scenario: "welcome", steps: [{ click: "Free model" }], backend: { ai_model_list: freeModelList } },
  // Setup steps
  { id: "step-description", scenario: "description" },
  { id: "step-identity", scenario: "identity" },
  { id: "step-components", scenario: "components" },
  { id: "step-coding-environments", scenario: "environments" },
  // Image generation is its own step again, between the coding clients and the parts.
  { id: "step-image-generation", scenario: "image-generation" },
  { id: "step-image-generation-off", scenario: "image-generation", steps: [{ click: "Let the AI make mod pictures" }] },
  { id: "step-live-testing", scenario: "live-testing" },
  { id: "step-workflows", scenario: "workflows" },
  { id: "step-mcp", scenario: "mcp" },
  { id: "step-git", scenario: "git" },
  { id: "step-dry-run", scenario: "dry-run" },
  // Install and ready (1,145 files, the 1,146th is the launcher file outside the project folder)
  { id: "install-preparing-files", scenario: "recovery", patch: { screen: "install", recoveryChoice: null as never, transaction: installTransaction("staging", "selective download", 6, 612, "staged", false) as never } },
  { id: "install-applying-files", scenario: "recovery", patch: { screen: "install", recoveryChoice: null as never, transaction: installTransaction("applying", "apply", 8, 700, "applied", true) as never } },
  // The first and the last of the four install steps.
  { id: "install-downloading", scenario: "recovery", patch: { screen: "install", recoveryChoice: null as never, transaction: installTransaction("preflight", "repository source resolution", 2, 0, "staged", false) as never } },
  { id: "install-testing", scenario: "recovery", patch: { screen: "install", recoveryChoice: null as never, transaction: installTransaction("applying", "readiness report", 10, 1145, "verified", true) as never } },
  // The connection check: a key the service cannot confirm, and a local model that does not answer.
  { id: "step-description-empty", scenario: "description", patch: { description: "", identity: emptyIdentity } },
  { id: "provider-key-not-checked", size: { width: 1280, height: 1400 }, scenario: "provider", patch: { aiAccount: { available: true, authenticated: true, provider: "claude", model: "claude-haiku-5-5", auth_mode: "api_key_unchecked", usage_limited: false } } },
  { id: "provider-local-not-answering", scenario: "welcome", patch: { ...localModel, aiAccount: localSilent }, backend: { ai_account_read: localSilent }, steps: [{ click: "Connect Local model" }] },
  // A chosen part that could not be installed is said in the title and in a box, with a way to try again.
  { id: "ready-part-missing", scenario: "ready", patch: { selectedComponents: ["core.skills", "workflow.live_testing", "workflow.live_tools"], liveTesting: { provider: "hoi4_live_tools" }, readiness: { openInCodex: true, coreReady: true, blockingCheckIds: [], checks: [{ id: "workflow.live_testing", label: "Live testing", status: "warn", blocking: false, message: "HOI4 Live Tools is not installed. HOI4 Live Tools setup failed (exit=1, timed_out=false): The release archive has an unexpected number of members." }] } as never } },
  { id: "ready-client-not-installed", scenario: "ready", patch: { clientsOnComputer: [] } },
  { id: "review-removal", scenario: "dry-run", patch: { maintenanceMode: "remove", plan: removalPlan as never } },
  { id: "removal-result", scenario: "ready", patch: { maintenanceMode: "remove", readiness: null as never, removalSummary: { removed: 1141, changed: ["AGENTS.md", "docs/design.md"], modFiles: ["descriptor.mod", "thumbnail.png"] } } },
  { id: "ready", scenario: "ready" },
  { id: "focus-ring-primary-button", scenario: "description", steps: [{ focus: ".footer-bar .button.primary" }] },
  // Manage
  audit("update-pick", "manage-overview"),
  audit("update-update", "manage-update-target-latest"),
  audit("update-update-pinned", "manage-update-target-pinned"),
  audit("review-update", "manage-update-review"),
  audit("review-repair", "manage-repair-review"),
  { id: "manage-repair-result", scenario: "ready", patch: { maintenanceMode: "repair", maintenanceResult: { mode: "repair", version: "v1.0.0", added: 2, updated: 5, removed: 0, kept: 1 } as never } },
  { id: "manage-update-result", scenario: "ready", patch: { maintenanceMode: "update", maintenanceResult: { mode: "update", version: "v1.0.0", added: 14, updated: 211, removed: 0, kept: 3 } as never } },
  audit("review-nothing-to-do", "manage-update-up-to-date"),
  { id: "manage-update-invalid-commit", scenario: "maintenance", patch: { sourceMode: "pinned_commit", pinnedRef: "not-a-commit", transactionError: SOURCE_FAILED }, steps: [{ click: "Update everything" }] },
  // Coding clients
  { id: "clients-two-selected", scenario: "environments" },
  { id: "clients-one-selected", scenario: "environments", patch: { primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: [] } },
  // The setup source names more clients than the page shows at once. One that was found is never folded away.
  { id: "clients-full-list", scenario: "environments", patch: { primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: [], clientsOnComputer: ["gemini_cli"], manifestPreview: { components: [], profiles: [], coding_environments: [["claude_code", "Claude Code"], ["codex", "Codex"], ["cursor", "Cursor"], ["qoder", "Qoder"], ["opencode", "OpenCode"], ["github_copilot", "GitHub Copilot (VS Code)"], ["gemini_cli", "Gemini CLI"], ["antigravity", "Antigravity"], ["grok_build", "Grok Build"], ["kilo_code", "Kilo Code"]].map(([id, display_name], index) => ({ id, display_name, default_primary: index === 0, mcp_support: "project" })) } as never } },
  { id: "clients-deselected", scenario: "environments", patch: { primaryCodingEnvironment: "" as never, additionalCodingEnvironments: [] } },
  audit("update-parts-unavailable-client", "clients-unavailable-in-latest"),
  { id: "clients-refused", scenario: "dry-run", patch: { primaryCodingEnvironment: "qoder", additionalCodingEnvironments: [], plan: null as never, manifestPreview: { coding_environments: [{ id: "claude_code", display_name: "Claude Code", description: "Project instructions, skills, agents, and MCP" }, { id: "codex", display_name: "Codex", description: "Project instructions, skills, agents, and MCP" }], unavailable_coding_environments: [{ id: "qoder", display_name: "Qoder" }] } as never, transactionError: "The selected source version does not offer the coding client qoder." } },
  // Conflicts (the comparison comes from the desktop bridge)
  { id: "conflicts-unresolved", scenario: "maintenance", patch: audit("conflict-unresolved").patch, backend: { preview_installation_conflict: conflictContent } },
  { id: "conflicts-diff", scenario: "maintenance", patch: audit("conflict-resolved").patch, backend: { preview_installation_conflict: conflictContent }, steps: [{ click: "Merge" }] },
  // Recovery
  { id: "recovery-resume", scenario: "recovery", patch: { recoveryChoice: "discard", transaction: { ...journalError("transaction error: the launcher descriptor path did not match the selected project root", "validation"), operations: recoveryOperations(1145, "staged").concat([{ id: "op-1146", status: "staged", destination: "C:\\Users\\Player\\Documents\\Paradox Interactive\\Hearts of Iron IV\\mod\\atlantis_rising.mod", action: "create", external: true }] as never) } as never } },
  { id: "recovery-undo-after-failure", scenario: "recovery", patch: { recoveryChoice: "rollback", aiAccount: { available: false, authenticated: false, provider: "claude_account", model: "", auth_mode: "unconfigured", usage_limited: false } as never, transaction: { ...installTransaction("applying", "apply", 8, 700, "applied", true), ...journalError("transaction error: post-install action mcp.hoi4_agent_tools could not use a file: Access is denied. (os error 5)", "post-install checks") } as never } },
  { id: "recovery-rollback-complete", scenario: "welcome", patch: { transactionError: "The partial setup was undone and your mod is as it was. You can start again." } },
  // Failures
  { id: "error-source-download-failed", scenario: "dry-run", patch: { plan: null as never, transactionError: SOURCE_FAILED } },
  // A failed step offers Get help in Discord with the one line about linking Discord.
  { id: "error-get-help-in-discord", scenario: "dry-run", patch: { plan: null as never, transactionError: SOURCE_FAILED }, element: [".screen-banner"] },
  { id: "error-git-missing", scenario: "dry-run", patch: { setupRequirements: requirements("git") as never } },
  { id: "error-node-unsupported", scenario: "dry-run", patch: { setupRequirements: requirements("node") as never } },
  { id: "error-python-unsupported", scenario: "dry-run", patch: { setupRequirements: requirements("python") as never } },
  { id: "error-own-key-refused", scenario: "description", patch: { aiProvider: "claude", aiModel: "claude-haiku-5-5", aiAccount: { available: true, authenticated: true, provider: "claude", model: "claude-haiku-5-5", auth_mode: "api_key", usage_limited: false } as never, transactionError: "The selected provider credential needs attention. Reconnect the setup assistant and try again." } },
  { id: "error-free-model-daily-limit", scenario: "description", patch: { aiProvider: "free", aiModel: "", aiAccount: { available: true, authenticated: true, provider: "free", model: "", auth_mode: "free", usage_limited: false } as never, transactionError: "The selected provider's usage is currently limited. Your draft and scan are unchanged; try again when usage is available." } },
  { id: "error-disk-full", scenario: "recovery", patch: { transaction: { ...installTransaction("staging", "selective download", 6, 612, "staged", false), ...journalError("transaction error: There is not enough space on the disk. (os error 112)", "staging") } as never } },
  { id: "error-no-write-permission", scenario: "recovery", patch: { transaction: { ...installTransaction("applying", "apply", 8, 40, "applied", true), ...journalError("transaction error: Access is denied. (os error 5)", "apply") } as never } },
  // Scan
  audit("import-scan-running", "scan-in-progress"),
  audit("import-scan-failed", "scan-failed"),
  { id: "scan-not-a-mod-folder", scenario: "existing", patch: { recoveryEntry: false, screen: "findings", codexAnalysis: null as never, codexAnalysisRecord: null as never }, scan: { complete: true, findings: notAMod } },
  audit("import-findings-empty", "scan-no-findings"),
  // Agent start
  { id: "agent-start-found-not-verifiable", scenario: "ready", backend: { open_in_coding_environment: claudeCommand }, patch: { primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: [] }, steps: [{ click: "Open in Claude Code" }] },
  // The Help page, opened from the title bar, in the window and at a phone width
  { id: "help-page", scenario: "welcome", steps: [{ click: "Help" }], group: "Help" },
  { id: "help-page-narrow", scenario: "welcome", steps: [{ click: "Help" }], group: "Help", size: { width: 390, height: 844 } },
  // A smaller window: the buttons of the result card go under its text.
  { id: "manage-update-result-client-missing-narrow", scenario: "ready", size: { width: 1029, height: 749 }, patch: { clientsOnComputer: [], maintenanceMode: "update", maintenanceResult: { mode: "update", version: "v1.0.0", added: 14, updated: 211, removed: 0, kept: 2440 } as never } },
  { id: "ready-narrow", scenario: "ready", size: { width: 960, height: 700 } },
  // Linux gets Node.js from the package manager, so the missing-tool box differs there.
  { id: "error-node-missing-linux", scenario: "dry-run", userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36", patch: { setupRequirements: linuxNodeMissing as never } },
  // No state in the product
  { id: "about-licences", scenario: "welcome", skip: "The product has no About or licences view. The Third-party licences link in the side rail opens the licence file or a web page." },
];

export { findingsFixture, projectRoot };
export type { WizardState };
