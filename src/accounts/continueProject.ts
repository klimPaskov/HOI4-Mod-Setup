// A synced project, continued on another computer. The account keeps the
// choices (clients, components, workflows, integrations, the step reached, a
// short history), never a path or a secret. "Continue on this computer" asks
// only for this computer's mod folder and uses the choices as pre-selections:
// a folder that already exists is opened the way "Import existing mod" does
// (scan and re-read its files, so the review and dry-run show any change before
// anything is written). Nothing here writes a file.

import type { ProjectDraft } from "./client";
import type { CodingEnvironmentId, ScreenId, WizardState } from "../types";

export type HistoryEvent = { event: "set_up" | "updated" | "repaired"; at: string; app_version: string };
export const HISTORY_LIMIT = 20;

/** Adds an event to the project's history, newest last, at most HISTORY_LIMIT. */
export function appendHistory(history: unknown, entry: HistoryEvent): HistoryEvent[] {
  const list = Array.isArray(history) ? history.filter((item): item is HistoryEvent => Boolean(item) && typeof item === "object" && typeof (item as HistoryEvent).event === "string") : [];
  return [...list, entry].slice(-HISTORY_LIMIT);
}

/** The event a finished run records: Manage's update and repair, or a new setup. Remove records nothing. */
export function historyEventFor(state: Pick<WizardState, "maintenanceResult" | "maintenanceMode" | "removalSummary">): HistoryEvent["event"] | null {
  if (state.removalSummary) return null;
  const mode = state.maintenanceResult?.mode ?? state.maintenanceMode;
  if (mode === "remove") return null;
  if (mode === "update") return "updated";
  if (mode === "repair" || mode === "reinstall") return "repaired";
  return "set_up";
}

/** What the account keeps of the choices. No paths, no keys, no credential references. */
export function accountConfig(state: WizardState): Record<string, unknown> {
  return {
    primaryCodingEnvironment: state.primaryCodingEnvironment,
    additionalCodingEnvironments: state.additionalCodingEnvironments,
    selectedComponents: state.selectedComponents,
    workflows: {
      mesh: state.meshSelected,
      superEvents: state.superEventsSelected,
      portraits: state.portraitPipeline.enabled ? state.portraitPipeline.provider : null,
      accelerator: state.acceleratorSelected === true,
      ...(state.tripoRoute ? { tripoRoute: state.tripoRoute } : {}),
    },
    integrations: {
      imageGeneration: { primary: state.imageGeneration.primary_provider, additional: state.imageGeneration.additional_providers },
      liveTesting: state.liveTesting.provider,
      git: state.gitMode,
    },
    step: state.screen,
    completed: state.screen === "ready" && !state.removalSummary,
    history: state.accountHistory ?? [],
  };
}

const text = (value: unknown): string | undefined => typeof value === "string" ? value : undefined;
const list = <T extends string>(value: unknown): T[] => Array.isArray(value) ? value.filter((item): item is T => typeof item === "string") : [];
const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/** The pre-selections a synced project's config gives. A field the config lacks (an older sync) keeps the app's value. */
export function restoreChoices(config: Record<string, unknown>, base: WizardState): Partial<WizardState> {
  const patch: Partial<WizardState> = {};
  const primary = text(config.primaryCodingEnvironment);
  if (primary) { patch.primaryCodingEnvironment = primary as CodingEnvironmentId; patch.codingEnvironmentsChosen = true; }
  if (Array.isArray(config.additionalCodingEnvironments)) patch.additionalCodingEnvironments = list<CodingEnvironmentId>(config.additionalCodingEnvironments);
  if (Array.isArray(config.selectedComponents)) patch.selectedComponents = list(config.selectedComponents);
  const workflows = record(config.workflows);
  if (typeof workflows.mesh === "boolean") patch.meshSelected = workflows.mesh;
  if (typeof workflows.superEvents === "boolean") patch.superEventsSelected = workflows.superEvents;
  if (typeof workflows.accelerator === "boolean") patch.acceleratorSelected = workflows.accelerator;
  if (workflows.tripoRoute === "mcp" || workflows.tripoRoute === "website") patch.tripoRoute = workflows.tripoRoute;
  if (typeof workflows.portraits === "string" && workflows.portraits) patch.portraitPipeline = { ...base.portraitPipeline, enabled: true, provider: workflows.portraits as WizardState["portraitPipeline"]["provider"] };
  const integrations = record(config.integrations);
  const image = record(integrations.imageGeneration);
  if (typeof image.primary === "string") patch.imageGeneration = { ...base.imageGeneration, primary_provider: image.primary, additional_providers: list(image.additional) };
  if (typeof integrations.liveTesting === "string") patch.liveTesting = { provider: integrations.liveTesting };
  if (integrations.git === "initialize" || integrations.git === "preserve" || integrations.git === "skip") patch.gitMode = integrations.git;
  if (Array.isArray(config.history)) patch.accountHistory = config.history as HistoryEvent[];
  return patch;
}

/** The folder this computer gave: its path and whether it already exists. */
export interface LocalFolder { path: string; exists: boolean }

/** Whether the continued project has a first screen that needs no folder, never reached without one. */
export function continueScreen(exists: boolean): ScreenId {
  return exists ? "scan" : "description";
}

/**
 * The state "Continue on this computer" starts from. An existing folder takes
 * the Import existing mod path (mode "existing", the scan screen), so its files
 * are re-read and any change shows in the review before anything is written.
 * A folder that does not exist yet takes the new-mod path. The synced choices
 * are pre-selections only.
 */
export function continueProjectState(base: WizardState, project: ProjectDraft, folder: LocalFolder): WizardState {
  return {
    ...base,
    ...restoreChoices(project.config, base),
    mode: folder.exists ? "existing" : "new",
    screen: continueScreen(folder.exists),
    recoveryEntry: false,
    identity: { ...base.identity, projectId: project.id, displayName: project.name || project.id, projectRoot: folder.path },
    // The folder was given for this computer, so a generated path never replaces it.
    projectPathsOverridden: true,
    projectPathStatus: "manual",
    transaction: undefined,
    transactionError: undefined,
    plan: undefined,
    scanContext: undefined,
    codexAnalysis: undefined,
    codexAnalysisRecord: undefined,
    removalSummary: undefined,
    maintenanceResult: undefined,
    maintenanceMode: undefined,
  };
}

export interface ContinueFolderDeps {
  pickFolder: () => Promise<{ path?: string | null; launcher_descriptor_path?: string | null; cancelled: boolean } | null>;
  checkLocation: (path: string, launcherDescriptorPath: string) => Promise<{ value?: { project_exists: boolean } | null }>;
}

/** Asks for this computer's mod folder, and whether it already exists here. Cancelling gives null and changes nothing. */
export async function chooseContinueFolder(deps: ContinueFolderDeps): Promise<(LocalFolder & { launcherDescriptorPath?: string }) | null> {
  const picked = await deps.pickFolder();
  if (!picked || picked.cancelled || !picked.path) return null;
  const check = await deps.checkLocation(picked.path, picked.launcher_descriptor_path ?? "");
  return { path: picked.path, exists: check.value?.project_exists === true, ...(picked.launcher_descriptor_path ? { launcherDescriptorPath: picked.launcher_descriptor_path } : {}) };
}
