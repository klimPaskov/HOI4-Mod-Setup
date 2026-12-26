export type ScreenId =
  | "home"
  | "welcome"
  | "description"
  | "identity"
  | "scan"
  | "findings"
  | "environments"
  | "image-generation"
  | "live-testing"
  | "components"
  | "workflows"
  | "mesh"
  | "mcp"
  | "git"
  | "dry-run"
  | "install"
  | "ready"
  | "update"
  | "conflict"
  | "recovery";

export type PhaseId = "project" | "review" | "components" | "integrations" | "git" | "install" | "ready";

export type SourceMode = "latest" | "pinned_commit" | "pinned_release";

export type AiProviderId = "claude_account" | "codex" | "gemini_account" | "grok_account" | "claude" | "gemini" | "grok" | "kimi" | "glm" | "deepseek" | "openrouter" | "free" | "local" | "custom";

/** Built-in environment ids; a source manifest may declare more. */
export type CodingEnvironmentId = "claude_code" | "codex" | "cursor" | "qoder" | "opencode" | (string & {});

/** Where a client registers MCP servers: a managed project file, the client's
 * own settings (a manual step), or nowhere. */
export type McpSupport = "project" | "manual" | "none";

export interface CodingEnvironmentDefinition {
  id: CodingEnvironmentId;
  display_name: string;
  description?: string | null;
  default_primary?: boolean;
  open_command?: string | null;
  mcp_support?: McpSupport | null;
  /** Reviewed client documentation for a manual setup step. */
  documentation_url?: string | null;
}

export interface UnavailableCodingEnvironment {
  id: string;
  display_name: string;
  reason: string;
}

export interface ImageBackendSetting {
  key: string;
  kind: "url" | "project_path" | string;
  required: boolean;
  default: string | null;
}

/** A backend hoi4-imagegen can generate with, as the setup package publishes it. */
export interface ImageBackend {
  id: string;
  display_name: string;
  default: boolean;
  /** False until the backend has been verified against the real service. */
  live_verified?: boolean;
  credential_field: string | null;
  /** Values the backend reads from .hoi4-imagegen/config.toml. */
  settings: ImageBackendSetting[];
  replaces_providers: string[];
}

/** How an older image provider maps onto a hoi4-imagegen backend. */
export interface ImageProviderReplacement {
  backend: string;
  credential_moves: Array<{ from_field: string; to_field: string }>;
}

export interface ImageGenerationProviderDefinition {
  id: string;
  display_name: string;
  description: string;
  availability: "supported" | "conditional" | "manual_only" | string;
  requirements: string[];
  good_for: string[];
  cost_summary: string;
  documentation_url?: string | null;
  models: string[];
  supported_coding_environments: CodingEnvironmentId[];
  /** Set on an older provider that a hoi4-imagegen backend now covers. */
  replaced_by?: ImageProviderReplacement;
  route: {
    kind: "stdio_adapter" | "local_package" | "release_binary" | "remote_http" | "native" | "manual" | string;
    auth_method: string;
    server_id?: string | null;
    url?: string | null;
    component_id?: string | null;
    runtime_entry?: string | null;
    api_protocol?: string | null;
    api_base_url?: string | null;
    default_model?: string | null;
    supported_models?: string[];
    tool_names?: Record<string, string>;
    tool_arguments?: Record<string, string | null>;
    credential_fields?: Array<{ id: string; display_name: string; environment_name: string }>;
    /** On the hoi4-imagegen row: the backends it offers, the default first. */
    backends?: ImageBackend[];
    requires_primary_coding_environment?: CodingEnvironmentId | null;
  };
  capabilities: {
    reference_images?: { supported: boolean; max_count?: number | null; notes?: string };
    image_edits?: boolean;
    background_removal?: boolean;
    transparent_background?: { native?: boolean; notes?: string };
    size_limits?: { accepts_dimensions?: boolean; maximum_width_px?: number | null; maximum_height_px?: number | null; maximum_pixels?: number | null; notes?: string };
    one_image_per_call?: boolean;
    alpha_verification?: string;
    fallback_if_no_alpha?: string;
    fallback_if_no_edits?: string;
  };
}

export interface ImageGenerationCatalog {
  default_provider: string;
  providers: ImageGenerationProviderDefinition[];
}

