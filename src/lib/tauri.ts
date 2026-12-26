import { launcherPickerStart, projectPickerStart, rememberLauncherFolder, rememberProjectFolder } from "./recent-folders";
import { findingDisplayValue, findingLabel } from "../findings";
import type { AcceleratorStatus, AgentSetupResult, SetupRequirement, TripoMcpCheck, TripoRoute } from "../types";
import type { AiAccountStatus, ProviderLoginProgress, AiAnalysisRequest, AiModelOption, AiProviderId, AiProviderProfile, AppUpdateStatus, CodexAccountStatus, CodexAnalysisConfirmationValues, CodexAnalysisRecord, CodexAnalysisRequest, CodexAnalysisResult, CodexLoginStart, CodingEnvironmentId, ConflictPreview, ContextDocument, ContextImage, ContextPick, CredentialReference, FolderSelection, GeneratedArtifactPreview, GitOnlineAction, GitOnlinePlan, GitOnlineResult, ImageGenerationSelection, LiveTestingSelection, InstallationPlan, LocalPortraitDiscovery, LocalPortraitInstallResult, OpenInCodexResult, ProjectLocationCheck, ReadinessReport, ScanProgress, ScanSnapshot, SourceManifestPreview, SuggestedProjectPaths, TransactionJournal, UpdateSourceSelection, WizardState, WorkflowHealthResult, AgentStartResult } from "../types";

interface RawScanFinding {
  id: string;
  category?: string;
  key: string;
  value: unknown;
  model_excerpt?: string | null;
  status: string;
  origin?: "deterministic" | "provider_suggested" | "user_confirmed";
  confidence?: number;
  blocking?: boolean;
  proposed_action?: string | null;
  decision_state?: "pending" | "accepted" | "edited" | "rejected";
  recommendation?: string | null;
  evidence?: Array<{ path: string; confidence: number; note?: string }>;
}

interface RawScanConflict {
  id: string;
  path: string;
  kind: string;
  severity: string;
  details?: string | null;
}

interface RawScanResult {
  scan_id: string;
  project_root: string;
  completed_at?: string | null;
  partial?: boolean;
  cancelled?: boolean;
  limits_hit?: string[];
  files_scanned?: number;
  directories_scanned?: number;
  bytes_read?: number;
  profile_stats?: ScanSnapshot["profileStats"];
  findings?: RawScanFinding[];
  conflicts?: RawScanConflict[];
}

interface RawScanProgress {
  request_id: string;
  stage: string;
  current_path: string;
  files_scanned: number;
  directories_scanned: number;
  bytes_read: number;
  profile_stats?: ScanSnapshot["profileStats"];
}

interface RawReadinessReport {
  checks: Array<{ id: string; label: string; status: string; blocking: boolean; message?: string }>;
  open_in_codex: { enabled: boolean; blocking_check_ids: string[] };
  core_ready: boolean;
  codex?: { authenticated_during_setup: boolean; analysis_status: string; confirmed_field_count: number };
}

interface ReadinessInput {
  project_id: string;
  project_root: string;
  workflow_3d_state: string;
  portrait_provider?: string;
  portrait_provider_status?: string;
}

/** A mod this app knows on this computer, for Home. */
export type KnownProject = {
  /** What the other commands take. */
  project_root: string;
  /** For people. */
  shown_path: string;
  /** The descriptor name, else the folder name. */
  name: string;
  /** RFC 3339. */
  last_used: string | null;
  /** Coding client ids, for example claude_code, codex, antigravity. */
  clients: string[];
  primary_client: string | null;
  /** `unrecorded`: the folder is there and its setup record is not. */
  state: "ready" | "interrupted" | "missing" | "unrecorded";
  /** `action` is what the journal still allows: resume, rollback or discard_staging. */
  interrupted: { transaction_id: string; state: string; action?: string } | null;
  /** The commit of the setup package it was installed with. */
  source_commit: string | null;
};

