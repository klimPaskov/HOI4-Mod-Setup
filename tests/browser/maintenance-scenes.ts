import type { ScanFinding, WizardState } from "../../src/types";
import type { DocumentationScenario } from "../../src/documentation-scenarios";
import { RETIRED_LIVE_PROVIDER } from "../../src/retired-live-testing";

// Scenes for the maintenance, recovery, import, 3D and error states. Each scene
// starts from a documented fixture scenario, merges a patch over its state
// (plain objects merge one level deep) and then clicks through `steps`. The
// browser fixture only compiles the patch hooks in (import.meta.env.DEV).

export type Step =
  | { click: string }
  | { check: string }
  | { open: string };

export interface Scene {
  id: string;
  group: "update" | "conflict" | "recovery" | "existing" | "mesh" | "mcp" | "live" | "git" | "errors";
  scenario: DocumentationScenario;
  patch?: Partial<WizardState> & Record<string, unknown>;
  scan?: NonNullable<Window["__HOI4_FIXTURE_SCAN__"]>;
  steps?: Step[];
}

const projectRoot = "C:\\Users\\Player\\Documents\\Paradox Interactive\\Hearts of Iron IV\\mod\\atlantis_rising";
const launcher = "C:\\Users\\Player\\Documents\\Paradox Interactive\\Hearts of Iron IV\\mod\\atlantis_rising.mod";

export const findingsFixture: ScanFinding[] = [
  { id: "profile.structure", label: "Gameplay and folder structure", value: "{\"focus_trees\":2,\"events\":14}", displayValue: "2 focus trees, 14 event files, 3 decision files, 41 localisation files", confidence: 0.94, status: "accepted", evidence: "Read common/national_focus, events and localisation.", evidencePath: "common/national_focus/" },
  { id: "descriptor.metadata", label: "Descriptor metadata", value: "{\"name\":\"Atlantis Rising\"}", displayValue: "Atlantis Rising, version 0.4.2, supports 1.19.*", confidence: 0.99, status: "accepted", evidence: "Read descriptor.mod.", evidencePath: "descriptor.mod" },
  { id: "descriptor.launcher", label: "Launcher file", value: launcher, displayValue: "atlantis_rising.mod next to the project folder", confidence: 0.97, status: "accepted", evidence: "The launcher file points at this project.", evidencePath: "atlantis_rising.mod" },
  { id: "profile.localisation", label: "Localisation conventions", value: "{\"languages\":[\"english\",\"german\"]}", displayValue: "English and German files, mixed naming", confidence: 0.61, status: "needs_review", evidence: "Two languages found; German names differ from English.", evidencePath: "localisation/" },
  { id: "installation.managed", label: "Existing setup", value: "{\"present\":true,\"valid\":true,\"component_ids\":[\"core.claude.instructions\",\"core.skills\"],\"workflow_3d_state\":\"not_selected\"}", displayValue: "A managed setup is installed", confidence: 1, status: "accepted", evidence: "Read .hoi4-mod-setup/installation.lock.json.", evidencePath: ".hoi4-mod-setup/installation.lock.json" },
];

const conflictPlan = (selected: string | null) => ({
  conflicts: [
    { id: "c1", path: "CLAUDE.md", options: ["keep", "replace", "merge", "rename", "skip"], selected },
    { id: "c2", path: ".claude/settings.json", options: ["keep", "replace", "skip"], selected: selected ? "keep" : null },
  ],
});

const updateOperations = [
  { id: "u1", component_id: "core.skills", action: "replace", destination: ".claude/skills/hoi4-focus/SKILL.md", local_state: "unmodified", rollback: "restore_backup" },
  { id: "u2", component_id: "core.skills", action: "replace", destination: ".claude/skills/hoi4-events/SKILL.md", local_state: "unmodified", rollback: "restore_backup" },
  { id: "u3", component_id: "core.agents", action: "merge", destination: "AGENTS.md", local_state: "modified", rollback: "reverse_merge" },
  { id: "u4", component_id: "wiki.snapshot", action: "create", destination: "hoi4_wiki/Modding.md", local_state: "absent", rollback: "remove_created" },
  { id: "u5", component_id: "core.claude.instructions", action: "skip", destination: "CLAUDE.md", local_state: "modified", rollback: "none" },
];