export interface ImageGenerationSelection {
  primary_provider: string;
  additional_providers: string[];
  route_settings: Record<string, Record<string, string>>;
  credential_references: Record<string, string>;
  installed_package_tree_sha256?: string | null;
  installed_package_lock_sha256?: string | null;
  installed_release_version?: string | null;
  installed_release_tree_sha256?: string | null;
  /** Earlier hoi4-imagegen versions kept because they were in use; the next maintenance run removes them. */
  pending_removals?: PendingReleaseRemoval[];
}

export interface PendingReleaseRemoval {
  version: string;
  tree_sha256: string;
}

export interface CodingEnvironmentSelection {
  primary: CodingEnvironmentId;
  additional: CodingEnvironmentId[];
}

export type WorkflowState = "not_selected" | "selected_pending" | "ready" | "incomplete" | "planned_unavailable" | "unsupported_platform";

export type PortraitProviderId = "local" | "runpod" | "disabled";
export type PortraitProviderStatus = "not_selected" | "ready" | "needs_authorization" | "needs_subscription" | "needs_huggingface_access" | "needs_models" | "needs_workflow_install" | "needs_hardware" | "needs_runpod" | "unreachable" | "temporarily_unavailable";

export interface PortraitPipelineState {
  enabled: boolean;
  provider: PortraitProviderId;
  providerStatus: PortraitProviderStatus;
  workflowRepository: string;
  workflowBranch: string;
  workflowCommit: string;
  preferredWorkflow: "source" | "processing_only";
  localComfyuiRoot: string;
  localServerUrl: string;
  runpodUrl: string;
  runpodWorkspace: string;
  mcpRegistered: boolean;
  /** The retired Comfy Cloud route was dropped and the shared portrait files are kept until the user chooses. */
  portraitsKeptFromRetiredCloud?: boolean;
}

export type StatusTone = "pass" | "review" | "block" | "info" | "muted";

export interface AppUpdateStatus {
  currentVersion: string;
  availableVersion?: string | null;
  available: boolean;
}

export type ConflictChoice = "keep" | "replace" | "merge" | "rename" | "skip";

export interface UpdateSourceSelection {
  mode: SourceMode;
  selected_ref?: string;
}

export type RecoveryChoice = "resume" | "rollback" | "discard";
export type GitOnlineAction = "none" | "push_remote" | "create_public_github";

export interface GitOnlinePlan {
  plan_id: string;
  action: Exclude<GitOnlineAction, "none">;
  branch: string;
  remote_name: string;
  repository: string;
  head_sha: string;
  reviewed_at: string;
  expires_at: string;
  git_executable_sha256: string;
  remote_url?: string | null;
  gh_executable_sha256?: string | null;
}

export interface GitOnlineResult {
  action: Exclude<GitOnlineAction, "none">;
  branch: string;
  remote_name: string;
  repository: string;
  repository_url?: string | null;
  message: string;
}

export type InstallationAction = "create" | "replace" | "merge" | "rename" | "skip" | "delete_managed" | "generate" | "chmod" | "external";

export type InstallationLocalState = "absent" | "unmodified" | "modified" | "unknown";

export type InstallationRollbackAction = "remove_created" | "restore_backup" | "reverse_merge" | "none";

export interface ProjectIdentity {
  displayName: string;
  projectId: string;
  author: string;
  version: string;
  supportedGameVersion: string;
  projectRoot: string;
  defaultBranch: string;
  scriptPrefix?: string;
  primaryNamespace?: string;
  descriptorTags?: string[];
  launcherDescriptorPath?: string;
}

export type IdentityGeneratedField = "projectId" | "scriptPrefix" | "primaryNamespace" | "descriptorTags" | "folderProfile";

export interface CodexAccountStatus {
  available: boolean;
  authenticated: boolean;
  auth_mode: string;
  email?: string | null;
  plan_type?: string | null;
  usage_limited: boolean;
  app_server_version?: string | null;
  error?: string | null;
}

export interface AiProviderProfile {
  id: AiProviderId;
  display_name: string;
  protocol: string;
  requires_credential: boolean;
  optimization_profile: string;
  default_model?: string | null;
  default_reasoning_effort?: ReasoningEffort | null;
  default_endpoint?: string | null;
  account_url?: string | null;
}

export type ReasoningEffort = "low" | "medium" | "high" | "xhigh" | "max";

export interface AiModelOption {
  id: string;
  display_name: string;
  default_reasoning_effort: ReasoningEffort;
  supported_reasoning_efforts: ReasoningEffort[];
  is_default?: boolean;
  /** Whether it costs nothing, where the service says so. */
  free?: boolean;
  /** The free assistant's list: who runs it, what it is good at, and `ready`, `busy` or `used_up`. */
  host?: string;
  good_at?: string;
  state?: string;
}