interface TauriCommandMap {
  known_projects: { args: Record<string, never>; result: KnownProject[] };
  known_project_cover: { args: { projectRoot: string }; result: string | null };
  remember_project_use: { args: { projectRoot: string }; result: void };
  forget_project: { args: { projectRoot: string }; result: void };
  home_tool_versions: { args: Record<string, never>; result: { name: string; version: string; line?: string }[] };
  app_update_check: { args: Record<string, never>; result: AppUpdateStatus };
  app_update_install: { args: Record<string, never>; result: void };
  ai_provider_profiles: { args: Record<string, never>; result: AiProviderProfile[] };
  ai_model_list: { args: { provider: string; endpoint: string }; result: AiModelOption[] };
  ai_account_read: { args: { provider: string; model: string; reasoningEffort: string; endpoint: string }; result: AiAccountStatus };
  store_ai_provider_credential: { args: { provider: string; value: string }; result: boolean };
  remove_ai_provider_credential: { args: { provider: string }; result: boolean };
  openrouter_sign_in: { args: Record<string, never>; result: boolean };
  openrouter_sign_in_cancel: { args: Record<string, never>; result: void };
  openrouter_sign_in_link: { args: Record<string, never>; result: string | null };
  draft_mod_description: { args: { provider: string; model: string; reasoningEffort: string; endpoint: string; note: string }; result: string };
  store_image_generation_credential: { args: { provider: string; field: string; value: string }; result: CredentialReference };
  image_generation_credential_status: { args: { provider: string; field: string }; result: CredentialReference | null };
  imagegen_sign_in_status: { args: { projectRoot: string }; result: ImagegenSignInStatus };
  imagegen_status: { args: { projectRoot: string }; result: ImagegenStatus | null };
  imagegen_end_fallback: { args: { projectRoot: string }; result: ImagegenStatus };
  imagegen_comfy_status: { args: { projectRoot: string }; result: ComfyStatus | null };
  imagegen_comfy_use: { args: { projectRoot: string; route: "local" | "remote"; endpoint: string | null }; result: ComfyStatus };
  imagegen_comfy_setup: { args: { projectRoot: string }; result: ComfyStatus };
  imagegen_comfy_test: { args: { projectRoot: string }; result: ComfyTest };
  imagegen_comfy_stop: { args: { projectRoot: string }; result: ComfyStop };
  imagegen_allow_setup_keychain: { args: { projectRoot: string }; result: { schema: number; ok: boolean; setting: string; value: string; source: string } };
  imagegen_login_risk_note: { args: { projectRoot: string }; result: string };
  imagegen_sign_in: { args: { projectRoot: string }; result: ImagegenSignInStatus };
  imagegen_doctor: { args: { projectRoot: string }; result: string };
  move_image_generation_credential: { args: { fromProvider: string; fromField: string; toField: string }; result: CredentialReference | null };
  remove_image_generation_credential: { args: { provider: string; field: string }; result: boolean };
  ai_analyze: { args: { request: AiAnalysisRequest }; result: CodexAnalysisResult };
  approve_scan_evidence: { args: { projectRoot: string; scanId: string; evidence: Array<{ reference: string; path: string; excerpt: string; excerpt_sha256: string; confidence?: number | null }> }; result: void };
  codex_account_read: { args: Record<string, never>; result: CodexAccountStatus };
  codex_login_start: { args: { mode: "browser" | "device" }; result: CodexLoginStart };
  codex_login_wait: { args: { loginId: string }; result: CodexAccountStatus };
  codex_login_cancel: { args: { loginId: string }; result: void };
  claude_login_start: { args: Record<string, never>; result: string };
  claude_login_wait: { args: { loginId: string; model: string }; result: AiAccountStatus };
  claude_login_cancel: { args: { loginId: string }; result: void };
  claude_logout: { args: Record<string, never>; result: void };
  provider_account_login: { args: { provider: AiProviderId; logout: boolean }; result: string };
  provider_account_cancel: { args: { provider: AiProviderId; attemptId: string }; result: void };
  provider_account_login_wait: { args: { provider: AiProviderId; attemptId: string }; result: AiAccountStatus };
  provider_account_pending: { args: { provider: AiProviderId }; result: string | null };
  provider_account_progress: { args: { provider: AiProviderId; attemptId: string }; result: ProviderLoginProgress };
  provider_account_open_link: { args: { provider: AiProviderId; attemptId: string }; result: void };
  open_codex_login_url: { args: { url: string }; result: void };
  open_external_url: { args: { url: string }; result: void };
  preview_gallery_page: { args: { projectRoot: string }; result: string | null };
  open_preview_gallery: { args: { projectRoot: string }; result: void };
  open_third_party_licenses: { args: Record<string, never>; result: void };
  codex_logout: { args: Record<string, never>; result: void };
  codex_analyze: { args: { request: CodexAnalysisRequest; model: string; reasoningEffort: string }; result: CodexAnalysisResult };
  confirm_codex_analysis: { args: { record: CodexAnalysisRecord; confirmedFields: string[]; confirmedValues: unknown }; result: CodexAnalysisRecord };
  pick_project_folder: { args: { start?: string }; result: FolderSelection };
  account_export_save: { args: { fileName: string; json: string }; result: boolean };
  pick_launcher_folder: { args: { start?: string }; result: FolderSelection };
  suggest_project_paths: { args: { projectId: string }; result: SuggestedProjectPaths };
  check_project_location: { args: { projectRoot: string; launcherDescriptorPath: string }; result: ProjectLocationCheck };
  detect_coding_environments: { args: Record<string, never>; result: string[] };
  pick_context_documents: { args: Record<string, never>; result: ContextPick<ContextDocument> };
  pick_context_images: { args: Record<string, never>; result: ContextPick<ContextImage> };
  forget_context_attachment: { args: { id: string }; result: void };
  read_diagnostics: { args: Record<string, never>; result: string };
  preview_source_manifest: { args: { sourceMode: WizardState["sourceMode"]; pinnedRef: string }; result: SourceManifestPreview };
  store_meshy_credential: { args: { value: string }; result: CredentialReference };
  meshy_credential_status: { args: Record<string, never>; result: CredentialReference | null };
  remove_meshy_credential: { args: { reference: CredentialReference }; result: void };
  scan_project: { args: { root: string; requestId: string; launcherDescriptorPath?: string | null }; result: RawScanResult };
  cancel_scan: { args: { requestId: string }; result: void };
  evaluate_readiness: { args: { input: ReadinessInput }; result: RawReadinessReport };
  run_3d_health_check: { args: { projectRoot: string }; result: WorkflowHealthResult };
  inspect_local_portrait_provider: { args: { configuredRoot?: string | null; serverUrl: string }; result: LocalPortraitDiscovery };
  install_local_portrait_workflows: { args: { comfyuiRoot: string }; result: LocalPortraitInstallResult };
  run_mcp_health_check: { args: { projectRoot: string }; result: WorkflowHealthResult };
  tripo_mcp_status: { args: { projectRoot: string | null; clientIds: string[] }; result: string[] };
  accelerator_status: { args: Record<string, never>; result: AcceleratorStatus };
  accelerator_install: { args: Record<string, never>; result: string };
  accelerator_switch: { args: { on: boolean }; result: boolean };
  accelerator_remove: { args: Record<string, never>; result: boolean };
  extender_status: { args: Record<string, never>; result: AcceleratorStatus };
  extender_install: { args: Record<string, never>; result: string };
  extender_remove: { args: Record<string, never>; result: boolean };
  tripo_mcp_check: { args: { projectRoot: string | null; clientIds: string[] }; result: TripoMcpCheck };
  preview_descriptors: { args: { state: WizardState }; result: GeneratedArtifactPreview[] };
  preview_installation_conflict: { args: { planId: string; path: string }; result: ConflictPreview };
  build_installation_plan: { args: { state: WizardState }; result: InstallationPlan };
  build_maintenance_plan: { args: { mode: "update" | "repair" | "reinstall" | "remove"; projectRoot: string; analysisOverride?: CodexAnalysisRecord | null; addOptionalComponents?: string[]; portraitPipeline?: WizardState["portraitPipeline"]; imageGeneration?: ImageGenerationSelection; liveTesting?: LiveTestingSelection; primaryCodingEnvironment?: CodingEnvironmentId; additionalCodingEnvironments?: CodingEnvironmentId[]; analysisConfirmationValues?: CodexAnalysisConfirmationValues; updateSource?: UpdateSourceSelection; meshMotionLibrary?: boolean; tripoRoute?: TripoRoute; reportToolFaults?: boolean }; result: InstallationPlan };
  approve_installation: { args: { planId: string }; result: void };
  check_installation_requirements: { args: { planId: string }; result: SetupRequirement[] };
  check_tools_before_start: { args: Record<string, never>; result: SetupRequirement[] };
  install_missing_tools: { args: { planId: string }; result: null };
  run_agent_setup: { args: { planId: string; projectRoot: string }; result: AgentSetupResult };
  resolve_installation_conflict: { args: { planId: string; path: string; choice: string }; result: InstallationPlan };
  apply_installation: { args: { planId: string; projectRoot: string }; result: TransactionJournal };
  rollback_installation: { args: { projectRoot: string; transactionId: string }; result: TransactionJournal };
  read_transaction_journal: { args: { projectRoot: string; transactionId: string }; result: TransactionJournal };
  find_interrupted_transaction: { args: { projectRoot: string }; result: TransactionJournal | null };
  resume_installation: { args: { projectRoot: string; transactionId: string }; result: TransactionJournal };
  discard_installation_staging: { args: { projectRoot: string; transactionId: string }; result: TransactionJournal };
  open_in_codex: { args: { projectRoot: string }; result: OpenInCodexResult };
  open_in_coding_environment: { args: { projectRoot: string; environment: CodingEnvironmentId }; result: AgentStartResult };
  command_permissions_status: { args: { projectRoot: string }; result: boolean };
  set_command_permissions: { args: { projectRoot: string; enabled: boolean }; result: boolean };
  agent_features: { args: { projectRoot: string; environment: CodingEnvironmentId }; result: string[] };
  project_fault_reports_status: { args: { projectRoot: string }; result: boolean };
  usage_data_status: { args: Record<string, never>; result: UsageDataStatus };
  usage_data_consent: { args: { share: boolean }; result: UsageDataStatus };
  usage_data_reset: { args: Record<string, never>; result: UsageDataReset };
  usage_data_sent: { args: Record<string, never>; result: string };
  usage_data_record_setup_run: { args: { run: SetupRunKind; outcome: SetupRunOutcome; primaryEnvironment: string; retries: number; durationS: number }; result: boolean };
  git_online_prepare: { args: { projectRoot: string; action: Exclude<GitOnlineAction, "none">; remoteName: string; repository: string; branch: string }; result: GitOnlinePlan };
  git_online_action: { args: { projectRoot: string; planId: string; confirmed: boolean; transactionId?: string | null }; result: GitOnlineResult };
}

