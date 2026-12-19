import { findingsFixture, scenes as auditScenes, type Scene, type Step } from "../browser/maintenance-scenes";
import type { WizardState } from "../../src/types";
import type { DocumentationScenario } from "../../src/documentation-scenarios";

// Every screen and state of the app, in the order the contact sheet shows them.
// A scene starts from a documentation fixture scenario, merges a patch over it
// (plain objects merge one level deep) and clicks through `steps`, exactly as
// the maintenance audit does. A scene with `skip` has no state in the current
// UI: it stays on the list with its reason so it is captured the day the UI
// can show it. Remove `skip` then.

export interface CaptureScene {
  id: string;
  scenario: DocumentationScenario;
  patch?: Scene["patch"];
  scan?: Scene["scan"];
  steps?: Step[];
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
const noDocumentedUi = (what: string) => `The current UI has no ${what}.`;

const requirement = (id: string, label: string, detail: string) => ({ planId, items: [{ id, label, status: "missing" as const, detail }] });
const hostedError = (message: string) => ({ error: { code: "io", message, stage: "apply" } });

export const captureScenes: CaptureScene[] = [
  // Start
  { id: "home-welcome", scenario: "welcome" },
  { id: "provider-choice", scenario: "provider" },
  { id: "provider-choice-free", scenario: "provider", patch: { aiProvider: "free", aiModel: "", aiAccount: { available: true, authenticated: true, provider: "free", model: "", auth_mode: "api_key", usage_limited: false } as never } },
  // Setup steps
  { id: "step-description", scenario: "description" },
  { id: "step-identity", scenario: "identity" },
  { id: "step-components", scenario: "components" },
  { id: "step-coding-environments", scenario: "environments" },
  { id: "step-image-provider", scenario: "image-generation" },
  { id: "step-live-testing", scenario: "live-testing" },
  { id: "step-workflows", scenario: "workflows" },
  { id: "step-mcp", scenario: "mcp" },
  { id: "step-git", scenario: "git" },
  { id: "step-dry-run", scenario: "dry-run" },
  // Install, ready, finished
  { id: "install-in-progress", scenario: "recovery", patch: { screen: "install", recoveryChoice: null as never, installProgress: 46, installStage: "Download selected files", transaction: { state: "staging", last_checkpoint: "selective download", stages: stagesUpTo(2) as never, error: null, operations: [] as never, recovery: { resume_allowed: true, rollback_allowed: false, discard_staging_allowed: true, project_apply_started: false, recommended_action: "resume" } } as never } },
  { id: "install-applying", scenario: "recovery", patch: { screen: "install", recoveryChoice: null as never, installProgress: 82, installStage: "Apply the setup", transaction: { state: "applying", last_checkpoint: "apply", stages: stagesUpTo(8) as never, error: null, recovery: { resume_allowed: false, rollback_allowed: true, discard_staging_allowed: false, project_apply_started: true, recommended_action: "rollback" } } as never } },
  { id: "ready", scenario: "ready" },
  { id: "finished", scenario: "ready", patch: { finished: true } },
  // Manage
  audit("update-pick", "manage-overview"),
  audit("update-update", "manage-update-target-latest"),
  audit("update-update-pinned", "manage-update-target-pinned"),
  audit("review-update", "manage-update-review"),
  audit("review-repair", "manage-repair-review"),
  { id: "manage-repair-finish", scenario: "ready", patch: { maintenanceMode: "repair" } },
  audit("ready-after-update", "manage-update-finish"),
  audit("review-nothing-to-do", "manage-update-up-to-date"),
  { id: "manage-update-invalid-commit", scenario: "maintenance", patch: { sourceMode: "pinned_commit", pinnedRef: "not-a-commit", transactionError: "That is not a commit of the source repository. Paste the full 40-character commit hash." }, steps: [{ click: "Update everything" }] },
  // Coding clients
  { id: "clients-selected", scenario: "environments" },
  { id: "clients-deselected", scenario: "environments", patch: { primaryCodingEnvironment: "" as never, additionalCodingEnvironments: [] } },
  audit("update-parts-unavailable-client", "clients-unavailable-in-latest"),
  { id: "clients-refused", scenario: "environments", skip: noDocumentedUi("state for a client that setup refuses; a refusal shows only as unavailable in the latest source") },
  // Conflicts
  audit("conflict-unresolved", "conflicts-unresolved"),
  audit("conflict-resolved", "conflicts-diff"),
  // Recovery
  audit("recovery-resume", "recovery"),
  { id: "recovery-rollback-complete", scenario: "recovery", patch: { recoveryChoice: "rollback", transaction: { state: "rolled_back", last_checkpoint: "rollback record", error: null, recovery: { resume_allowed: false, rollback_allowed: false, discard_staging_allowed: false, project_apply_started: true, recommended_action: "none" } } as never } },
  { id: "recovery-without-provider", scenario: "recovery", patch: { aiAccount: { available: false, authenticated: false, provider: "claude_account", model: "", auth_mode: "unconfigured", usage_limited: false, error: "Claude Code could not be reached. Choose Check again." } as never } },
  // Failures
  audit("errors-plan-failed", "error-source-download-failed"),
  { id: "error-git-missing", scenario: "dry-run", patch: { setupRequirements: requirement("git", "Git", "Git was not found on this computer. Install Git and choose Check again.") as never } },
  { id: "error-node-missing", scenario: "dry-run", patch: { setupRequirements: requirement("node.hoi4_agent_tools", "Node.js", "Node.js was not found. HOI4 Agent Tools needs Node.js 24, or 22.19 or later.") as never } },
  { id: "error-python-unsupported", scenario: "dry-run", patch: { setupRequirements: requirement("python", "Python", "Python 3.9 was found. Python 3.10 or newer is needed.") as never } },
  { id: "error-own-key-refused", scenario: "provider", patch: { aiProvider: "claude", aiModel: "claude-haiku-5-5", aiAccount: { available: true, authenticated: false, provider: "claude", model: "claude-haiku-5-5", auth_mode: "api_key", usage_limited: false, error: "The provider refused this key. Check that you copied all of it and that it has credit." } as never } },
  { id: "error-free-model-daily-limit", scenario: "provider", patch: { aiProvider: "free", aiModel: "", aiAccount: { available: true, authenticated: true, provider: "free", model: "", auth_mode: "api_key", usage_limited: true } as never } },
  { id: "error-disk-full", scenario: "recovery", patch: { transaction: hostedError("There is not enough free space on the drive. Free some space, then resume. (os error 112)") as never } },
  { id: "error-no-write-permission", scenario: "recovery", patch: { transaction: hostedError("Setup cannot write to the project folder. Check the folder's permissions. (os error 5)") as never } },
  // Scan
  audit("import-scan-running", "scan-in-progress"),
  audit("import-scan-failed", "scan-failed"),
  { id: "scan-not-a-mod-folder", scenario: "existing", patch: { recoveryEntry: false, screen: "scan" }, scan: { complete: true, findings: [] }, skip: noDocumentedUi("distinct state for a folder that is not a mod; an empty scan shows the empty findings page (see import-findings-empty)") },
  audit("import-findings-empty", "scan-no-findings"),
  // Other
  { id: "about-licences", scenario: "welcome", skip: noDocumentedUi("About or licences view; the licences link in the side rail opens a file or a web page") },
  { id: "agent-start-found-not-verifiable", scenario: "ready", skip: noDocumentedUi("agent start state for a client that is found but cannot be verified (the npm claude case)") },
];

export { findingsFixture, projectRoot };
export type { WizardState };