export type AiModelCatalogStatus = "idle" | "loading" | "live" | "fallback-empty" | "fallback-error" | "live-missing";

export type SemanticProposalKey =
  | "display_name"
  | "project_id"
  | "script_prefix"
  | "primary_namespace"
  | "project_description"
  | "descriptor_tags"
  | "folder_profile"
  | "agents_profile"
  | "localisation_convention"
  | "documentation_convention";

export interface SemanticConventions {
  agents_profile: string;
  localisation_convention: string;
  documentation_convention: string;
}

export type ComponentRecommendationKind = "required" | "recommended" | "not_recommended";

export interface ComponentRecommendation {
  component_id: string;
  recommendation: ComponentRecommendationKind;
  reason: string;
}

export interface CodexAnalysisConfirmationValues {
  description: string;
  folderProfile: string[];
  identity: ProjectIdentity;
  conventions: SemanticConventions;
  componentRecommendations: ComponentRecommendation[];
}

export interface AiAccountStatus {
  available: boolean;
  authenticated: boolean;
  provider: AiProviderId;
  model: string;
  auth_mode: string;
  usage_limited: boolean;
  error?: string | null;
}

/** How far a Gemini or Grok sign-in attempt has come (`account_cli::LoginProgress`). */
export interface ProviderLoginProgress {
  phase: "starting" | "cli_started" | "link" | "browser_opened" | "signed_in" | "completed" | "failed";
  /** The provider's own sign-in page, read from the CLI's screen. */
  url?: string | null;
  /** The helper's last message: a failure, or why the browser did not open. */
  message?: string | null;
  /** Whether the helper reads the CLI's screen, so a link is expected. */
  capture: boolean;
  updated: number;
}

export interface CodexLoginStart {
    available: boolean;
    login_id?: string | null;
    auth_url?: string | null;
  verification_url?: string | null;
  user_code?: string | null;
  device_code: boolean;
  error?: string | null;
}

export interface CodexProposal {
  key: string;
  value: unknown;
  confidence: number;
  reason: string;
  evidence_refs: string[];
}

export interface CodexAnalysis {
  schema_version: string;
  analysis_id: string;
  mode: "new_project_identity" | "existing_project_semantics";
  input_sha256: string;
  project_summary: string;
  proposals: CodexProposal[];
  component_recommendations: ComponentRecommendation[];
  warnings: string[];
}

export interface CodexAnalysisRecord {
  engine: string;
  auth_mode: string;
  provider?: AiProviderId | string | null;
  model?: string | null;
  reasoning_effort?: ReasoningEffort | null;
  optimization_profile?: string | null;
  analysis_id: string;
  schema_version: string;
  input_sha256: string;
  output_sha256: string;
  confirmed_fields: string[];
  confirmed_at: string;
  account_identity_persisted?: boolean;
  analysis_purpose?: "existing_project_import" | "maintenance_reanalysis";
  evidence_sha256?: string;
  source_revision?: string;
  source_manifest_sha256?: string;
}

export interface CodexAnalysisRequest {
  mode: "new_project_identity" | "existing_project_semantics";
  brief: string;
  evidence: Array<{ reference: string; path: string; excerpt: string; excerpt_sha256: string; confidence?: number | null }>;
  constraints: unknown;
  analysis_purpose?: "existing_project_import" | "maintenance_reanalysis";
  project_root?: string;
  scan_id?: string;
}

export interface CodexAnalysisResult {
  analysis: CodexAnalysis;
  record: CodexAnalysisRecord;
  /** The model that really answered, when the service chose it itself. */
  answered_by?: string;
}

export interface AiAnalysisRequest extends CodexAnalysisRequest {
  provider: AiProviderId;
  model: string;
  reasoning_effort: ReasoningEffort;
  endpoint: string;
}

export interface ScanFinding {
  id: string;
  category?: string;
  label: string;
  value: string;
  /** Readable summary of the scanned value for the review list. */
  displayValue?: string;
  /** Immutable value returned by the completed core scan; edits stay review-only. */
  evidenceExcerpt?: string;
  confidence: number;
  status: "accepted" | "needs_review" | "edited" | "rejected" | "blocking";
  evidence: string;
  evidencePath?: string;
  origin?: "deterministic" | "provider_suggested" | "user_confirmed";
  recommendation?: string;
  blocking?: boolean;
  proposedAction?: string;
  decisionState?: "pending" | "accepted" | "edited" | "rejected";
}