/** The "Help improve these tools" setting in ~/.hoi4-agent/settings.json. `share_usage_data` is null until the user answered. */
export interface UsageDataStatus {
  share_usage_data: boolean | null;
  install_id: string | null;
  pending: number;
  sent: number;
  sent_file: string;
}

export interface UsageDataReset {
  old_deleted: boolean | null;
  install_id: string;
}

export type SetupRunKind = "install" | "update" | "repair";
export type SetupRunOutcome = "worked" | "worked_after_retry" | "failed" | "abandoned";

/** Whether the mod's agent reports tool faults without asking first. Null when it cannot be read. */
export async function projectFaultReportsStatus(projectRoot: string): Promise<boolean | null> {
  return invokeCommand("project_fault_reports_status", { projectRoot });
}

export async function usageDataStatus(): Promise<CommandResult<UsageDataStatus>> {
  return invokeCommandResult("usage_data_status", {});
}

/** Save the answer. Call it only once the user confirmed. */
export async function usageDataConsent(share: boolean): Promise<CommandResult<UsageDataStatus>> {
  return invokeCommandResult("usage_data_consent", { share });
}

export async function usageDataReset(): Promise<CommandResult<UsageDataReset>> {
  return invokeCommandResult("usage_data_reset", {});
}

export async function usageDataSent(): Promise<CommandResult<string>> {
  return invokeCommandResult("usage_data_sent", {});
}

export async function usageDataRecordSetupRun(args: TauriCommandMap["usage_data_record_setup_run"]["args"]): Promise<CommandResult<boolean>> {
  return invokeCommandResult("usage_data_record_setup_run", args);
}

export async function checkForAppUpdate(): Promise<CommandResult<AppUpdateStatus>> {
  return invokeCommandResult("app_update_check", {});
}

export async function installAppUpdate(): Promise<CommandResult<void>> {
  return invokeCommandResult("app_update_install", {});
}

type Invoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
export interface CommandResult<T> {
  value: T | null;
  error?: string;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined"
    && "__TAURI_INTERNALS__" in (window as unknown as Record<string, unknown>);
}

async function resolveInvoke(): Promise<Invoke | null> {
  try {
    const module = await import("@tauri-apps/api/core");
    return module.invoke as Invoke;
  } catch {
    return null;
  }
}

export async function invokeCommand<Command extends keyof TauriCommandMap>(
  command: Command,
  args: TauriCommandMap[Command]["args"],
): Promise<TauriCommandMap[Command]["result"] | null> {
  return (await invokeCommandResult(command, args)).value;
}

export async function invokeCommandResult<Command extends keyof TauriCommandMap>(
  command: Command,
  args: TauriCommandMap[Command]["args"],
): Promise<CommandResult<TauriCommandMap[Command]["result"]>> {
  const invoke = await resolveInvoke();
  if (!invoke) return { value: null, error: "The packaged desktop bridge is unavailable." };
  try {
    return { value: await invoke<TauriCommandMap[Command]["result"]>(command, args as Record<string, unknown>) };
  } catch (error) {
    return {
      value: null,
      error: typeof error === "string" ? error : error instanceof Error ? error.message : "The desktop command failed.",
    };
  }
}

export async function storeMeshyCredential(value: string): Promise<CredentialReference | null> {
  if (!value.trim()) return null;
  return invokeCommand("store_meshy_credential", { value });
}

export async function readMeshyCredential(): Promise<CredentialReference | null> {
  return invokeCommand("meshy_credential_status", {});
}

export async function removeMeshyCredential(reference: CredentialReference): Promise<boolean> {
  return (await invokeCommandResult("remove_meshy_credential", { reference })).error === undefined;
}

export async function readCodexAccount(): Promise<CodexAccountStatus | null> {
  return invokeCommand("codex_account_read", {});
}

export async function readAiProviderProfiles(): Promise<AiProviderProfile[]> {
  return (await invokeCommand("ai_provider_profiles", {})) ?? [];
}

export async function readAiModels(provider: string, endpoint: string): Promise<AiModelOption[]> {
  return (await invokeCommand("ai_model_list", { provider, endpoint })) ?? [];
}

export async function readAiAccount(
  provider: string,
  model: string,
  reasoningEffort: string,
  endpoint: string,
): Promise<AiAccountStatus | null> {
  return invokeCommand("ai_account_read", {
    provider,
    model,
    reasoningEffort,
    endpoint,
  });
}

export async function storeAiProviderCredential(provider: string, value: string): Promise<boolean> {
  if (!value.trim()) return false;
  return (await invokeCommand("store_ai_provider_credential", { provider, value })) === true;
}

export async function removeAiProviderCredential(provider: string): Promise<boolean> {
  return (await invokeCommand("remove_ai_provider_credential", { provider })) === true;
}

/** Sign in with OpenRouter in the system browser; the key goes to the OS vault. */
export async function openRouterSignIn(): Promise<CommandResult<boolean>> {
  return invokeCommandResult("openrouter_sign_in", {});
}