export const scenes: Scene[] = [
  // Update and repair: task picker and its pages
  { id: "update-pick", group: "update", scenario: "maintenance" },
  { id: "update-pick-no-plan", group: "update", scenario: "maintenance", patch: { plan: null as never, existingInstallationDetected: true } },
  { id: "update-pick-error", group: "errors", scenario: "maintenance", patch: { transactionError: "The update source could not be reached. Check your internet connection and try again." } },
  { id: "update-update", group: "update", scenario: "maintenance", steps: [{ click: "Update everything" }] },
  { id: "update-update-pinned", group: "update", scenario: "maintenance", patch: { sourceMode: "pinned_commit", pinnedRef: "" }, steps: [{ click: "Update everything" }] },
  { id: "update-update-reviewed", group: "update", scenario: "maintenance", scan: { findings: findingsFixture }, patch: { maintenanceEvidenceReady: true } },
  { id: "update-update-error", group: "errors", scenario: "maintenance", patch: { maintenanceEvidenceReady: true, transactionError: "The project review could not finish. Your files were not changed. Try again." }, scan: { findings: findingsFixture } },
  { id: "update-parts", group: "update", scenario: "maintenance", steps: [{ click: "Add or remove parts" }] },
  { id: "update-parts-opened", group: "update", scenario: "maintenance", patch: { meshSelected: true, installedWorkflow3dState: "not_selected", portraitPipeline: { enabled: true, provider: "local", providerStatus: "needs_hardware" } as never }, steps: [{ click: "Add or remove parts" } ] },
  { id: "update-parts-unavailable-client", group: "update", scenario: "maintenance", patch: { primaryCodingEnvironment: "codex", additionalCodingEnvironments: ["qoder"], manifestPreview: { coding_environments: [{ id: "claude_code", display_name: "Claude Code", description: "Project instructions, skills, agents, and MCP" }, { id: "codex", display_name: "Codex", description: "Project instructions, skills, agents, and MCP" }, { id: "cursor", display_name: "Cursor", description: "Project instructions, skills, agents, and MCP" }], unavailable_coding_environments: [{ id: "qoder", display_name: "Qoder" }] } as never }, steps: [{ click: "Add or remove parts" }] },
  { id: "update-parts-live", group: "live", scenario: "maintenance", patch: { selectedComponents: ["core.claude.instructions", "core.agents", "core.skills", "workflow.live_testing", "workflow.live_tools"], liveTesting: { provider: "hoi4_live_tools" } }, steps: [{ click: "Add or remove parts" }] },
  { id: "update-pick-installed-parts", group: "update", scenario: "maintenance", patch: { plan: null as never }, steps: [{ open: "Installed parts" }] },
  // Maintenance review, install and finish (the dry-run, install and ready screens in manage mode)
  { id: "review-update", group: "update", scenario: "maintenance", patch: { screen: "dry-run", maintenanceMode: "update", plan: { operations: updateOperations, conflicts: [] } as never } },
  { id: "review-repair", group: "update", scenario: "maintenance", patch: { screen: "dry-run", maintenanceMode: "repair", plan: { operations: updateOperations.slice(0, 2), conflicts: [] } as never } },
  { id: "review-remove", group: "update", scenario: "maintenance", patch: { screen: "dry-run", maintenanceMode: "remove", plan: { operations: updateOperations.map((operation) => ({ ...operation, action: "delete_managed" })), conflicts: [] } as never } },
  { id: "review-update-conflicts", group: "conflict", scenario: "maintenance", patch: { screen: "dry-run", maintenanceMode: "update", plan: { operations: updateOperations, conflicts: [{ id: "c1", path: "CLAUDE.md", options: ["keep", "replace", "merge"], selected: null }] } as never } },
  { id: "review-nothing-to-do", group: "update", scenario: "maintenance", patch: { screen: "dry-run", maintenanceMode: "update", plan: { operations: [], conflicts: [] } as never } },
  { id: "ready-after-removal", group: "update", scenario: "ready", patch: { maintenanceMode: "remove", removalSummary: { removed: 142, changed: ["AGENTS.md", "CLAUDE.md"], modFiles: ["descriptor.mod", "thumbnail.png", "README.md", "docs/design.md"] }, readiness: null as never } },
  { id: "install-update", group: "update", scenario: "maintenance", patch: { screen: "install", maintenanceMode: "update", installProgress: 40 } },
  { id: "ready-after-update", group: "update", scenario: "ready", patch: { maintenanceMode: "update", maintenanceResult: { mode: "update", version: "v1.0.0", added: 3, updated: 12, removed: 0, kept: 1 } as never } },
  { id: "clients-refused", group: "errors", scenario: "dry-run", patch: { primaryCodingEnvironment: "qoder", additionalCodingEnvironments: [], plan: null as never, manifestPreview: { coding_environments: [{ id: "claude_code", display_name: "Claude Code", description: "Project instructions, skills, agents, and MCP" }, { id: "codex", display_name: "Codex", description: "Project instructions, skills, agents, and MCP" }], unavailable_coding_environments: [{ id: "qoder", display_name: "Qoder" }] } as never, transactionError: "The selected source version does not offer the coding client qoder." } },
  // Conflict screen
  { id: "conflict-unresolved", group: "conflict", scenario: "maintenance", patch: { screen: "conflict", maintenanceMode: "update", plan: conflictPlan(null) as never } },
  { id: "conflict-resolved", group: "conflict", scenario: "maintenance", patch: { screen: "conflict", maintenanceMode: "update", plan: conflictPlan("keep") as never, conflictChoice: "keep" } },
  // Recovery
  { id: "recovery-resume", group: "recovery", scenario: "recovery" },
  { id: "recovery-rollback", group: "recovery", scenario: "recovery", patch: { recoveryChoice: "rollback", transaction: { state: "applying", recovery: { resume_allowed: false, rollback_allowed: true, discard_staging_allowed: false, project_apply_started: true, recommended_action: "rollback" }, error: { code: "io", message: "The process cannot access the file because it is being used by another process. (os error 32)", stage: "apply" } } as never } },
  { id: "recovery-no-error", group: "recovery", scenario: "recovery", patch: { transaction: { error: null, recovery: { resume_allowed: true, rollback_allowed: true, discard_staging_allowed: true, project_apply_started: true, recommended_action: "rollback" } } as never, recoveryChoice: "rollback" } },
  { id: "recovery-python", group: "errors", scenario: "recovery", patch: { transaction: { error: { code: "tool", message: "Python 3.10 or newer was not found on PATH", stage: "post-install checks" } } as never } },
  { id: "recovery-picker", group: "recovery", scenario: "recovery", patch: { transaction: null as never, screen: "recovery" } },
  { id: "recovery-picker-chosen", group: "recovery", scenario: "recovery", patch: { transaction: null as never, screen: "recovery", identity: { projectRoot } as never } },
  { id: "recovery-entry-existing", group: "recovery", scenario: "existing" },
  { id: "recovery-entry-launcher", group: "recovery", scenario: "existing", patch: { identity: { projectRoot, launcherDescriptorPath: launcher } as never } },
  // Existing project import
  { id: "import-folder-empty", group: "existing", scenario: "existing", patch: { recoveryEntry: false, identity: { projectRoot: "", launcherDescriptorPath: "" } as never } },
  { id: "import-folder-chosen", group: "existing", scenario: "existing", patch: { recoveryEntry: false, identity: { projectRoot, launcherDescriptorPath: launcher } as never } },
  { id: "import-scan-running", group: "existing", scenario: "existing", patch: { recoveryEntry: false, screen: "scan" }, scan: { complete: false, canCancel: true, progress: { stage: "reading_content", currentPath: "common/national_focus/atr_focus.txt", filesScanned: 412, directoriesScanned: 37, bytesRead: 5_200_000 } } },
  { id: "import-scan-done", group: "existing", scenario: "existing", patch: { recoveryEntry: false, screen: "scan" }, scan: { complete: true, findings: findingsFixture, progress: { stage: "complete", currentPath: ".", filesScanned: 1180, directoriesScanned: 96, bytesRead: 14_800_000 } } },
  { id: "import-scan-partial", group: "existing", scenario: "existing", patch: { recoveryEntry: false, screen: "scan" }, scan: { complete: true, partial: true, limitsHit: ["max_files"], findings: findingsFixture, progress: { stage: "complete", currentPath: ".", filesScanned: 50000, directoriesScanned: 4100, bytesRead: 900_000_000 } } },
  { id: "import-scan-failed", group: "errors", scenario: "existing", patch: { recoveryEntry: false, screen: "scan" }, scan: { complete: false, error: "The selected folder could not be scanned. Choose an accessible project folder." } },
  { id: "import-findings", group: "existing", scenario: "existing", patch: { recoveryEntry: false, screen: "findings", codexAnalysis: null as never, codexAnalysisRecord: null as never }, scan: { complete: true, findings: findingsFixture } },
  { id: "import-findings-empty", group: "errors", scenario: "existing", patch: { recoveryEntry: false, screen: "findings", codexAnalysis: null as never, codexAnalysisRecord: null as never }, scan: { complete: true, findings: [] } },
  // 3D models workflow
  { id: "mesh-workflows-on", group: "mesh", scenario: "workflows", patch: { meshSelected: true } },
  { id: "mesh-workflows-off", group: "mesh", scenario: "workflows", patch: { meshSelected: false, selectedComponents: ["core.claude.instructions", "core.agents"] } },
  { id: "mesh-key-missing", group: "mesh", scenario: "mcp", patch: { screen: "mesh", meshSelected: true, meshKeyStatus: "missing" } },
  { id: "mesh-key-present", group: "mesh", scenario: "mcp", patch: { screen: "mesh", meshSelected: true, meshKeyStatus: "present" } },
  { id: "mesh-key-verified", group: "mesh", scenario: "mcp", patch: { screen: "mesh", meshSelected: true, meshKeyStatus: "verified" } },
  { id: "mesh-key-error", group: "errors", scenario: "mcp", patch: { screen: "mesh", meshSelected: true, meshKeyStatus: "missing", transactionError: "The Meshy key could not be stored. Nothing in the project was changed." } },
  // MCP and credentials
  { id: "mcp-meshy-stored", group: "mcp", scenario: "mcp" },
  { id: "mcp-nothing", group: "mcp", scenario: "mcp", patch: { meshSelected: false, meshKeyStatus: "missing", selectedComponents: ["core.claude.instructions"], primaryCodingEnvironment: "" as never, additionalCodingEnvironments: [] } },
  // Live testing
  { id: "live-default", group: "live", scenario: "live-testing" },
  { id: "live-recorded-retired", group: "live", scenario: "live-testing", patch: { liveTesting: { provider: RETIRED_LIVE_PROVIDER } } },
  { id: "live-tools", group: "live", scenario: "live-testing", patch: { liveTesting: { provider: "hoi4_live_tools" } } },
  { id: "live-none", group: "live", scenario: "live-testing", patch: { liveTesting: { provider: "none" } } },
  // Online Git
  { id: "git-public", group: "git", scenario: "git" },
  { id: "git-local", group: "git", scenario: "git", patch: { gitOnlineAction: "none" } },
  { id: "git-push", group: "git", scenario: "git", patch: { gitOnlineAction: "push_remote", gitRemoteName: "origin", gitRemoteUrl: "" } },
  { id: "git-skip", group: "git", scenario: "git", patch: { gitMode: "skip" } },
  { id: "git-no-branch", group: "errors", scenario: "git", patch: { gitBranch: "" } },
  // Errors and empty states of the screens this group shares with the install flow
  { id: "errors-provider-unreachable", group: "errors", scenario: "provider", patch: { aiAccount: { available: false, authenticated: false, provider: "claude", model: "claude-haiku-5-5", auth_mode: "api_key", usage_limited: false, error: "The selected provider could not be reached by the desktop bridge." } as never } },
  { id: "errors-rate-limit", group: "errors", scenario: "provider", patch: { aiAccount: { available: true, authenticated: true, provider: "claude", model: "claude-haiku-5-5", auth_mode: "api_key", usage_limited: true } as never } },
  { id: "errors-plan-failed", group: "errors", scenario: "dry-run", patch: { plan: null as never, transactionError: "The changes could not be prepared: the source version could not be downloaded. Check your connection and try again." } },
  { id: "errors-offline-components", group: "errors", scenario: "components", patch: { manifestPreview: null as never, transactionError: "The source version could not be loaded. You appear to be offline." } },
  { id: "errors-install-failed-ready", group: "errors", scenario: "ready", patch: { transactionError: "Setup stopped while checking the installed files. Choose Update and repair to try again." } },
];