export interface ScanProgress {
  stage: string;
  currentPath: string;
  filesScanned: number;
  directoriesScanned: number;
  bytesRead: number;
  profileStats?: ProjectProfileStats;
}

export interface ProjectProfileStats {
  files_indexed: number;
  directories_indexed: number;
  samples_read: number;
  bytes_read: number;
  excluded_entries: number;
  coverage: string;
}

export interface ScanSnapshot {
  findings: ScanFinding[];
  scanId: string;
  projectRoot: string;
  completedAt?: string | null;
  partial: boolean;
  cancelled: boolean;
  limitsHit: string[];
  filesScanned: number;
  directoriesScanned: number;
  bytesRead: number;
  profileStats?: ProjectProfileStats;
}

export interface ComponentRow {
  id: string;
  title: string;
  detail: string;
  coding_environment?: CodingEnvironmentId | null;
  size: string;
  selected: boolean;
  required?: boolean;
  platform?: "all" | "windows" | "macos" | "linux";
  state?: "supported" | "unsupported_platform" | "blocked";
}

export interface ReadinessReport {
  openInCodex: boolean;
  coreReady: boolean;
  blockingCheckIds: string[];
  checks: Array<{ id: string; label: string; status: string; blocking: boolean; message: string }>;
  codex?: { authenticated_during_setup: boolean; analysis_status: string; confirmed_field_count: number };
}

export interface OpenInCodexResult {
  opened: boolean;
  message: string;
}

/** What the one-click agent start reports. A problem names what is wrong and a fix the screen offers. */
export interface AgentStartResult extends OpenInCodexResult {
  problem?: "not_found" | "not_verified" | "no_terminal" | "not_signed_in" | "misconfigured" | "needs_update";
  fix?: "install" | "sign_in" | "repair" | "manual";
  install_url?: string;
  /** The command to type by hand when the fix is "manual". */
  command?: string;
  /** The mod folder to run it in when the fix is "manual". */
  folder?: string;
}

/** How the agent reaches Tripo: its MCP server (default) or the website. */
export type TripoRoute = "mcp" | "website";

export interface TripoMcpClientCheck {
  clientId: string;
  state: "connected" | "needs_authentication" | "pending_approval" | "failed" | "listed" | "not_found" | "unavailable" | "manual" | string;
  detail: string;
}

export interface TripoMcpCheck {
  reachability: { reachable: boolean; detail: string };
  clients: TripoMcpClientCheck[];
}

export interface WorkflowHealthResult {
  status: "ready" | "incomplete" | string;
  exit_code?: number | null;
  timed_out: boolean;
  stdout: string;
  stderr: string;
}

export interface LocalPortraitDiscovery {
  status: PortraitProviderStatus | string;
  configuredRoot?: string | null;
  detectedRoot?: string | null;
  serverUrl: string;
  serverStatus: string;
  hardwareStatus: string;
  gpuName?: string | null;
  vramGb?: number | null;
  workflowStatus: string;
  modelStatus: string;
  huggingfaceAccessHint: boolean;
  message: string;
  canonicalRepository: string;
  canonicalCommit: string;
  installCommand: string;
}

export interface LocalPortraitInstallResult {
  status: string;
  installed: string[];
  skipped: string[];
  conflicts: string[];
  message: string;
  canonicalCommit: string;
}

export interface GeneratedArtifactPreview {
  component_id: string;
  destination: string;
  content: string;
  expected_sha256: string;
  external?: boolean;
  bytes?: number[];
}

export interface ConflictPreview {
  path: string;
  kind: string;
  base?: string | null;
  local?: string | null;
  incoming?: string | null;
  base_sha256?: string | null;
  local_sha256?: string | null;
  incoming_sha256?: string | null;
  truncated: boolean;
  redacted: boolean;
}

export interface ManifestComponentPreview {
  id: string;
  display_name: string;
  description?: string | null;
  coding_environment?: CodingEnvironmentId | null;
  category: string;
  optional: boolean;
  platforms: string[];
  source: { kind: string; path: string };
  destination: { path: string; ownership: string; outside_project?: boolean };
  dependencies: string[];
  required_tools: Array<{ id: string; required: boolean; version_policy?: string | null; version?: string | null; commands: string[]; health_checks: string[] }>;
  environment: Array<{ name: string; secret: boolean; required: boolean; storage?: string | null; non_empty: boolean }>;
  expected_files: Array<{ path: string; sha256?: string | null; size?: number | null }>;
  capabilities: string[];
  validation: Array<{ id: string; severity: string; kind: string; target?: string | null }>;
  update: { strategy: string; remove_obsolete: boolean; preserve_local_additions: boolean };
}