export async function cancelOpenRouterSignIn(): Promise<void> {
  await invokeCommandResult("openrouter_sign_in_cancel", {});
}

/** The OpenRouter sign-in page while a sign-in waits, for Copy link. */
export async function readOpenRouterSignInLink(): Promise<string | null> {
  const result = await invokeCommandResult("openrouter_sign_in_link", {});
  return typeof result.value === "string" ? result.value : null;
}

/** The magic wand: the selected setup assistant's fuller version of a note. */
export async function draftModDescription(provider: string, model: string, reasoningEffort: string, endpoint: string, note: string): Promise<CommandResult<string>> {
  return invokeCommandResult("draft_mod_description", { provider, model, reasoningEffort, endpoint, note });
}

export async function storeImageGenerationCredential(provider: string, field: string, value: string): Promise<CredentialReference | null> {
  if (!value.trim()) return null;
  return invokeCommand("store_image_generation_credential", { provider, field, value });
}

/** What hoi4-imagegen reports for its ChatGPT sign-in. Setup never sees the tokens. */
export interface ImagegenSignInStatus {
  signed_in: boolean;
  detail: string;
}

export async function imagegenSignInStatus(projectRoot: string): Promise<CommandResult<ImagegenSignInStatus>> {
  return invokeCommandResult("imagegen_sign_in_status", { projectRoot });
}

/** `hoi4-imagegen status --json`, schema 1: sign-in, pacing and any slowdown. */
export interface ImagegenStatus {
  schema: number;
  version: string;
  sign_in: { state: "signed_in" | "expired" | "none" | "revoked" | "waiting"; waiting_until?: string | null };
  pacing?: { limit?: number | null; configured?: number | null; reason?: string | null } | null;
  fallback?: { active: boolean; kind?: "rate_limit" | "plan_limit" | null; ends_at?: string | null; reason?: string | null } | null;
}

/** The status, or null for a hoi4-imagegen release without the command. */
export async function imagegenStatus(projectRoot: string): Promise<CommandResult<ImagegenStatus | null>> {
  return invokeCommandResult("imagegen_status", { projectRoot });
}

export async function imagegenEndFallback(projectRoot: string): Promise<CommandResult<ImagegenStatus>> {
  return invokeCommandResult("imagegen_end_fallback", { projectRoot });
}

/** `hoi4-imagegen comfy status --json`, schema 1. Setup shows only these fields. */
export interface ComfyStatus {
  schema: number;
  route: "local" | "remote" | "none";
  local: { endpoint: string; reachable: boolean; missing: string[]; message: string };
  remote: { key_present: boolean; state: "none" | "creating" | "ready" | "idle" | "error"; workers_running: number; price_per_hour_usd?: number | null; verified_on_real_runpod: boolean; message: string; spent_usd?: number | null; cap_usd?: number | null };
}

/** `hoi4-imagegen comfy test --json`. */
export interface ComfyTest {
  schema: number;
  ok: boolean;
  route: string;
  seconds?: number | null;
  cost_estimate?: { usd_low?: number | null; usd_high?: number | null; price_per_hour_usd?: number | null } | null;
  error?: { code: string; message: string; next_step: string } | null;
  notes?: string[];
  verified_on_real_runpod: boolean;
}

export async function imagegenComfyStatus(projectRoot: string): Promise<CommandResult<ComfyStatus | null>> {
  return invokeCommandResult("imagegen_comfy_status", { projectRoot });
}

export async function imagegenComfyUse(projectRoot: string, route: "local" | "remote", endpoint?: string): Promise<CommandResult<ComfyStatus>> {
  return invokeCommandResult("imagegen_comfy_use", { projectRoot, route, endpoint: endpoint ?? null });
}

export async function imagegenComfySetup(projectRoot: string): Promise<CommandResult<ComfyStatus>> {
  return invokeCommandResult("imagegen_comfy_setup", { projectRoot });
}

/** `hoi4-imagegen comfy stop --json`. */
export interface ComfyStop {
  schema: number;
  ok: boolean;
  cancelled: string[];
  failed: { id: string; code: string; message?: string }[];
  workers_running: number;
  error?: { code: string; message: string; next_step: string } | null;
}

export async function imagegenComfyStop(projectRoot: string): Promise<CommandResult<ComfyStop>> {
  return invokeCommandResult("imagegen_comfy_stop", { projectRoot });
}

export async function imagegenAllowSetupKeychain(projectRoot: string): Promise<CommandResult<{ schema: number; ok: boolean; setting: string; value: string; source: string }>> {
  return invokeCommandResult("imagegen_allow_setup_keychain", { projectRoot });
}

export async function imagegenComfyTest(projectRoot: string): Promise<CommandResult<ComfyTest>> {
  return invokeCommandResult("imagegen_comfy_test", { projectRoot });
}

/** The risk note text the user must confirm before signing in. */
export async function imagegenLoginRiskNote(projectRoot: string): Promise<CommandResult<string>> {
  return invokeCommandResult("imagegen_login_risk_note", { projectRoot });
}

/** Launches `hoi4-imagegen login --accept-risk` after the user confirmed the note; the binary opens the browser itself. */
export async function imagegenSignIn(projectRoot: string): Promise<CommandResult<ImagegenSignInStatus>> {
  return invokeCommandResult("imagegen_sign_in", { projectRoot });
}

export async function imagegenDoctor(projectRoot: string): Promise<CommandResult<string>> {
  return invokeCommandResult("imagegen_doctor", { projectRoot });
}

export async function readImageGenerationCredential(provider: string, field: string): Promise<CredentialReference | null> {
  return invokeCommand("image_generation_credential_status", { provider, field });
}

/** Move a key saved for an older image provider into hoi4-imagegen. The value never leaves the credential store; only the new reference returns. */
export async function moveImageGenerationCredential(fromProvider: string, fromField: string, toField: string): Promise<CredentialReference | null> {
  return (await invokeCommandResult("move_image_generation_credential", { fromProvider, fromField, toField })).value ?? null;
}

export async function removeImageGenerationCredential(provider: string, field: string): Promise<boolean> {
  return (await invokeCommandResult("remove_image_generation_credential", { provider, field })).error === undefined;
}

export async function startClaudeLogin(): Promise<CommandResult<string>> {
  return invokeCommandResult("claude_login_start", {});
}

export async function waitForClaudeLoginResult(loginId: string, model: string): Promise<CommandResult<AiAccountStatus>> {
  return invokeCommandResult("claude_login_wait", { loginId, model });
}

export async function cancelClaudeLogin(loginId: string): Promise<boolean> {
  if (!loginId.trim()) return false;
  return (await invokeCommandResult("claude_login_cancel", { loginId })).error === undefined;
}