export interface LiveTestingSelection {
  provider: string;
}

export interface LiveTestingProviderDefinition {
  id: string;
  display_name: string;
  description: string;
  requirements: string[];
  documentation_url?: string | null;
  supported_platforms: string[];
  supported_coding_environments: string[];
  experimental: boolean;
  route: { kind: string; server_id?: string | null; component_id?: string | null; source_repository?: string | null; source_revision?: string | null };
  guidance: string[];
  supported_game_version?: string | null;
  attribution?: { author: string; url: string; license: string; license_url: string } | null;
}

export interface LiveTestingCatalog {
  default_provider: string;
  providers: LiveTestingProviderDefinition[];
}

export interface SourceManifestPreview {
  schema_version: string;
  manifest_id: string;
  source: InstallationPlan["source"];
  repository: { provider: string; owner: string; name: string; default_branch: string; web_url?: string | null; license_evidence?: string | null };
  components: ManifestComponentPreview[];
  profiles: Array<{ id: string; display_name: string; components: string[]; default: boolean }>;
  coding_environments?: CodingEnvironmentDefinition[];
  /** Declared clients this app version or platform cannot install. */
  unavailable_coding_environments?: UnavailableCodingEnvironment[];
  image_generation?: ImageGenerationCatalog;
  live_testing?: LiveTestingCatalog;
  local_source?: string | null;
}

export interface FolderSelection {
  path?: string | null;
  launcher_descriptor_path?: string | null;
  error?: string | null;
  cancelled: boolean;
}

/** A text document the user added as setup context. The core keeps the bytes;
 * the interface only holds the bounded excerpt it may send for analysis. */
export interface ContextDocument {
  id: string;
  name: string;
  size: number;
  reference: string;
  evidence_path: string;
  excerpt: string;
  excerpt_sha256: string;
  truncated: boolean;
  redacted: boolean;
  copyable: boolean;
}

/** An image the user added for the thumbnail or visual direction. `data_url`
 * is for preview and rendering only. */
export interface ContextImage {
  id: string;
  name: string;
  size: number;
  media_type: string;
  data_url: string;
}

export interface ContextPick<T> {
  added: T[];
  refused: string[];
  cancelled: boolean;
}

export type ContextDocumentState = ContextDocument & { includeInAnalysis: boolean; keepCopy: boolean };
export type ContextImageState = ContextImage & { saveReference: boolean; referenceData?: string };

export interface SuggestedProjectPaths {
  mod_directory: string;
  project_root: string;
  launcher_descriptor_path: string;
  project_exists: boolean;
  launcher_descriptor_exists: boolean;
  /** The installed game's version for the descriptor, such as "1.20.*". */
  game_version?: string | null;
}

export interface ProjectLocationCheck {
  project_exists: boolean;
  launcher_descriptor_exists: boolean;
  parent_exists: boolean;
  parent: string;
}

export interface InstallationPlanOperation {
  id: string;
  component_id: string;
  action: InstallationAction;
  source_path?: string | null;
  destination: string;
  source_sha256?: string | null;
  source_size?: number | null;
  platform?: "windows" | "macos" | "linux" | "all" | null;
  result_sha256?: string | null;
  base_sha256?: string | null;
  local_sha256?: string | null;
  local_state: InstallationLocalState;
  resolution?: string | null;
  external?: boolean;
  rollback: InstallationRollbackAction;
  external_parent_identity?: string | null;
}

export interface InstallationPlanConflict {
  id: string;
  path: string;
  options: string[];
  selected?: string | null;
  apply_to_identical?: boolean;
}

export interface InstallationExternalAction {
  id: string;
  component_id: string;
  platform: "windows" | "macos" | "linux";
  command_source: string;
  executable?: string | null;
  arguments?: string[];
  working_directory?: string | null;
  environment_names?: string[];
  network_access?: string;
  expected_writes?: string[];
  privilege?: string;
  rollback_boundary?: string;
  display_command?: string | null;
  risk: string;
  requires_approval: boolean;
  contains_secret?: boolean;
  verified_executable_sha256?: string | null;
  verified_executable_size?: number | null;
  verified_package_name?: string | null;
  verified_package_version?: string | null;
  verified_package_integrity?: string | null;
  verified_package_tree_sha256?: string | null;
  verified_package_symlinks?: Record<string, string>;
  verified_package_file_count?: number | null;
  verified_runtime_entry?: string | null;
  required_tool_names?: string[];
}

/** A tool the reviewed plan needs on this computer, checked before any file changes. */
export interface AgentSetupResult {
  state: "ready" | "incomplete" | "not_needed";
  /** The tool's own words when it is not ready. */
  detail: string;
}

export interface SetupRequirement {
  id: string;
  label: string;
  /** "installs": not present, and setup installs it itself before anything else. */
  status: "ready" | "installs" | "missing";
  /** What was found and, when missing, the safe next step. */
  detail: string;
  /** Linux: the exact terminal command that installs it. */
  command?: string | null;
}

export interface InstallationPlan {
  schema_version: string;
  plan_id: string;
  project_id: string;
  created_at?: string | null;
  maintenance_mode?: "update" | "repair" | "reinstall" | "remove" | null;
  source: {
    repository: string;
    mode: SourceMode;
    resolved_revision: string;
    requested_ref?: string | null;
    release?: string | null;
    manifest_sha256: string;
    manifest_origin?: "remote" | "bundled_revision_bootstrap" | string;
  };
  ai_provider?: AiProviderId | string;
  ai_model?: string;
  ai_reasoning_effort?: ReasoningEffort;
  ai_endpoint?: string | null;
  ai_optimization_profile?: string;
  primary_coding_environment?: CodingEnvironmentId;
  additional_coding_environments?: CodingEnvironmentId[];
  flatten_chat_sources?: boolean;
  codex_analysis?: CodexAnalysisRecord | null;
  selected_components: string[];
  wiki_required_pages: string[];
  wiki_metadata?: {
    snapshot_marker?: string | null;
    required_media_policy: "all_declared" | "referenced_only" | "none";
    source_status: string;
    license_status: string;
    notes?: string[];
  } | null;
  generated_artifacts?: Array<{ component_id: string; destination: string; content: string; expected_sha256: string; external?: boolean; bytes?: number[] }>;
  git_setup?: { mode: "initialize" | "preserve" | "skip"; branch: string; initial_commit: boolean; remote_name?: string | null; remote_url?: string | null; push_approved: boolean } | null;
  credential_references?: CredentialReference[];
  optional_workflows?: Record<string, string>;
  portrait_pipeline?: {
    enabled: boolean;
    provider: PortraitProviderId;
    provider_status: PortraitProviderStatus | string;
    workflow_repository: string;
    workflow_branch: string;
    workflow_commit: string;
    preferred_workflow: string;
    local_comfyui_root?: string;
    local_server_url?: string;
    runpod_url?: string;
    runpod_workspace?: string;
    mcp_registered: boolean;
  } | null;
  image_generation?: ImageGenerationSelection | null;
  live_testing?: LiveTestingSelection | null;
  operations: InstallationPlanOperation[];
  conflicts: InstallationPlanConflict[];
  external_actions?: InstallationExternalAction[];
  transaction: {
    stages: string[];
    backup_root: string;
    staging_root: string;
    directories?: string[];
    atomic_apply_expected?: boolean;
    project_root_mode: "existing" | "create_leaf";
    project_root_parent?: string | null;
    project_root_leaf?: string | null;
    project_root_identity: string;
  };
  approvals: {
    dry_run_reviewed: boolean;
    external_actions_reviewed: boolean;
    git_remote_approved: boolean;
    push_approved: boolean;
  };
}

export interface CredentialReference {
  name: string;
  provider: "windows_credential_manager" | "macos_keychain" | "linux_secret_service";
  reference: string;
  provider_id?: AiProviderId | string;
}