export async function logoutClaudeResult(): Promise<CommandResult<void>> {
  return invokeCommandResult("claude_logout", {});
}

export async function startProviderAccountLogin(provider: AiProviderId): Promise<CommandResult<string>> {
  return invokeCommandResult("provider_account_login", { provider, logout: false });
}

export async function readAiAccountResult(provider: AiProviderId, model: string, reasoningEffort: string, endpoint: string): Promise<CommandResult<AiAccountStatus>> {
  return invokeCommandResult("ai_account_read", { provider, model, reasoningEffort, endpoint });
}

export async function cancelProviderAccountLogin(provider: AiProviderId, attemptId: string): Promise<CommandResult<void>> {
  return invokeCommandResult("provider_account_cancel", { provider, attemptId });
}

export async function logoutProviderAccount(provider: AiProviderId): Promise<CommandResult<string>> {
  return invokeCommandResult("provider_account_login", { provider, logout: true });
}

export async function waitForProviderAccountLogin(provider: AiProviderId, attemptId: string): Promise<CommandResult<AiAccountStatus>> {
  return invokeCommandResult("provider_account_login_wait", { provider, attemptId });
}

export async function readPendingProviderAccount(provider: AiProviderId): Promise<CommandResult<string | null>> {
  return invokeCommandResult("provider_account_pending", { provider });
}

/** How far a provider sign-in attempt has come, as its helper reports it. */
export async function readProviderAccountProgress(provider: AiProviderId, attemptId: string): Promise<CommandResult<ProviderLoginProgress>> {
  return invokeCommandResult("provider_account_progress", { provider, attemptId });
}

/** Open the sign-in link the helper read from the provider CLI. */
export async function openProviderAccountLink(provider: AiProviderId, attemptId: string): Promise<CommandResult<void>> {
  return invokeCommandResult("provider_account_open_link", { provider, attemptId });
}

export async function startCodexLogin(mode: "browser" | "device"): Promise<CodexLoginStart | null> {
  return invokeCommand("codex_login_start", { mode });
}

export async function waitForCodexLogin(loginId: string): Promise<CodexAccountStatus | null> {
  return invokeCommand("codex_login_wait", { loginId });
}

export async function waitForCodexLoginResult(loginId: string): Promise<CommandResult<CodexAccountStatus>> {
  return invokeCommandResult("codex_login_wait", { loginId });
}

export async function cancelCodexLogin(loginId: string): Promise<boolean> {
  if (!loginId.trim()) return false;
  return (await invokeCommandResult("codex_login_cancel", { loginId })).error === undefined;
}

export async function openCodexLoginUrlResult(url: string): Promise<CommandResult<void>> {
  return invokeCommandResult("open_codex_login_url", { url });
}

export async function openExternalUrlResult(url: string): Promise<CommandResult<void>> {
  return invokeCommandResult("open_external_url", { url });
}

/** The page that opens the kit's preview gallery in the project, or null
 * while the agent has written none. */
export async function previewGalleryPageResult(projectRoot: string): Promise<CommandResult<string | null>> {
  return invokeCommandResult("preview_gallery_page", { projectRoot });
}

export async function openThirdPartyLicensesResult(): Promise<CommandResult<void>> {
  return invokeCommandResult("open_third_party_licenses", {});
}

export async function openPreviewGalleryResult(projectRoot: string): Promise<CommandResult<void>> {
  return invokeCommandResult("open_preview_gallery", { projectRoot });
}

export async function logoutCodex(): Promise<boolean> {
  return (await logoutCodexResult()).error === undefined;
}

export async function logoutCodexResult(): Promise<CommandResult<void>> {
  return invokeCommandResult("codex_logout", {});
}

export async function runCodexAnalysis(request: CodexAnalysisRequest, model = "gpt-5.6-luna", reasoningEffort = "xhigh"): Promise<CodexAnalysisResult | null> {
  return invokeCommand("codex_analyze", { request, model, reasoningEffort });
}

export async function runCodexAnalysisResult(
  request: CodexAnalysisRequest,
  model: string,
  reasoningEffort: string,
): Promise<CommandResult<CodexAnalysisResult>> {
  return invokeCommandResult("codex_analyze", { request, model, reasoningEffort });
}

export async function runAiAnalysis(request: AiAnalysisRequest): Promise<CodexAnalysisResult | null> {
  return invokeCommand("ai_analyze", { request });
}

export async function runAiAnalysisResult(
  request: AiAnalysisRequest,
): Promise<CommandResult<CodexAnalysisResult>> {
  return invokeCommandResult("ai_analyze", { request });
}

export async function approveScanEvidence(
  projectRoot: string,
  scanId: string,
  evidence: Array<{ reference: string; path: string; excerpt: string; excerpt_sha256: string; confidence?: number | null }>,
): Promise<boolean> {
  return (await invokeCommandResult("approve_scan_evidence", { projectRoot, scanId, evidence })).error === undefined;
}

export async function confirmCodexAnalysis(record: CodexAnalysisRecord, confirmedFields: string[], confirmedValues: unknown): Promise<CodexAnalysisRecord | null> {
  return invokeCommand("confirm_codex_analysis", { record, confirmedFields, confirmedValues });
}

/** Saves the account data export through the system save dialog. False when cancelled, null outside the desktop app. */
export async function saveAccountExport(fileName: string, json: string): Promise<boolean | null> {
  return invokeCommand("account_export_save", { fileName, json });
}

/** The mod folder picker opens beside the last mod folder chosen on this computer. */
export async function pickProjectFolder(): Promise<FolderSelection | null> {
  const selection = await invokeCommand("pick_project_folder", { start: projectPickerStart() });
  if (selection?.path && !selection.cancelled) rememberProjectFolder(selection.path);
  return selection;
}

/** The mod directory picker opens in the last one chosen on this computer. */
export async function pickLauncherFolder(): Promise<FolderSelection | null> {
  const selection = await invokeCommand("pick_launcher_folder", { start: launcherPickerStart() });
  if (selection?.path && !selection.cancelled) rememberLauncherFolder(selection.path);
  return selection;
}

export async function pickContextDocuments(): Promise<CommandResult<ContextPick<ContextDocument>>> {
  return invokeCommandResult("pick_context_documents", {});
}

export async function pickContextImages(): Promise<CommandResult<ContextPick<ContextImage>>> {
  return invokeCommandResult("pick_context_images", {});
}

export async function forgetContextAttachment(id: string): Promise<boolean> {
  if (!id.trim()) return false;
  return (await invokeCommandResult("forget_context_attachment", { id })).error === undefined;
}