export interface TransactionJournal {
  schema_version: string;
  transaction_id: string;
  transaction_kind?: "installation" | "rollback";
  parent_transaction_id?: string | null;
  rollback_transaction_id?: string | null;
  result_lock_sha256?: string | null;
  result_lock_exists?: boolean | null;
  project_id: string;
  project_root?: string;
  project_root_lifecycle?: {
    mode: "existing" | "create_leaf";
    canonical_parent?: string | null;
    leaf?: string | null;
    checkpoint: string;
    created_by_transaction: boolean;
    observed_exists: boolean;
    cleanup_result?: string | null;
  };
  primary_coding_environment?: CodingEnvironmentId;
  additional_coding_environments?: CodingEnvironmentId[];
  state: string;
  created_at: string;
  updated_at: string;
  last_checkpoint: string;
  plan_sha256?: string | null;
  stages: Array<{ id: string; status: string; started_at?: string | null; completed_at?: string | null; evidence?: string[] }>;
  operations: Array<{ id: string; status: string; destination: string; action?: InstallationAction; external?: boolean; backup_path?: string | null; rollback_source_path?: string | null; before_sha256?: string | null; expected_sha256?: string | null; after_sha256?: string | null; after_exists?: boolean | null; resolution?: string | null }>;
  recovery: { resume_allowed: boolean; rollback_allowed: boolean; discard_staging_allowed: boolean; project_apply_started: boolean; recommended_action: string };
  error?: { code: string; message: string; stage: string } | null;
}

export interface WizardState {
  screen: ScreenId;
  finished?: boolean;
  mode: "new" | "existing";
  recoveryEntry?: boolean;
  /** True when Recovery was opened from the Manage overview, so the rail shows Overview as a step already passed. */
  recoveryFromOverview?: boolean;
  identity: ProjectIdentity;
  /** Fields the user explicitly changed; generated conventions stay live elsewhere. */
  identityOverrides?: (IdentityGeneratedField | "supportedGameVersion")[];
  projectPathsOverridden?: boolean;
  projectPathStatus?: "resolving" | "ready" | "collision" | "unavailable" | "manual";
  projectPathMessage?: string;
  description: string;
  folderProfile?: string[];
  sourceMode: SourceMode;
  pinnedRef: string;
  aiProvider: AiProviderId;
  aiModel: string;
  aiReasoningEffort: ReasoningEffort;
  aiModelCatalogStatus?: AiModelCatalogStatus;
  aiModelChoiceExplicit?: boolean;
  /** The model that gave the present analysis, when the service chose it itself. */
  aiAnsweredBy?: string;
  aiEndpoint: string;
  aiAccount: AiAccountStatus | null;
  aiProfiles?: AiProviderProfile[];
  primaryCodingEnvironment: CodingEnvironmentId;
  additionalCodingEnvironments: CodingEnvironmentId[];
  imageGeneration: ImageGenerationSelection;
  liveTesting: LiveTestingSelection;
  liveTestingVisited?: boolean;
  /** The experimental HOI4 Engine Accelerator is chosen. Off by default. */
  acceleratorSelected?: boolean;
  /** What happened when the accelerator was installed or removed. */
  acceleratorMessage?: string;
  /** The experimental HOI4 Script Extender is chosen. Off by default. */
  extenderSelected?: boolean;
  /** What happened when the extender was installed, repaired or removed. */
  extenderMessage?: string;
  imageGenerationCredentialDrafts: Record<string, string>;
  installedCodingEnvironments?: CodingEnvironmentId[];
  /** Coding clients found on this computer's PATH, once checked. */
  clientsOnComputer?: CodingEnvironmentId[];
  /** True once the user picks clients, so detection never overrides a choice. */
  codingEnvironmentsChosen?: boolean;
  /** Clients the user confirmed to use although they were not found, so the question is not asked again. */
  confirmedMissingClients?: CodingEnvironmentId[];
  selectedComponents: string[];
  components: ComponentRow[];
  meshSelected: boolean;
  /** The Tripo route under the 3D toggle. Unset means the MCP route, the default. */
  tripoRoute?: TripoRoute;
  /** Setup defaults that came from the signed-in account (see src/accounts/flowDefaults.ts), so their screens can say so and a revisit does not apply them again. */
  accountDefaultKeys?: string[];
  /** The project folder whose installed Tripo route was read, so a later read never overrides a choice. */
  tripoRouteReadFor?: string;
  /** The 3D workflow's humanoid motion library sub-step; unset means ticked. */
  meshMotionLibrary?: boolean;
  superEventsSelected: boolean;
  portraitPipeline: PortraitPipelineState;
  meshKeyDraft: string;
  meshKeyStatus: "missing" | "present" | "verified" | "unsupported";
  meshCredentialReference?: CredentialReference;
  gitMode: "initialize" | "preserve" | "skip";
  gitBranch: string;
  initialCommit: boolean;
  gitRemoteName: string;
  gitRemoteUrl: string;
  gitOnlineAction?: GitOnlineAction;
  gitHubRepository?: string;
  installProgress: number;
  installStage: string;
  transaction?: TransactionJournal;
  plan?: InstallationPlan;
  maintenanceMode?: "update" | "repair" | "reinstall" | "remove";
  /** Set after a managed removal commits, in place of a readiness report. */
  removalSummary?: { removed: number; changed: string[]; modFiles: string[] };
  /** Which Manage task the overview opened: the task list, Update, or the parts to add or remove. */
  maintenanceTask?: "pick" | "update" | "parts";
  /** The "Help improve these tools" box. Undefined until shown or answered, which the box shows ticked. Saved only when the user continues. */
  shareUsageData?: boolean;
  /** The "Report tool faults" box (D-395), written to the mod's .hoi4-agent/settings.json. A new setup treats undefined as ticked. In Manage, undefined leaves the file as it is. */
  reportToolFaults?: boolean;
  /** What a finished Manage run changed, so its result stays in the Manage flow. */
  maintenanceResult?: MaintenanceResult;
  maintenanceCodexAnalysisRecord?: CodexAnalysisRecord;
  maintenanceEvidenceReady?: boolean;
  existingInstallationDetected?: boolean;
  installedComponentIds?: string[];
  maintenanceOptionalSelections?: string[];
  installedWorkflow3dState?: WorkflowState;
  installedSuperEventsState?: WorkflowState;
  installedPortraitState?: WorkflowState;
  installedPortraitProvider?: PortraitProviderId;
  scanContext?: { scanId: string; projectRoot: string; completedAt?: string | null; partial?: boolean; limitsHit?: string[] };
  conflictChoice?: ConflictChoice;
  recoveryChoice: RecoveryChoice;
  transactionError?: string;
  /** Tools the prepared plan needs; cleared to check again. */
  setupRequirements?: { planId: string; items: SetupRequirement[] };
  /** The last try to install the missing programs failed or was refused. */
  programInstallFailed?: boolean;
  readiness: ReadinessReport | null;
  codexAccount: CodexAccountStatus | null;
  codexLogin?: CodexLoginStart;
  codexLoginPending?: boolean;
  codexAnalysis?: CodexAnalysis;
  codexAnalysisRecord?: CodexAnalysisRecord;
  conventions?: SemanticConventions;
  semanticProposalOverrides?: SemanticProposalKey[];
  semanticComponentRecommendations?: ComponentRecommendation[];
  manifestPreview?: SourceManifestPreview;
  /** Documents the user added as optional setup context. */
  contextDocuments?: ContextDocumentState[];
  /** Images the user added for the thumbnail or visual references. */
  contextImages?: ContextImageState[];
  /** A 600 by 600 PNG (base64) rendered from one of the context images. */
  contextThumbnail?: { attachmentId: string; png: string };
  /** Context document IDs sent with the current analysis. */
  contextAnalysisDocumentIds?: string[];
  /** What the account remembers of this project's runs (set up, updated, repaired), synced with its config. */
  accountHistory?: Array<{ event: "set_up" | "updated" | "repaired"; at: string; app_version: string }>;
  draftSaved: boolean;
  /**
   * Setup screens already reached, each with the inputs it was reached with
   * (forwardSignature in App.tsx). After Back, the step rail and Return to
   * reopen a later screen only while its recorded inputs still match.
   */
  visitedScreens?: Partial<Record<ScreenId, string>>;
}

export interface AcceleratorStatus {
  available: boolean;
  /** "Not available yet for Windows" when no verified release is pinned for this system. */
  reason: string;
  version: string | null;
  installed_version: string | null;
  /** Its files are in the game folder. */
  in_game: boolean;
  /** Switched on, but a file in the game folder is gone or changed. */
  needs_repair: boolean;
  /** The installed game against what this release is made for. In a game that does not fit the part stays off. */
  game: { fit: "fits" | "newer" | "older" | "other_build"; installed: string | null; made_for: string; open_beta: boolean } | null;
}

/** The outcome of an applied Update, Repair, Reinstall or Remove, shown in the Manage flow. */
export interface MaintenanceResult {
  mode: "update" | "repair" | "reinstall" | "remove";
  /** The release, tag or short commit the setup now matches, when known. */
  version?: string;
  /** The person chose this version, so it need not be the newest. */
  chosen?: boolean;
  added: number;
  updated: number;
  removed: number;
  kept: number;
}