/** Recent redacted diagnostics for the user to copy into a report. */
export async function readDiagnostics(): Promise<string | null> {
  return invokeCommand("read_diagnostics", {});
}

/** Coding clients on this computer's PATH (existence only, nothing is run). */
export async function detectCodingEnvironments(): Promise<string[] | null> {
  return invokeCommand("detect_coding_environments", {});
}

export async function suggestProjectPaths(projectId: string): Promise<SuggestedProjectPaths | null> {
  return invokeCommand("suggest_project_paths", { projectId });
}

/** What exists at a typed project folder, so a bad folder is reported at the identity step. */
export async function checkProjectLocation(projectRoot: string, launcherDescriptorPath: string): Promise<CommandResult<ProjectLocationCheck>> {
  return invokeCommandResult("check_project_location", { projectRoot, launcherDescriptorPath });
}

export async function previewSourceManifest(sourceMode: WizardState["sourceMode"], pinnedRef: string): Promise<SourceManifestPreview | null> {
  return (await previewSourceManifestResult(sourceMode, pinnedRef)).value;
}

export async function previewSourceManifestResult(sourceMode: WizardState["sourceMode"], pinnedRef: string): Promise<CommandResult<SourceManifestPreview>> {
  return invokeCommandResult("preview_source_manifest", { sourceMode, pinnedRef });
}

function newScanRequestId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  return `scan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export async function scanProject(
  root: string,
  onProgress?: (progress: ScanProgress) => void,
  onRequestId?: (requestId: string) => void,
  launcherDescriptorPath?: string,
): Promise<ScanSnapshot | null> {
  const requestId = newScanRequestId();
  onRequestId?.(requestId);
  let unlisten: (() => void) | undefined;
  try {
    if (onProgress) {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        unlisten = await listen<RawScanProgress>("scan-progress", (event) => {
          if (event.payload.request_id !== requestId) return;
          onProgress({
            stage: event.payload.stage,
            currentPath: event.payload.current_path,
            filesScanned: event.payload.files_scanned,
            directoriesScanned: event.payload.directories_scanned,
            bytesRead: event.payload.bytes_read,
            profileStats: event.payload.profile_stats,
          });
        });
      } catch {
        // The browser preview has no Tauri event bus; the final command result remains authoritative.
      }
    }
    const result = await invokeCommand("scan_project", {
      root,
      requestId,
      launcherDescriptorPath: launcherDescriptorPath || null,
    });
    if (!result) return null;
    return {
      findings: [...(result.findings ?? []).map((finding) => ({
        id: finding.id,
        category: finding.category,
        label: `${finding.origin === "provider_suggested" ? "Suggested" : finding.origin === "user_confirmed" ? "Confirmed" : "Detected"} · ${findingLabel(finding.key)}`,
        value: typeof finding.value === "string" ? finding.value : JSON.stringify(finding.value) ?? "",
        displayValue: findingDisplayValue(finding.key, typeof finding.value === "string" ? finding.value : JSON.stringify(finding.value) ?? ""),
        evidenceExcerpt: finding.model_excerpt ?? (typeof finding.value === "string" ? finding.value : JSON.stringify(finding.value) ?? ""),
        confidence: finding.confidence ?? Math.max(0, ...(finding.evidence ?? []).map((evidence) => evidence.confidence)),
        evidencePath: finding.evidence?.[0]?.path,
        status: finding.status === "blocking" ? "blocking" as const : finding.status === "needs_review" ? "needs_review" as const : "accepted" as const,
        evidence: (finding.evidence ?? []).map((evidence) => `${evidence.path}${evidence.note ? ` - ${evidence.note}` : ""}`).join("; "),
        origin: finding.origin ?? "deterministic",
        recommendation: finding.recommendation ?? undefined,
        blocking: finding.blocking ?? finding.status === "blocking",
        proposedAction: finding.proposed_action ?? undefined,
        decisionState: finding.decision_state ?? "pending",
      })), ...(result.conflicts ?? []).map((conflict) => ({
        id: conflict.id,
        category: "conflict",
        label: `${conflict.severity === "block" ? "Blocking conflict" : "Conflict"} · ${conflict.kind.replaceAll("_", " ")}`,
        value: conflict.details ?? conflict.kind,
        evidenceExcerpt: conflict.details ?? conflict.kind,
        confidence: 1,
        evidencePath: conflict.path,
        status: conflict.severity === "block" ? "blocking" as const : "needs_review" as const,
        evidence: `${conflict.path} - ${conflict.details ?? conflict.kind}`,
        origin: "deterministic" as const,
        recommendation: conflict.severity === "block" ? "Resolve this blocking conflict before planning." : "Review this conflict before planning.",
      }))],
      scanId: result.scan_id,
      projectRoot: result.project_root,
      completedAt: result.completed_at,
      partial: result.partial ?? false,
      cancelled: result.cancelled ?? false,
      limitsHit: result.limits_hit ?? [],
      filesScanned: result.files_scanned ?? 0,
      directoriesScanned: result.directories_scanned ?? 0,
      bytesRead: result.bytes_read ?? 0,
      profileStats: result.profile_stats,
    };
  } finally {
    unlisten?.();
  }
}

export async function cancelScan(requestId: string): Promise<CommandResult<void>> {
  return invokeCommandResult("cancel_scan", { requestId });
}

export async function evaluateReadiness(projectRoot: string, projectId: string, optional3d: string, portraitPipeline?: WizardState["portraitPipeline"]): Promise<ReadinessReport | null> {
  const input: ReadinessInput = {
    project_id: projectId,
    project_root: projectRoot,
    workflow_3d_state: optional3d,
  };
  if (portraitPipeline) {
    input.portrait_provider = portraitPipeline.provider;
    input.portrait_provider_status = portraitPipeline.providerStatus;
  }
  const { value: raw, error } = await invokeCommandResult("evaluate_readiness", {
    input,
  });
  // A check that could not run is a result too. Without one the last page would wait for it forever.
  if (!raw) return error && isTauriRuntime() ? {
    openInCodex: false,
    coreReady: false,
    blockingCheckIds: ["readiness.run"],
    checks: [{ id: "readiness.run", label: "Final check", status: "blocked", blocking: true, message: `Setup could not check the installed files. ${error}` }],
  } : null;
  return {
    openInCodex: raw.open_in_codex.enabled,
    coreReady: raw.core_ready,
    blockingCheckIds: raw.open_in_codex.blocking_check_ids,
    codex: raw.codex,
    checks: raw.checks.map((check) => ({
      id: check.id,
      label: check.label,
      status: check.status,
      blocking: check.blocking,
      message: check.message ?? "",
    })),
  };
}

export async function run3DHealthCheck(projectRoot: string): Promise<WorkflowHealthResult | null> {
  return invokeCommand("run_3d_health_check", { projectRoot });
}

export async function inspectLocalPortraitProvider(configuredRoot: string, serverUrl: string): Promise<LocalPortraitDiscovery | null> {
  return invokeCommand("inspect_local_portrait_provider", {
    configuredRoot: configuredRoot.trim() || null,
    serverUrl,
  });
}

export async function installLocalPortraitWorkflows(comfyuiRoot: string): Promise<CommandResult<LocalPortraitInstallResult>> {
  return invokeCommandResult("install_local_portrait_workflows", { comfyuiRoot });
}

export async function tripoMcpStatus(projectRoot: string, clientIds: string[]): Promise<CommandResult<string[]>> {
  return invokeCommandResult("tripo_mcp_status", { projectRoot: projectRoot.trim() || null, clientIds });
}

export async function tripoMcpCheck(projectRoot: string, clientIds: string[]): Promise<CommandResult<TripoMcpCheck>> {
  if (!isTauriRuntime()) return { value: null, error: "The Tripo check runs in the desktop app." };
  return invokeCommandResult("tripo_mcp_check", { projectRoot: projectRoot.trim() || null, clientIds });
}

export async function acceleratorStatus(): Promise<CommandResult<AcceleratorStatus>> {
  if (!isTauriRuntime()) return { value: null, error: "The accelerator is installed from the desktop app." };
  return invokeCommandResult("accelerator_status", {});
}

export async function acceleratorInstall(): Promise<CommandResult<string>> {
  return invokeCommandResult("accelerator_install", {});
}

export async function acceleratorSwitch(on: boolean): Promise<CommandResult<boolean>> {
  return invokeCommandResult("accelerator_switch", { on });
}

export async function acceleratorRemove(): Promise<CommandResult<boolean>> {
  return invokeCommandResult("accelerator_remove", {});
}

export async function extenderStatus(): Promise<CommandResult<AcceleratorStatus>> {
  if (!isTauriRuntime()) return { value: null, error: "The script extender is installed from the desktop app." };
  return invokeCommandResult("extender_status", {});
}

export async function extenderInstall(): Promise<CommandResult<string>> {
  return invokeCommandResult("extender_install", {});
}

export async function extenderRemove(): Promise<CommandResult<boolean>> {
  return invokeCommandResult("extender_remove", {});
}

export async function runMcpHealthCheck(projectRoot: string): Promise<WorkflowHealthResult | null> {
  return invokeCommand("run_mcp_health_check", { projectRoot });
}

export async function previewDescriptors(state: WizardState): Promise<GeneratedArtifactPreview[]> {
  return (await invokeCommand("preview_descriptors", { state: stateForCore(state) })) ?? [];
}

export async function previewDescriptorsResult(state: WizardState): Promise<CommandResult<GeneratedArtifactPreview[]>> {
  return invokeCommandResult("preview_descriptors", { state: stateForCore(state) });
}

export async function previewInstallationConflict(planId: string, path: string): Promise<ConflictPreview | null> {
  return invokeCommand("preview_installation_conflict", { planId, path });
}

export async function buildInstallationPlan(state: WizardState): Promise<InstallationPlan | null> {
  return invokeCommand("build_installation_plan", { state: stateForCore(state) });
}

export async function buildInstallationPlanResult(state: WizardState): Promise<CommandResult<InstallationPlan>> {
  return invokeCommandResult("build_installation_plan", { state: stateForCore(state) });
}

function stateForCore(state: WizardState): WizardState {
  // Meshy input is a password draft. Keep the field for the typed command
  // shape, but never serialize its value across the renderer/core boundary.
  const { imageGenerationCredentialDrafts: _discardedDrafts, ...safeState } = state;
  const core: WizardState = { ...safeState, meshKeyDraft: "", imageGenerationCredentialDrafts: {} };
  // The core reads only attachment IDs, copy choices, and rendered copies; it
  // already holds the picked bytes. Keep previews and excerpts out of planning.
  if (state.contextImages) core.contextImages = state.contextImages.map((image) => ({ ...image, data_url: "" }));
  if (state.contextDocuments) core.contextDocuments = state.contextDocuments.map((document) => ({ ...document, excerpt: "" }));
  return core;
}

/** Tools the prepared plan's setup checks need. A failed lookup reports none;
 * the apply step checks again before any file changes. */
export async function checkInstallationRequirements(planId: string): Promise<SetupRequirement[]> {
  return (await invokeCommand("check_installation_requirements", { planId })) ?? [];
}

/** The programs a usual setup needs and this computer lacks, asked before any choice is made. */
export async function checkToolsBeforeStart(): Promise<SetupRequirement[]> {
  return (await invokeCommand("check_tools_before_start", {})) ?? [];
}

/** Install the programs the review listed as "installs". `onLine` gets what happens right now. Returns the problem, if any. */
export async function installMissingTools(planId: string, onLine: (line: string) => void): Promise<string | undefined> {
  const { listen } = await import("@tauri-apps/api/event");
  const stop = await listen<string>("setup-tools-progress", (event) => onLine(event.payload));
  try {
    return (await invokeCommandResult("install_missing_tools", { planId })).error;
  } finally {
    stop();
  }
}

export async function approveInstallation(planId: string): Promise<boolean> {
  return (await invokeCommandResult("approve_installation", { planId })).error === undefined;
}

export async function resolveInstallationConflict(planId: string, path: string, choice: string): Promise<InstallationPlan | null> {
  return invokeCommand("resolve_installation_conflict", { planId, path, choice });
}

export async function buildMaintenancePlan(mode: "update" | "repair" | "reinstall" | "remove", projectRoot: string, codexAnalysis?: CodexAnalysisRecord, addOptionalComponents: string[] = [], portraitPipeline?: WizardState["portraitPipeline"], primaryCodingEnvironment?: CodingEnvironmentId, additionalCodingEnvironments?: CodingEnvironmentId[], analysisConfirmationValues?: CodexAnalysisConfirmationValues, imageGeneration?: ImageGenerationSelection, liveTesting?: LiveTestingSelection, updateSource?: UpdateSourceSelection, meshMotionLibrary?: boolean, tripoRoute?: TripoRoute, reportToolFaults?: boolean): Promise<InstallationPlan | null> {
  const args: TauriCommandMap["build_maintenance_plan"]["args"] = { mode, projectRoot, analysisOverride: codexAnalysis ?? null, addOptionalComponents };
  if (portraitPipeline) args.portraitPipeline = portraitPipeline;
  if (imageGeneration) args.imageGeneration = imageGeneration;
  if (liveTesting) args.liveTesting = liveTesting;
  if (updateSource) args.updateSource = updateSource;
  if (meshMotionLibrary !== undefined) args.meshMotionLibrary = meshMotionLibrary;
  if (tripoRoute) args.tripoRoute = tripoRoute;
  if (reportToolFaults !== undefined) args.reportToolFaults = reportToolFaults;
  if (primaryCodingEnvironment) args.primaryCodingEnvironment = primaryCodingEnvironment;
  if (analysisConfirmationValues) args.analysisConfirmationValues = analysisConfirmationValues;
  // An empty array is meaningful: it explicitly deselects every additional
  // environment. Preserve the distinction between omitted (legacy caller)
  // and [] (current UI choice).
  if (additionalCodingEnvironments !== undefined) args.additionalCodingEnvironments = additionalCodingEnvironments;
  return invokeCommand("build_maintenance_plan", args);
}

export async function buildMaintenancePlanResult(...parameters: Parameters<typeof buildMaintenancePlan>): Promise<CommandResult<InstallationPlan>> {
  const [mode, projectRoot, codexAnalysis, addOptionalComponents = [], portraitPipeline, primaryCodingEnvironment, additionalCodingEnvironments, analysisConfirmationValues, imageGeneration, liveTesting, updateSource, meshMotionLibrary, tripoRoute, reportToolFaults] = parameters;
  const args: TauriCommandMap["build_maintenance_plan"]["args"] = { mode, projectRoot, analysisOverride: codexAnalysis ?? null, addOptionalComponents };
  if (portraitPipeline) args.portraitPipeline = portraitPipeline;
  if (imageGeneration) args.imageGeneration = imageGeneration;
  if (liveTesting) args.liveTesting = liveTesting;
  if (updateSource) args.updateSource = updateSource;
  if (meshMotionLibrary !== undefined) args.meshMotionLibrary = meshMotionLibrary;
  if (tripoRoute) args.tripoRoute = tripoRoute;
  if (reportToolFaults !== undefined) args.reportToolFaults = reportToolFaults;
  if (primaryCodingEnvironment) args.primaryCodingEnvironment = primaryCodingEnvironment;
  if (analysisConfirmationValues) args.analysisConfirmationValues = analysisConfirmationValues;
  if (additionalCodingEnvironments !== undefined) args.additionalCodingEnvironments = additionalCodingEnvironments;
  return invokeCommandResult("build_maintenance_plan", args);
}

export async function rollbackInstallation(projectRoot: string, transactionId: string): Promise<TransactionJournal | null> {
  return invokeCommand("rollback_installation", { projectRoot, transactionId });
}

export async function rollbackInstallationResult(projectRoot: string, transactionId: string): Promise<CommandResult<TransactionJournal>> {
  return invokeCommandResult("rollback_installation", { projectRoot, transactionId });
}

export async function readTransactionJournal(projectRoot: string, transactionId: string): Promise<TransactionJournal | null> {
  return invokeCommand("read_transaction_journal", { projectRoot, transactionId });
}

/** Newest first, interrupted ones included. */
export async function knownProjects(): Promise<CommandResult<KnownProject[]>> {
  return invokeCommandResult("known_projects", {});
}

/** The mod's thumbnail as a data URL, or null. */
export async function knownProjectCover(projectRoot: string): Promise<string | null> {
  return invokeCommand("known_project_cover", { projectRoot });
}

/** Call when a mod is opened, managed or its install finishes. */
export async function rememberProjectUse(projectRoot: string): Promise<void> {
  await invokeCommand("remember_project_use", { projectRoot });
}

/** Removes the mod from Home's list only, never a file. */
export async function forgetProject(projectRoot: string): Promise<CommandResult<void>> {
  return invokeCommandResult("forget_project", { projectRoot });
}

/** The tools Home names whose version the setup package does not state. */
export async function homeToolVersions(): Promise<{ name: string; version: string; line?: string }[]> {
  return (await invokeCommand("home_tool_versions", {})) ?? [];
}

export async function findInterruptedTransaction(projectRoot: string): Promise<TransactionJournal | null> {
  return invokeCommand("find_interrupted_transaction", { projectRoot });
}

export async function resumeInstallation(projectRoot: string, transactionId: string): Promise<TransactionJournal | null> {
  return invokeCommand("resume_installation", { projectRoot, transactionId });
}

export async function discardInstallationStaging(projectRoot: string, transactionId: string): Promise<TransactionJournal | null> {
  return invokeCommand("discard_installation_staging", { projectRoot, transactionId });
}

export async function applyInstallation(planId: string, projectRoot: string): Promise<TransactionJournal | null> {
  return invokeCommand("apply_installation", { planId, projectRoot });
}

export async function applyInstallationResult(planId: string, projectRoot: string): Promise<CommandResult<TransactionJournal>> {
  return invokeCommandResult("apply_installation", { planId, projectRoot });
}

/** Prepare the development tools the installed package ships (after an apply). */
export async function runAgentSetupResult(planId: string, projectRoot: string): Promise<CommandResult<AgentSetupResult>> {
  return invokeCommandResult("run_agent_setup", { planId, projectRoot });
}

export async function openInCodex(projectRoot: string): Promise<OpenInCodexResult | null> {
  return invokeCommand("open_in_codex", { projectRoot });
}

export async function openInCodingEnvironment(projectRoot: string, environment: CodingEnvironmentId): Promise<AgentStartResult | null> {
  return invokeCommand("open_in_coding_environment", { projectRoot, environment });
}

/** Whether the agent runs commands without asking each time in this mod (the default). */
export async function commandPermissionsStatus(projectRoot: string): Promise<boolean | null> {
  return invokeCommand("command_permissions_status", { projectRoot });
}

export async function setCommandPermissions(projectRoot: string, enabled: boolean): Promise<boolean | null> {
  return invokeCommand("set_command_permissions", { projectRoot, enabled });
}

/** The agent features that are on in this mod, in plain words. */
export async function agentFeatures(projectRoot: string, environment: CodingEnvironmentId): Promise<string[] | null> {
  return invokeCommand("agent_features", { projectRoot, environment });
}

export async function prepareGitOnlineAction(args: TauriCommandMap["git_online_prepare"]["args"]): Promise<CommandResult<GitOnlinePlan>> {
  return invokeCommandResult("git_online_prepare", args);
}

export async function runGitOnlineAction(args: TauriCommandMap["git_online_action"]["args"]): Promise<CommandResult<GitOnlineResult>> {
  return invokeCommandResult("git_online_action", args);
}
