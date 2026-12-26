import { Fragment, useCallback, useEffect, useId, useRef, useState } from "react";
import type { Dispatch, KeyboardEvent as ReactKeyboardEvent, ReactNode, SetStateAction } from "react";
import { saveAccountExport, acceleratorInstall, acceleratorRemove, acceleratorStatus, acceleratorSwitch, extenderInstall, extenderRemove, extenderStatus, applyInstallationResult, approveInstallation, checkInstallationRequirements, checkToolsBeforeStart, installMissingTools, runAgentSetupResult, readDiagnostics, approveScanEvidence, buildInstallationPlan, buildInstallationPlanResult, buildMaintenancePlanResult, cancelClaudeLogin, cancelCodexLogin, cancelOpenRouterSignIn, cancelScan, checkForAppUpdate, confirmCodexAnalysis, discardInstallationStaging, draftModDescription, evaluateReadiness, findInterruptedTransaction, forgetContextAttachment, imagegenLoginRiskNote, imagegenAllowSetupKeychain, imagegenComfySetup, imagegenComfyStatus, imagegenComfyStop, imagegenComfyTest, imagegenComfyUse, imagegenEndFallback, imagegenSignIn, imagegenSignInStatus, imagegenStatus, installAppUpdate, moveImageGenerationCredential, installLocalPortraitWorkflows, inspectLocalPortraitProvider, isTauriRuntime, logoutClaudeResult, logoutCodexResult, openCodexLoginUrlResult, openExternalUrlResult, openInCodex, openPreviewGalleryResult, previewGalleryPageResult, openInCodingEnvironment, openRouterSignIn, pickContextDocuments, pickContextImages, pickLauncherFolder, pickProjectFolder, prepareGitOnlineAction, previewDescriptorsResult, previewInstallationConflict, previewSourceManifestResult, readAiAccount, readAiModels, readAiProviderProfiles, readCodexAccount, readImageGenerationCredential, readMeshyCredential, readTransactionJournal, removeAiProviderCredential, removeImageGenerationCredential, removeMeshyCredential, resolveInstallationConflict, resumeInstallation, rollbackInstallationResult, runAiAnalysisResult, runCodexAnalysisResult, runGitOnlineAction, runMcpHealthCheck, scanProject, startClaudeLogin, startCodexLogin, storeAiProviderCredential, storeImageGenerationCredential, storeMeshyCredential, suggestProjectPaths, detectCodingEnvironments, tripoMcpCheck, tripoMcpStatus, waitForClaudeLoginResult, waitForCodexLoginResult, checkProjectLocation, openThirdPartyLicensesResult, commandPermissionsStatus, setCommandPermissions, agentFeatures } from "./lib/tauri";
import type { ComfyStatus, ComfyStop, ComfyTest, ImagegenStatus } from "./lib/tauri";
import { deriveGeneratedIdentity, HOI4_DESCRIPTOR_TAGS, launcherRuleProblem } from "./identity";
import { base64ByteLength, base64DataUrl, renderCoverPng, renderReferenceJpeg } from "./lib/images";
import { backendSettingsProblem, imageSettingLabel, imageSettingProblem } from "./lib/imageSettings";
import type { AcceleratorStatus, AiModelCatalogStatus, AiModelOption, AiProviderId, AiProviderProfile, AppUpdateStatus, CodingEnvironmentId, CodingEnvironmentSelection, CodexAnalysisConfirmationValues, CodexAnalysisRequest, ComponentRecommendation, ComponentRow, ConflictChoice, ConflictPreview, ContextDocumentState, ContextImageState, FolderSelection, GeneratedArtifactPreview, GitOnlineAction, GitOnlinePlan, GitOnlineResult, ImageBackend, ImageGenerationProviderDefinition, ImageGenerationSelection, LiveTestingSelection, InstallationPlan, LocalPortraitDiscovery, ManifestComponentPreview, McpSupport, PhaseId, PortraitPipelineState, PortraitProviderId, PortraitProviderStatus, ProjectIdentity, MaintenanceResult, ReadinessReport, RecoveryChoice, ScanFinding, ScanProgress, ScreenId, SemanticConventions, SetupRequirement, SemanticProposalKey, SourceManifestPreview, StatusTone, TransactionJournal, TripoMcpCheck, WizardState, WorkflowHealthResult, WorkflowState, AgentStartResult } from "./types";
import appIcon from "../src-tauri/icons/icon.png";
import claudeModels from "./claude-models.json";
import freeAssistantConfig from "./free-assistant.json";
import { answeredByName, OPENROUTER_ANY_FREE } from "./freeModels";
import DescriptionWand from "./DescriptionWand";
import { RevealToggle } from "./ui/RevealToggle";
import { assistantMode } from "./providerMethods";
import { estimateSemanticPlanningProgress, PlanningProgressCard, Progress } from "./ui/progress";
import { AssistantCard } from "./ui/AssistantCard";
import { DISCORD, SCREEN_COPY, WELCOME_CHOICES } from "./ui/copy";
import { ChoiceIcon, Metric } from "./ui/shared";
import { Banner } from "./ui/Banner";
import type { BannerAction } from "./ui/Banner";
import { COMMUNITY_LINKS, CommunityIcon, CommunityRow, THIRD_PARTY_LICENSES_URL, tutorialVideoUrl } from "./ui/community";
import { ChaosXChatEmbed } from "./ui/chaosx/ChaosXChatEmbed";
import { HelpPage } from "./ui/HelpPage";
import { SettingsButton, SettingsScreen, type SettingsSectionId } from "./ui/settings/SettingsScreen";
import { AboutSettings, AccountSettings, AdvancedSettings, ClientsOnComputerGroup, DefaultsGroup, PrivacySettings, UpdateSettings } from "./ui/settings/sections";
import { CopyDiagnosticsButton } from "./ui/CopyDiagnostics";
import { describeStateMessage } from "./state-messages";
import { CODING_ENVIRONMENTS, DEFAULT_PRIMARY_CODING_ENVIRONMENT, OFFICIAL_INSTALL_PAGES, clientInstallPage, codingEnvironmentOptions, mcpSupportNote, type CodingEnvironmentOption } from "./ui/clients";
export { CODING_ENVIRONMENTS, DEFAULT_PRIMARY_CODING_ENVIRONMENT, OFFICIAL_INSTALL_PAGES, clientInstallPage, codingEnvironmentOptions, mcpSupportNote, type CodingEnvironmentOption } from "./ui/clients";
import { AccountEntry, GetHelp, LinkDiscordCard, useAccountSync, useSupportState } from "./ui/accounts";
import { accountConfig, appendHistory, chooseContinueFolder, continueProjectState, historyEventFor } from "./accounts/continueProject";
import { EARLY_SETUP_ID, earlySetupDraft, recordError } from "./accounts/supportState";
import type { SupportError } from "./accounts/supportState";
import { osFamily, stepFailed, supportStateFromWizard } from "./accounts/supportFromWizard";
import { assistantPreferences, assistantToApply } from "./accounts/preferences";
import { COMPONENT_CHOICES, CODING_CLIENT_CHOICES, IMAGEGEN_BACKEND_CHOICES, PERMISSION_CHOICES, PORTRAIT_CHOICES, WORKFLOW_CHOICES, accountListFor, flowDefaultsPatch, optionalComponentUniverse, portraitComponentIdsFor, tickedWithAccountList, workflowUniverse } from "./accounts/flowDefaults";
import { readChoice } from "./accounts/setupDefaults";
import { componentName } from "./accounts/componentNames";
import { sameContent } from "./accounts/sync";
import { AccountDefaultsProvider, FromAccount, useAccountDefaults } from "./ui/accounts/FromAccount";
import { UsageDataSettings as UsageDataSwitch } from "./ui/usage-data";
import type { ProjectDraft } from "./accounts/client";
import { AgentLaunch, COMMAND_PERMISSIONS_SENTENCE, PermissionNote } from "./ui/agent-launch";
import { ClientCheckboxCard, CompletionLayout, CopyCommandButton, CopyableCommand, CopyablePath, ExpandableList, FirstMessage, PathText, StepRail, displayPath, railPages, type RailItem, type RailPage } from "./ui/layout";
import { Confetti } from "./ui/Confetti";
import { HomeCard, TutorialCard } from "./ui/home";
import { HomePage } from "./ui/home/HomePage";
import { rememberProjectUse, type KnownProject } from "./lib/tauri";
import { UsageConsentBox, UsageDataSettings, confirmUsageConsent, recordSetupRun } from "./ui/usage-data";
import { showStepStart, useWizardKeys } from "./ui/wizard-keys";
import { useCloseGuard } from "./close-guard";
import { FaultReportsBox, FaultReportsSetting } from "./ui/fault-reports";
import { ShowMore } from "./ui/ShowMore";
export { ClientCheckboxCard, CopyablePath, FIRST_MESSAGE, FirstMessage, PathText, displayPath } from "./ui/layout";
export { TutorialCard } from "./ui/home";
export { COMMAND_PERMISSIONS_SENTENCE } from "./ui/agent-launch";
import { findingLabel } from "./findings";
import { getVersion } from "@tauri-apps/api/app";
import { getCurrentWindow } from "@tauri-apps/api/window";
import packageInfo from "../package.json";
import { LINUX_ONLY_DEFAULT_COMPONENT_IDS } from "./web/platform-defaults";
import tripoSignup from "./tripo-signup.json";
import { effectiveTripoRoute, installedTripoRoute, kitShipsTripoMcp, TRIPO_COST_NOTE, TRIPO_KIT_LACKS_MCP_NOTE, setTripoSignInConfirmed, TRIPO_ACCOUNT_NOTE, TRIPO_CHECK_NOTE, TRIPO_MCP_URL, TRIPO_ROUTE_OPTIONS, TRIPO_SIGN_IN, TRIPO_SIGN_IN_WHEN, TRIPO_REACHABLE_NOTE, TRIPO_WEBSITE_NOTE, tripoCheckLabel, tripoClients, tripoCheckTone, tripoSignInConfirmed, tripoSignInLine, tripoUnsupportedDetail, tripoUnsupportedReason, withoutTripoRoute } from "./tripo-route";
import type { TripoSignInWhen } from "./tripo-route";
import { Icon, type IconName } from "./ui/Icon";

const PHASES: Array<{ id: PhaseId; label: string }> = [
  { id: "project", label: "Project" },
  { id: "review", label: "Scan" },
  { id: "components", label: "Components" },
  { id: "integrations", label: "Workflows" },
  { id: "git", label: "Git" },
  { id: "install", label: "Install" },
  { id: "ready", label: "Ready" },
];

export function codingEnvironmentLabel(id: CodingEnvironmentId, manifest?: SourceManifestPreview | null): string {
  return codingEnvironmentOptions(manifest).find((environment) => environment.id === id)?.label
    ?? CODING_ENVIRONMENTS.find((environment) => environment.id === id)?.label
    ?? id;
}

export function normalizeCodingEnvironmentSelection(
  primary?: CodingEnvironmentId | string | null,
  additional?: Array<CodingEnvironmentId | string> | null,
  options: CodingEnvironmentOption[] = CODING_ENVIRONMENTS,
): CodingEnvironmentSelection {
  const supported = new Set<CodingEnvironmentId>(options.map((environment) => environment.id));
  const fallback = options.find((environment) => environment.defaultPrimary)?.id ?? options[0]?.id ?? DEFAULT_PRIMARY_CODING_ENVIRONMENT;
  const resolvedPrimary = primary && supported.has(primary as CodingEnvironmentId) ? primary as CodingEnvironmentId : fallback;
  const seen = new Set<CodingEnvironmentId>();
  const resolvedAdditional = (additional ?? []).filter((environment): environment is CodingEnvironmentId => {
    const id = environment as CodingEnvironmentId;
    if (!supported.has(id) || id === resolvedPrimary || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  return { primary: resolvedPrimary, additional: resolvedAdditional };
}

/** What a script prefix, a namespace or a project ID may contain. The setup record of a mod allows nothing else. */
function asIdentifier(value: string): string {
  return value.toLowerCase().replace(/[\s-]+/g, "_").replace(/[^a-z0-9_]/g, "").replace(/^[0-9]+/, "");
}

/** The names that follow from the mod's name. Without a name there are none yet, so nothing is made up. */
function generatedIdentityFor(name: string, description: string) {
  const generated = deriveGeneratedIdentity(name, description);
  return name.trim() ? generated : { ...generated, projectId: "", scriptPrefix: "", primaryNamespace: "" };
}

// A new mod starts empty. The screens show examples only as grey placeholder text.
const DEFAULT_GENERATED_IDENTITY = generatedIdentityFor("", "");

const DEFAULT_IDENTITY: ProjectIdentity = {
  displayName: "",
  projectId: DEFAULT_GENERATED_IDENTITY.projectId,
  author: "",
  version: "0.1.0",
  supportedGameVersion: "1.20.*",
  projectRoot: "",
  defaultBranch: "main",
  scriptPrefix: DEFAULT_GENERATED_IDENTITY.scriptPrefix,
  primaryNamespace: DEFAULT_GENERATED_IDENTITY.primaryNamespace,
  descriptorTags: DEFAULT_GENERATED_IDENTITY.descriptorTags,
  launcherDescriptorPath: "",
};

const INITIAL_SCAN_PROGRESS: ScanProgress = {
  stage: "discovering_files",
  currentPath: ".",
  filesScanned: 0,
  directoriesScanned: 0,
  bytesRead: 0,
};

const DEFAULT_COMPONENTS: ComponentRow[] = [
  { id: "core.claude.instructions", title: "Project instructions", detail: "Shared instructions adapted to your mod and selected clients", size: "—", selected: true, required: true },
  { id: "core.agents", title: "AGENTS.md", detail: "The same instructions for Codex and other clients", size: "—", selected: true, required: true },
  { id: "core.skills", title: "Skills", detail: "Current HOI4 workflow skills", size: "—", selected: true, required: true },
  { id: "core.subagents", title: "Subagents", detail: "Specialist agents with per-role model tiers", size: "—", selected: true, required: true },
  { id: "mcp.hoi4_agent_tools", title: "HOI4 Agent Tools MCP", detail: "Optional HOI4-aware coding tools", size: "—", selected: true, required: false, platform: "windows" },
  { id: "wiki.snapshot", title: "HOI4 wiki (kit)", detail: "Installed under hoi4_wiki/", size: "—", selected: true, required: true },
];

const PORTRAIT_REPOSITORY = "https://github.com/hoopsmc/comfyui-hoi4-portraits";
/** Live Tools' own install section, for the case that Setup could not install it. */
const LIVE_TOOLS_INSTALL_PAGE = "https://github.com/hoopsmc/HOI4-Live-Tools#from-the-command-line";
const LIVE_TOOLS_GUIDE = "https://github.com/hoopsmc/Agentic-HOI4-Modding/blob/main/.claude/skills/hoi4-live-playtest/references/setup.md";
const PORTRAIT_BRANCH = "codex/portrait-pipeline";
const PORTRAIT_COMMIT = "b47222a77f2f6454704530865aa1441fad48bdd3";
const PORTRAIT_RESOURCE_REQUIREMENT = "Minimum recommended to run this workflow: 16 GB VRAM and 25 GB storage.";

const DEFAULT_PORTRAIT_PIPELINE: PortraitPipelineState = {
  enabled: false,
  provider: "disabled",
  providerStatus: "not_selected",
  workflowRepository: PORTRAIT_REPOSITORY,
  workflowBranch: PORTRAIT_BRANCH,
  workflowCommit: PORTRAIT_COMMIT,
  preferredWorkflow: "source",
  localComfyuiRoot: "",
  localServerUrl: "http://127.0.0.1:8188",
  runpodUrl: "",
  runpodWorkspace: "/workspace/comfyui-hoi4-portraits",
  mcpRegistered: false,
};

const DEFAULT_SEMANTIC_CONVENTIONS: SemanticConventions = {
  agents_profile: "default",
  localisation_convention: "english",
  documentation_convention: "markdown",
};

export const REQUIRED_SEMANTIC_PROPOSAL_KEYS: SemanticProposalKey[] = [
  "display_name",
  "project_id",
  "script_prefix",
  "primary_namespace",
  "project_description",
  "descriptor_tags",
  "folder_profile",
  "agents_profile",
  "localisation_convention",
  "documentation_convention",
];

const CLAUDE_MODEL_OPTIONS: AiModelOption[] = claudeModels.map((model) => ({
  id: model.id,
  display_name: model.display_name,
  default_reasoning_effort: model.default_reasoning_effort as AiModelOption["default_reasoning_effort"],
  supported_reasoning_efforts: model.supported_reasoning_efforts as AiModelOption["supported_reasoning_efforts"],
}));
const CLAUDE_HAIKU_MODEL = CLAUDE_MODEL_OPTIONS[0]?.id ?? "claude-haiku-5-5";

const EXISTING_PROJECT_REVIEW_BRIEF = "Review this existing HOI4 mod using only the approved scan evidence. Keep detected facts unchanged, infer conventions only from that evidence, and do not invent the mod's theme or content.";

/** An imported project has no user-written brief; the Create screen's example
 * description must never be presented as the project's own. */
export function analysisBrief(mode: "new_project_identity" | "existing_project_semantics", description: string): string {
  return mode === "existing_project_semantics" ? EXISTING_PROJECT_REVIEW_BRIEF : description;
}

/** Analysis evidence for the context documents the user keeps as context.
 * The core binds these by its context store; they are never part of the scan
 * evidence approval. */
export function contextEvidence(state: Pick<WizardState, "contextDocuments">): CodexAnalysisRequest["evidence"] {
  return (state.contextDocuments ?? []).filter((document) => document.includeInAnalysis).map((document) => ({
    reference: document.reference,
    path: document.evidence_path,
    excerpt: document.excerpt,
    excerpt_sha256: document.excerpt_sha256,
    confidence: null,
  }));
}

function includedContextDocumentIds(state: Pick<WizardState, "contextDocuments">): string[] {
  return (state.contextDocuments ?? []).filter((document) => document.includeInAnalysis).map((document) => document.id);
}

function sameIdSet(left: string[], right: string[]): boolean {
  return [...left].sort().join("\n") === [...right].sort().join("\n");
}

function countLabel(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** Another mod starts: forget every attachment and what was ticked for the game folder. */
function clearedContext(state: WizardState): Partial<WizardState> {
  for (const attachment of [...(state.contextDocuments ?? []), ...(state.contextImages ?? [])]) void forgetContextAttachment(attachment.id);
  return { extenderSelected: undefined, extenderMessage: undefined, acceleratorSelected: undefined, acceleratorMessage: undefined, contextDocuments: [], contextImages: [], contextThumbnail: undefined, contextAnalysisDocumentIds: undefined };
}

// Scan findings that carry machine-local routes. They restore settings in the
// UI but never become setup-assistant input; the core rejects them as well.
const LOCAL_ONLY_FINDING_IDS = new Set(["installation.portrait_routes"]);

function modelVisibleFindings(findings: ScanFinding[]): ScanFinding[] {
  return findings.filter((finding) => finding.status !== "rejected" && !LOCAL_ONLY_FINDING_IDS.has(finding.id));
}

/** `auth_mode` of a key that is stored but that the service could not confirm (src-tauri/src/ai.rs). */
const UNCHECKED_AUTH_MODE = "api_key_unchecked";
/** What the connection check says after it asked the service (src-tauri/src/ai.rs). */
const SERVICE_ANSWER = /^(?:The key was not accepted|The service could not be reached|Nothing answers)/;

const FREE_ASSISTANT = freeAssistantConfig as { endpoint: string | null; model: string };
/** The free assistant runs through the maintainer's relay and needs no
 * account; it is offered, and is the default, once the relay is deployed. */
const FREE_PROFILE: AiProviderProfile | null = FREE_ASSISTANT.endpoint
  ? { id: "free", display_name: "Free model", protocol: "openai_compatible", requires_credential: false, optimization_profile: "Free setup analysis", default_model: FREE_ASSISTANT.model, default_reasoning_effort: "high", default_endpoint: FREE_ASSISTANT.endpoint }
  : null;

const FALLBACK_AI_PROFILES: AiProviderProfile[] = [
  ...(FREE_PROFILE ? [FREE_PROFILE] : []),
  { id: "claude_account", display_name: "Claude", protocol: "claude_code_cli", requires_credential: false, optimization_profile: "Claude account setup analysis", default_model: CLAUDE_HAIKU_MODEL, default_reasoning_effort: "medium", account_url: "https://code.claude.com/docs/en/setup" },
  { id: "codex", display_name: "Codex", protocol: "codex_app_server", requires_credential: false, optimization_profile: "Codex setup analysis", default_model: "gpt-5.6-luna", default_reasoning_effort: "xhigh" },
  { id: "gemini_account", display_name: "Gemini (account)", protocol: "provider_cli", requires_credential: false, optimization_profile: "Gemini account setup analysis", default_model: "gemini-3.8-flash", default_reasoning_effort: "high" },
  { id: "grok_account", display_name: "Grok (account)", protocol: "provider_cli", requires_credential: false, optimization_profile: "Grok account setup analysis", default_model: "grok-build", default_reasoning_effort: "high" },
  { id: "gemini", display_name: "Gemini API key", protocol: "openai_compatible", requires_credential: true, optimization_profile: "Gemini setup analysis", default_model: "gemini-3.8-flash", default_reasoning_effort: "high", default_endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", account_url: "https://aistudio.google.com/api-keys" },
  { id: "grok", display_name: "Grok API key", protocol: "openai_responses", requires_credential: true, optimization_profile: "Grok setup analysis", default_model: "grok-4.7", default_reasoning_effort: "high", default_endpoint: "https://api.x.ai/v1/responses", account_url: "https://console.x.ai" },
  { id: "claude", display_name: "Claude API key", protocol: "anthropic_messages", requires_credential: true, optimization_profile: "Claude setup analysis", default_model: CLAUDE_HAIKU_MODEL, default_reasoning_effort: "medium", default_endpoint: "https://api.anthropic.com/v1/messages", account_url: "https://platform.claude.com/settings/keys" },
  { id: "kimi", display_name: "Kimi", protocol: "openai_compatible", requires_credential: true, optimization_profile: "Kimi setup analysis", default_model: "kimi-k2.6", default_endpoint: "https://api.moonshot.ai/v1/chat/completions", account_url: "https://platform.kimi.ai/console/api-keys" },
  { id: "glm", display_name: "GLM", protocol: "openai_compatible", requires_credential: true, optimization_profile: "GLM setup analysis", default_model: "glm-5.2", default_endpoint: "https://open.bigmodel.cn/api/paas/v4/chat/completions", account_url: "https://bigmodel.cn/usercenter/proj-mgmt/apikeys" },
  { id: "deepseek", display_name: "DeepSeek", protocol: "openai_compatible", requires_credential: true, optimization_profile: "DeepSeek setup analysis", default_model: "deepseek-flash", default_reasoning_effort: "high", default_endpoint: "https://api.deepseek.com/chat/completions", account_url: "https://platform.deepseek.com/api_keys" },
  { id: "openrouter", display_name: "OpenRouter", protocol: "openai_compatible", requires_credential: true, optimization_profile: "OpenRouter setup analysis", default_model: OPENROUTER_ANY_FREE, default_reasoning_effort: "high", default_endpoint: "https://openrouter.ai/api/v1/chat/completions", account_url: "https://openrouter.ai/settings/keys" },
  { id: "local", display_name: "Local model", protocol: "openai_compatible", requires_credential: false, optimization_profile: "Local setup analysis" },
  { id: "custom", display_name: "Other provider", protocol: "openai_compatible", requires_credential: true, optimization_profile: "Custom setup analysis" },
];

function aiProviderLabel(provider: AiProviderId | undefined, profiles: AiProviderProfile[] = FALLBACK_AI_PROFILES): string {
  const selectedProvider = provider ?? "claude_account";
  return profiles.find((profile) => profile.id === selectedProvider)?.display_name ?? selectedProvider;
}

/**
 * The name of the chosen assistant in a sentence: the same name the provider
 * choice shows, so a person never sees two names for one choice. "Setup
 * assistant" stays the role (the home card's label), never a provider's name.
 */
export function assistantLabel(provider: AiProviderId | undefined, profiles: AiProviderProfile[] = FALLBACK_AI_PROFILES): string {
  const label = aiProviderLabel(provider, profiles);
  // The free relay has no profile in a build without its address; it keeps its provider-list name.
  return provider === "free" && label === "free" ? "Free model" : label;
}

function isAccountCli(provider: AiProviderId): boolean {
  return provider === "gemini_account" || provider === "grok_account";
}

function verifiedModelOptions(profile: AiProviderProfile | undefined): AiModelOption[] {
  if (profile?.id === "claude_account" || profile?.id === "claude") return CLAUDE_MODEL_OPTIONS;
  const model = profile?.default_model?.trim();
  if (!profile || !model) return [];
  const configuredEffort = profile.default_reasoning_effort ?? "high";
  return [{
    id: model,
    display_name: CLAUDE_MODEL_OPTIONS.find((candidate) => candidate.id === model)?.display_name ?? model,
    default_reasoning_effort: configuredEffort,
    supported_reasoning_efforts: [configuredEffort],
  }];
}

function mergeModelOptions(verified: AiModelOption[], live: AiModelOption[]): AiModelOption[] {
  const options = new Map<string, AiModelOption>();
  for (const model of [...verified, ...live]) options.set(model.id, model);
  return [...options.values()];
}

function proposalString(analysis: NonNullable<WizardState["codexAnalysis"]> | undefined, key: SemanticProposalKey, fallback: string): string {
  const value = analysis?.proposals.find((proposal) => proposal.key === key)?.value;
  return typeof value === "string" ? value : fallback;
}

function proposalStrings(analysis: NonNullable<WizardState["codexAnalysis"]> | undefined, key: SemanticProposalKey, fallback: string[]): string[] {
  const value = analysis?.proposals.find((proposal) => proposal.key === key)?.value;
  return Array.isArray(value) && value.every((item) => typeof item === "string") ? value as string[] : fallback;
}

function conventionsFromAnalysis(analysis: NonNullable<WizardState["codexAnalysis"]> | undefined, current?: SemanticConventions, preserveKeys?: Set<SemanticProposalKey>): SemanticConventions {
  return {
    agents_profile: (!preserveKeys || preserveKeys.has("agents_profile")) ? current?.agents_profile ?? proposalString(analysis, "agents_profile", DEFAULT_SEMANTIC_CONVENTIONS.agents_profile) : proposalString(analysis, "agents_profile", DEFAULT_SEMANTIC_CONVENTIONS.agents_profile),
    localisation_convention: (!preserveKeys || preserveKeys.has("localisation_convention")) ? current?.localisation_convention ?? proposalString(analysis, "localisation_convention", DEFAULT_SEMANTIC_CONVENTIONS.localisation_convention) : proposalString(analysis, "localisation_convention", DEFAULT_SEMANTIC_CONVENTIONS.localisation_convention),
    documentation_convention: (!preserveKeys || preserveKeys.has("documentation_convention")) ? current?.documentation_convention ?? proposalString(analysis, "documentation_convention", DEFAULT_SEMANTIC_CONVENTIONS.documentation_convention) : proposalString(analysis, "documentation_convention", DEFAULT_SEMANTIC_CONVENTIONS.documentation_convention),
  };
}

function componentRecommendationsFromAnalysis(analysis: NonNullable<WizardState["codexAnalysis"]> | undefined, current?: ComponentRecommendation[]): ComponentRecommendation[] {
  return analysis?.component_recommendations ?? current ?? [];
}

// Editing a suggestion after it was returned keeps the core-held analysis
// record (the core re-binds confirmation to the edited values) but clears
// any earlier confirmation so the user confirms the values actually used.
function unconfirmedRecord(record: WizardState["codexAnalysisRecord"]): WizardState["codexAnalysisRecord"] {
  return record ? { ...record, confirmed_fields: [], confirmed_at: "" } : record;
}

/** The core refuses a review without a confirmation. Without one it uses the record of the installed setup. */
function confirmedRecord(record: WizardState["maintenanceCodexAnalysisRecord"]): WizardState["maintenanceCodexAnalysisRecord"] {
  return record?.confirmed_fields.length ? record : undefined;
}

function semanticProposalIsOverridden(state: WizardState, key: SemanticProposalKey): boolean {
  return state.semanticProposalOverrides?.includes(key) === true;
}

function semanticProposalOverrideSet(state: WizardState, key: SemanticProposalKey): SemanticProposalKey[] {
  return Array.from(new Set([...(state.semanticProposalOverrides ?? []), key]));
}

/** An opened mod has no description and no derived names in the app yet. An update takes them from its analysis, because
 * the core confirms no empty value. Whatever is there already, read from the mod or typed by the user, stays. */
export function emptyFieldsFromAnalysis(state: Pick<WizardState, "identity" | "description" | "folderProfile">, analysis: NonNullable<WizardState["codexAnalysis"]>): Pick<WizardState, "identity" | "description" | "folderProfile"> {
  const text = (current: string | undefined, key: SemanticProposalKey) => current?.trim() ? current : proposalString(analysis, key, current ?? "");
  const list = (current: string[] | undefined, key: SemanticProposalKey) => current?.length ? current : proposalStrings(analysis, key, current ?? []);
  return {
    identity: {
      ...state.identity,
      displayName: text(state.identity.displayName, "display_name"),
      projectId: text(state.identity.projectId, "project_id"),
      scriptPrefix: text(state.identity.scriptPrefix, "script_prefix"),
      primaryNamespace: text(state.identity.primaryNamespace, "primary_namespace"),
      descriptorTags: list(state.identity.descriptorTags, "descriptor_tags"),
    },
    description: text(state.description, "project_description"),
    folderProfile: list(state.folderProfile, "folder_profile"),
  };
}

export function buildAnalysisConfirmationValues(state: WizardState): CodexAnalysisConfirmationValues {
  return {
    description: state.description,
    folderProfile: state.folderProfile ?? [],
    identity: state.identity,
    conventions: conventionsFromAnalysis(state.codexAnalysis, state.conventions),
    componentRecommendations: componentRecommendationsFromAnalysis(state.codexAnalysis, state.semanticComponentRecommendations),
  };
}

export const initialState: WizardState = {
  screen: "home",
  mode: "new",
  recoveryEntry: false,
  identity: DEFAULT_IDENTITY,
  identityOverrides: [],
  projectPathsOverridden: false,
  projectPathStatus: "resolving",
  description: "",
  sourceMode: "latest",
  pinnedRef: "",
  aiProvider: FREE_PROFILE ? "free" : "claude_account",
  aiModel: FREE_PROFILE?.default_model ?? CLAUDE_HAIKU_MODEL,
  aiReasoningEffort: FREE_PROFILE ? "high" : "medium",
  aiModelCatalogStatus: "idle",
  aiEndpoint: FREE_PROFILE?.default_endpoint ?? "",
  aiAccount: null,
  aiProfiles: undefined,
  primaryCodingEnvironment: DEFAULT_PRIMARY_CODING_ENVIRONMENT,
  additionalCodingEnvironments: [],
  imageGeneration: { primary_provider: "hoi4_imagegen", additional_providers: [], route_settings: {}, credential_references: {} },
  liveTesting: { provider: "none" },
  imageGenerationCredentialDrafts: {},
  installedCodingEnvironments: [],
  selectedComponents: DEFAULT_COMPONENTS.filter((component) => component.selected).map((component) => component.id),
  components: DEFAULT_COMPONENTS,
  folderProfile: DEFAULT_GENERATED_IDENTITY.folderProfile,
  meshSelected: false,
  meshMotionLibrary: true,
  superEventsSelected: false,
  portraitPipeline: DEFAULT_PORTRAIT_PIPELINE,
  meshKeyDraft: "",
  meshKeyStatus: "missing",
  meshCredentialReference: undefined,
  gitMode: "initialize",
  gitBranch: "main",
  initialCommit: true,
  gitRemoteName: "origin",
  gitRemoteUrl: "",
  gitOnlineAction: "none",
  gitHubRepository: DEFAULT_GENERATED_IDENTITY.projectId,
  existingInstallationDetected: false,
  installedComponentIds: [],
  maintenanceOptionalSelections: [],
  installedWorkflow3dState: "not_selected",
  installedSuperEventsState: "not_selected",
  installedPortraitState: "not_selected",
  installedPortraitProvider: undefined,
  installProgress: 0,
  installStage: "Preflight",
  conflictChoice: undefined,
  recoveryChoice: "resume",
  readiness: null,
  codexAccount: null,
  codexLoginPending: false,
  codexAnalysis: undefined,
  codexAnalysisRecord: undefined,
  conventions: DEFAULT_SEMANTIC_CONVENTIONS,
  semanticProposalOverrides: [],
  semanticComponentRecommendations: undefined,
  contextDocuments: [],
  contextImages: [],
  contextThumbnail: undefined,
  contextAnalysisDocumentIds: undefined,
  draftSaved: true,
};

const SCREEN_PHASE: Record<ScreenId, PhaseId> = {
  home: "project",
  welcome: "project",
  description: "project",
  identity: "project",
  scan: "review",
  findings: "review",
  environments: "components",
  "image-generation": "components",
  "live-testing": "integrations",
  components: "components",
  workflows: "integrations",
  mesh: "integrations",
  mcp: "integrations",
  git: "git",
  "dry-run": "install",
  install: "install",
  ready: "ready",
  update: "install",
  conflict: "install",
  recovery: "install",
};

export const screenCopy: Record<ScreenId, { title: string; supporting?: string; status?: { label: string; tone: StatusTone } }> = {
  home: { title: "Your mods" },
  welcome: SCREEN_COPY.welcome,
  description: SCREEN_COPY.description,
  identity: SCREEN_COPY.identity,
  scan: { title: "Scanning project", supporting: "Checking the mod's setup files.", status: { label: "Scanning", tone: "info" } },
  findings: { title: "Confirm scan findings", supporting: "Edit only the values that are wrong." },
  environments: { title: "Coding clients", supporting: "Tick the coding clients you use for this mod." },
  "live-testing": { title: "Live testing", supporting: "Choose how your coding clients can test the running game." },
  "image-generation": { title: "Image generation", supporting: "Let your coding client draw portraits, flags and other mod art." },
  components: { ...SCREEN_COPY.components },
  workflows: { title: "Optional workflows", supporting: "These choices never block the core setup." },
  mesh: { title: "3D models workflow", supporting: "A Meshy key is optional. Tripo models need none.", status: { label: "Key optional", tone: "info" } },
  mcp: { title: "MCP and credentials", supporting: "MCP servers are tools your coding client can call, such as HOI4 Agent Tools. Check the ones Setup registers." },
  git: { title: "Choose Git setup", supporting: "Keep your project local or connect it online." },
  "dry-run": { ...SCREEN_COPY.dryRun, supporting: "Review the files and folders to install." },
  install: { title: "Installing components", supporting: "Installing the reviewed changes." },
  ready: { title: "Setup complete", supporting: "Every required check passed." },
  update: { title: "Update and repair", supporting: "Manage the installed workflow." },
  conflict: { title: "Resolve file conflicts", supporting: "Choose the result for each changed file before continuing." },
  recovery: { title: "Manage this setup", supporting: "Choose an installed project to continue an interrupted setup or remove the files setup added." },
};

/** What the review and install screens call themselves when they run for Update and repair instead of a new setup. */
export const MAINTENANCE_REVIEW: Record<NonNullable<WizardState["maintenanceMode"]>, { title: string; supporting: string; action: string; working: string }> = {
  update: { title: "Review the update", supporting: "These files change to bring the setup up to date. Your own edits are kept or shown to you first.", action: "Apply update", working: "Updating your setup" },
  repair: { title: "Review the repair", supporting: "These files are restored or replaced. Your own edits are kept or shown to you first.", action: "Apply repair", working: "Repairing your setup" },
  reinstall: { title: "Review the reinstall", supporting: "These files are replaced with the selected source. Your own edits are kept or shown to you first.", action: "Reinstall", working: "Reinstalling your setup" },
  remove: { title: "Review the removal", supporting: "Only files this app installed and you have not changed are removed. Your own mod files are not touched.", action: "Remove components", working: "Removing components" },
};

/** The open Manage task. A project whose review already started opens on Update. */
export function maintenanceTaskOf(state: Pick<WizardState, "maintenanceTask" | "maintenanceEvidenceReady" | "maintenanceCodexAnalysisRecord">): "pick" | "update" | "parts" {
  if (state.maintenanceTask) return state.maintenanceTask;
  return state.maintenanceEvidenceReady || state.maintenanceCodexAnalysisRecord ? "update" : "pick";
}

/** A Manage review exists only for a plan a Manage task prepared, never for a setup plan left over. */
export function manageReviewReady(state: Pick<WizardState, "plan" | "maintenanceMode">): boolean {
  return Boolean(state.plan && state.maintenanceMode);
}

/** What the footer primary of an open Manage task starts: an update check, or a repair that applies the chosen parts. */
export function maintenanceTaskStart(state: Pick<WizardState, "maintenanceTask" | "maintenanceEvidenceReady" | "maintenanceCodexAnalysisRecord">): "update" | "repair" | undefined {
  const task = maintenanceTaskOf(state);
  if (task === "update") return "update";
  if (task === "parts") return state.maintenanceCodexAnalysisRecord?.confirmed_fields.length ? "update" : "repair";
  return undefined;
}

/** Removal keeps a file for one of two reasons: the person changed it, or it is part of the mod. */
export function removalKeepReason(operation: Pick<InstallationPlan["operations"][number], "action" | "local_state" | "local_sha256" | "resolution">): "changed" | "mod" | undefined {
  // A file that is already gone is not kept.
  if (operation.action !== "skip" || operation.local_sha256 === null) return undefined;
  // The descriptors, thumbnail and documents are released as the mod's own, edited or not.
  return operation.local_state === "modified" && operation.resolution !== "mcp_route_release" ? "changed" : "mod";
}

export function keptOnRemoval(operations: InstallationPlan["operations"]): { changed: string[]; modFiles: string[] } {
  const of = (reason: "changed" | "mod") => operations.filter((operation) => removalKeepReason(operation) === reason).map((operation) => operation.destination);
  return { changed: of("changed"), modFiles: of("mod") };
}

const keptChangedLine = (count: number) => `Kept ${count.toLocaleString("en-US")} ${count === 1 ? "file" : "files"} you changed`;
const keptModLine = (count: number) => `Kept ${count.toLocaleString("en-US")} ${count === 1 ? "file that belongs" : "files that belong"} to your mod`;

/** What an applied Manage plan changed, counted from its operations. */
export function maintenanceResultFor(mode: MaintenanceResult["mode"], plan: Pick<InstallationPlan, "operations" | "source">): MaintenanceResult {
  const count = (actions: string[]) => plan.operations.filter((operation) => !operation.external && actions.includes(operation.action)).length;
  const revision = plan.source?.resolved_revision;
  const version = plan.source?.release || plan.source?.requested_ref || (revision ? revision.slice(0, 7) : undefined);
  return {
    mode,
    version: version || undefined,
    ...(plan.source?.release || plan.source?.requested_ref ? { chosen: true } : {}),
    added: count(["create", "generate"]),
    updated: count(["replace", "merge", "rename"]),
    removed: count(["delete_managed"]),
    kept: count(["skip"]),
  };
}

/** One sentence that says what a Manage run changed. */
export function maintenanceChangeSentence(result: MaintenanceResult): string {
  const files = (count: number) => `${count.toLocaleString("en-US")} ${count === 1 ? "file" : "files"}`;
  const parts = [
    result.added ? `added ${files(result.added)}` : "",
    result.updated ? `updated ${files(result.updated)}` : "",
    result.removed ? `removed ${files(result.removed)}` : "",
  ].filter(Boolean);
  if (!parts.length) return "Nothing needed to change. Your setup already matched.";
  const sentence = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  return `Setup ${sentence}.${result.kept ? ` ${files(result.kept)} stayed as ${result.kept === 1 ? "it was" : "they were"}.` : ""}`;
}

/** What an undo left behind. It keeps files the mod already had and files that changed since, and names them. */
export function undoneSentence(journal: TransactionJournal): string {
  const kept = (journal.operations ?? []).filter((operation) => operation.resolution === "kept_by_undo").map((operation) => operation.destination);
  if (!kept.length) return "The partial setup was undone and your mod is as it was.";
  const named = kept.length <= 2 ? kept.join(" and ") : `${kept.slice(0, 2).join(", ")} and ${(kept.length - 2).toLocaleString("en-US")} more`;
  const earlier = (journal.operations ?? []).filter((operation) => operation.resolution === "kept_by_undo" && operation.before_sha256);
  const beside = earlier.length ? ` Your earlier version of ${earlier.length === 1 ? `${earlier[0].destination} is beside it, with the ending` : "a changed file is beside it, with the ending"} .before-setup.` : "";
  return `The partial setup was undone. ${named} stayed, because your mod already had ${kept.length === 1 ? "this file" : "these files"} or ${kept.length === 1 ? "it" : "they"} changed since.${beside}`;
}

/** The title of the Manage result screen. The change counts are said once, in the hero line under the title. */
export function maintenanceResultHeading(result: MaintenanceResult, projectName?: string): { title: string; supporting: string; status: { label: string; tone: StatusTone } } {
  const title = result.mode === "update"
    ? result.chosen ? "Update complete" : "Your mod is up to date"
    : result.mode === "repair" ? "Repair complete" : result.mode === "reinstall" ? "Reinstall complete" : "Components removed";
  const supporting = result.mode === "update"
    ? result.version ? `Version ${result.version} is installed.` : "The selected version is installed."
    : result.mode === "repair" ? "Missing setup files are restored." : result.mode === "reinstall" ? "The setup files are replaced with the selected source." : `${projectName || "Your mod"} no longer has the app-managed setup.`;
  return { title, supporting, status: { label: "Done", tone: "pass" } };
}

const GENERATED_IDENTITY_FIELDS =["projectId", "scriptPrefix", "primaryNamespace", "descriptorTags", "folderProfile"] as const;

function managedInstallationDetails(findings: ScanFinding[]): { present: boolean; valid: boolean; componentIds: string[]; workflow3d: WorkflowState; superEvents: WorkflowState; meshKeyConfigured: boolean; primaryCodingEnvironment: CodingEnvironmentId; additionalCodingEnvironments: CodingEnvironmentId[]; detectedCodingEnvironments: CodingEnvironmentId[]; imageGeneration?: ImageGenerationSelection; liveTesting?: LiveTestingSelection; portraitPipeline?: Partial<PortraitPipelineState> & { provider_status?: PortraitProviderStatus } } {
  const environmentFinding = findings.find((candidate) => candidate.id === "coding.environments");
  let detectedCodingEnvironments: CodingEnvironmentId[] = [];
  try {
    const value = environmentFinding ? JSON.parse(environmentFinding.value) as { detected?: string[] } : {};
    detectedCodingEnvironments = (value.detected ?? []).filter((id): id is CodingEnvironmentId => /^[a-z][a-z0-9_]{0,63}$/.test(id));
  } catch {
    detectedCodingEnvironments = [];
  }
  const finding = findings.find((candidate) => candidate.id === "installation.managed");
  let portraitRoutes: { local_root?: string; local_server_url?: string; runpod_url?: string; runpod_workspace?: string } = {};
  try {
    const routes = findings.find((candidate) => candidate.id === "installation.portrait_routes");
    portraitRoutes = routes ? JSON.parse(routes.value) as typeof portraitRoutes : {};
  } catch {
    portraitRoutes = {};
  }
  const detectedPrimary: CodingEnvironmentId = detectedCodingEnvironments.length === 0 || detectedCodingEnvironments.includes(DEFAULT_PRIMARY_CODING_ENVIRONMENT) ? DEFAULT_PRIMARY_CODING_ENVIRONMENT : detectedCodingEnvironments[0];
  if (!finding) return { present: false, valid: false, componentIds: [], workflow3d: "not_selected", superEvents: "not_selected", meshKeyConfigured: false, primaryCodingEnvironment: detectedPrimary, additionalCodingEnvironments: detectedCodingEnvironments.filter((id) => id !== detectedPrimary), detectedCodingEnvironments };
  try {
    const value = JSON.parse(finding.value) as { present?: boolean; valid?: boolean; component_ids?: string[]; workflow_3d_state?: WorkflowState; workflow_super_events_state?: WorkflowState; workflow_3d_key_configured?: boolean; primary_coding_environment?: string; additional_coding_environments?: string[]; image_generation?: ImageGenerationSelection; live_testing?: LiveTestingSelection; portrait_provider?: PortraitProviderId; portrait_provider_status?: PortraitProviderStatus; portrait_enabled?: boolean; portrait_workflow_commit?: string; portrait_preferred_workflow?: PortraitPipelineState["preferredWorkflow"]; portrait_mcp_registered?: boolean; portrait_kept_from_retired_cloud?: boolean };
    const installedComponents = new Set(value.component_ids ?? []);
    const recorded = [value.primary_coding_environment, ...(value.additional_coding_environments ?? [])].filter((id): id is string => typeof id === "string" && /^[a-z][a-z0-9_]{0,63}$/.test(id));
    const recordedOptions = Array.from(new Set([...CODING_ENVIRONMENTS.map((environment) => environment.id), ...recorded])).map((id) => CODING_ENVIRONMENTS.find((environment) => environment.id === id) ?? { id, label: id, detail: "" });
    // Only an installation lock records a primary client. A mod this app has
    // not set up yet gets the same default as a new mod, not the legacy one.
    const selection = value.present === true
      ? normalizeCodingEnvironmentSelection(value.primary_coding_environment ?? "codex", value.additional_coding_environments, recordedOptions)
      : { primary: detectedPrimary, additional: detectedCodingEnvironments.filter((id) => id !== detectedPrimary) };
    return {
      present: value.present === true,
      valid: value.valid === true,
      componentIds: Array.from(installedComponents),
      workflow3d: value.workflow_3d_state ?? "not_selected",
      superEvents: value.workflow_super_events_state ?? "not_selected",
      meshKeyConfigured: value.workflow_3d_key_configured === true,
      primaryCodingEnvironment: selection.primary,
      additionalCodingEnvironments: selection.additional,
      detectedCodingEnvironments,
      imageGeneration: value.image_generation,
      liveTesting: value.live_testing ? offeredLiveTesting(value.live_testing) : (installedComponents.has("workflow.live_tools") ? { provider: "hoi4_live_tools" } : undefined),
      // A project that recorded the retired Comfy Cloud provider reads as off.
      portraitPipeline: value.portrait_provider ? {
        enabled: value.portrait_enabled !== false && (value.portrait_provider as string) !== "cloud",
        provider: ((value.portrait_provider as string) === "cloud" ? "disabled" : value.portrait_provider) as PortraitProviderId,
        providerStatus: (value.portrait_provider as string) === "cloud" ? "not_selected" : value.portrait_provider_status ?? "not_selected",
        workflowCommit: value.portrait_workflow_commit ?? PORTRAIT_COMMIT,
        preferredWorkflow: value.portrait_preferred_workflow ?? "source",
        mcpRegistered: false,
        portraitsKeptFromRetiredCloud: value.portrait_kept_from_retired_cloud === true || (value.portrait_provider as string) === "cloud",
        localComfyuiRoot: portraitRoutes.local_root ?? "",
        localServerUrl: portraitRoutes.local_server_url ?? "http://127.0.0.1:8188",
        runpodUrl: portraitRoutes.runpod_url ?? "",
        runpodWorkspace: portraitRoutes.runpod_workspace ?? "/workspace/comfyui-hoi4-portraits",
      } : undefined,
    };
  } catch {
    return { present: false, valid: false, componentIds: [], workflow3d: "not_selected", superEvents: "not_selected", meshKeyConfigured: false, primaryCodingEnvironment: detectedPrimary, additionalCodingEnvironments: detectedCodingEnvironments.filter((id) => id !== detectedPrimary), detectedCodingEnvironments };
  }
}

export function dynamicMaintenanceOptionalComponentIds(state: WizardState): string[] {
  const components = state.manifestPreview?.components ?? [];
  const dependencyOnlyIds = new Set(components
    .filter((component) => component.optional)
    .flatMap((component) => component.dependencies));
  const installedIds = new Set(state.installedComponentIds ?? []);
  const requestedIds = new Set(state.maintenanceOptionalSelections ?? []);
  return components
    .filter((component) => component.optional)
    .filter((component) => !dependencyOnlyIds.has(component.id))
    .filter((component) => requestedIds.has(component.id))
    .filter((component) => !installedIds.has(component.id))
    .filter((component) => component.id !== "workflow.3d")
    .filter((component) => component.id !== "workflow.super_events")
    .filter((component) => !component.id.startsWith("workflow.portraits"))
    .filter((component) => providerSupportsComponent(component, components, state.aiProvider))
    .map((component) => component.id);
}

async function sha256Text(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function liveTestingSelected(state: WizardState): boolean {
  return state.selectedComponents.some((id) => id === "workflow.live_testing" || id === "workflow.live_tools");
}

function meshScreenShown(state: WizardState): boolean {
  return state.meshSelected && meshWorkflowAvailable(state);
}

/** The integrations review holds something to check only when a selected
 * workflow needs a credential (Meshy) or a per-user registration (Live Tools);
 * otherwise the wizard goes straight to Git. */
export function integrationReviewNeeded(state: WizardState): boolean {
  return meshScreenShown(state) || state.selectedComponents.includes("workflow.live_tools");
}

function afterOptionalWorkflows(state: WizardState): ScreenId {
  return integrationReviewNeeded(state) ? "mcp" : "git";
}

function beforeIntegrationReview(state: WizardState): ScreenId {
  return meshScreenShown(state) ? "mesh" : liveTestingSelected(state) || state.liveTestingVisited ? "live-testing" : "workflows";
}

/** The image-generation choice is complete and usable on this computer. */
function imageGenerationReady(state: WizardState): boolean {
  return Boolean(state.imageGeneration?.primary_provider)
    && [...new Set([state.imageGeneration.primary_provider, ...state.imageGeneration.additional_providers])]
      .every((id) => providerAvailableForSelection(id, state))
    && (state.imageGeneration.primary_provider !== IMAGEGEN_PROVIDER_ID
      || !backendSettingsProblem(state.manifestPreview?.image_generation?.providers.find((provider) => provider.route.kind === "release_binary")?.route.backends ?? [], state.imageGeneration.route_settings[IMAGEGEN_PROVIDER_ID]));
}

export function nextScreen(state: WizardState): ScreenId {
  switch (state.screen) {
    case "welcome": return state.recoveryEntry ? "identity" : state.mode === "new" ? "description" : "identity";
    case "description": return "identity";
    case "identity": return state.recoveryEntry ? "recovery" : state.mode === "existing" ? "scan" : "environments";
    case "scan": return "findings";
    case "findings": return "environments";
    case "environments": return "image-generation";
    case "image-generation": return "components";
    case "components": return "workflows";
    case "workflows": return liveTestingSelected(state) ? "live-testing" : meshScreenShown(state) ? "mesh" : afterOptionalWorkflows(state);
    case "live-testing": return meshScreenShown(state) ? "mesh" : afterOptionalWorkflows(state);
    case "mesh": return afterOptionalWorkflows(state);
    case "mcp": return "git";
    case "git": return "dry-run";
    case "dry-run": return "install";
    case "install": return "ready";
    case "ready": return "ready";
    case "conflict": return "dry-run";
    case "recovery": return "install";
    default: return "ready";
  }
}

export function previousScreen(state: WizardState): ScreenId {
  switch (state.screen) {
    case "description": return "welcome";
    case "identity": return state.recoveryEntry ? "welcome" : state.mode === "existing" ? "welcome" : "description";
    case "scan": return "identity";
    case "findings": return "scan";
    case "components": return "image-generation";
    case "image-generation": return "environments";
    case "environments": return state.mode === "existing" ? "findings" : "identity";
    case "workflows": return "components";
    case "live-testing": return "workflows";
    case "mesh": return liveTestingSelected(state) || state.liveTestingVisited ? "live-testing" : "workflows";
    case "mcp": return beforeIntegrationReview(state);
    case "git": return integrationReviewNeeded(state) ? "mcp" : beforeIntegrationReview(state);
    // A Manage review came from Update and repair, not from the first setup's Git step.
    case "conflict": return state.maintenanceMode ? "update" : "welcome";
    case "dry-run": return state.maintenanceMode ? "update" : "git";
    case "install": return "dry-run";
    case "ready": return "install";
    case "update": return "ready";
    default: return "welcome";
  }
}

/** The screens a setup moves through in order, from Home to the change review; later screens are reached only by running them. */
const FORWARD_SCREENS = new Set<ScreenId>(["welcome", "description", "identity", "scan", "findings", "environments", "image-generation", "components", "workflows", "live-testing", "mesh", "mcp", "git", "dry-run"]);

/** The setup's screens for the current choices, Home first and the change review last; empty outside a setup. */
export function setupPath(state: WizardState): ScreenId[] {
  if (state.recoveryEntry || state.maintenanceMode) return [];
  const path: ScreenId[] = ["welcome"];
  let screen: ScreenId = "welcome";
  while (screen !== "dry-run") {
    const next = nextScreen({ ...state, screen });
    if (!FORWARD_SCREENS.has(next) || path.includes(next)) break;
    path.push(next);
    screen = next;
  }
  return path;
}

/**
 * What a screen was built from: the inputs on the screens before it that it
 * depends on. A later screen recorded with other inputs is no longer valid.
 * The mode and the description (a new mod) or the folder and its scan (an
 * import), the analysis and the source version decide everything after them.
 */
export function forwardSignature(screen: ScreenId, state: WizardState): string {
  const base = [state.mode, state.recoveryEntry ? "recovery" : ""];
  switch (screen) {
    case "welcome":
    case "description":
      return JSON.stringify(base);
    case "identity":
      return JSON.stringify(state.mode === "new" ? [...base, state.description] : base);
    case "scan":
      return JSON.stringify([...base, state.identity.projectRoot]);
    case "findings":
      return JSON.stringify([...base, state.identity.projectRoot, state.scanContext?.scanId ?? ""]);
    default:
      return JSON.stringify([...base, state.mode === "new" ? state.description : state.identity.projectRoot, state.scanContext?.scanId ?? "", state.codexAnalysisRecord?.analysis_id ?? "", state.sourceMode, state.pinnedRef]);
  }
}

/**
 * Whether Next could leave this screen now without asking anything new: its
 * own check, and on the desktop the assistant's analysis it needs (the same
 * gates as Next). scan holds the kept scan's state for the Scan screens.
 */
export function screenPassable(state: WizardState, screen: ScreenId, scan: { scanComplete: boolean; findings: ScanFinding[] }): boolean {
  if (screen === "dry-run" || !FORWARD_SCREENS.has(screen)) return false;
  if (!canAdvanceFromScreen({ ...state, screen }, { scanComplete: scan.scanComplete, scanPartial: false, findings: scan.findings })) return false;
  if (!isTauriRuntime()) return true;
  const record = state.codexAnalysisRecord;
  switch (screen) {
    case "description": return state.mode !== "new" || Boolean(record);
    case "identity": return state.mode !== "new" || (analysisConfirmed(state) && Boolean(record?.confirmed_fields.length));
    case "findings": return Boolean(record?.confirmed_fields.length);
    case "environments":
    case "components": return Boolean(record);
    default: return true;
  }
}

/**
 * The later screens the user can return to from here, in order: each was
 * visited with the inputs it still has, and every screen before it can be
 * passed. A changed input ends the list at the first screen built from it.
 */
export function forwardReach(state: WizardState, passable: (screen: ScreenId) => boolean): ScreenId[] {
  const path = setupPath(state);
  const at = path.indexOf(state.screen);
  if (at < 0) return [];
  const reach: ScreenId[] = [];
  for (let index = at + 1; index < path.length; index += 1) {
    const screen = path[index];
    if (!passable(path[index - 1])) break;
    if (state.visitedScreens?.[screen] !== forwardSignature(screen, state)) break;
    reach.push(screen);
  }
  return reach;
}

/** The screen each setup rail step opens, or null when it cannot be opened from here. */
export function railTargets(state: WizardState, reach: ScreenId[]): Array<ScreenId | null> {
  const { manage, items, active } = navigationSteps(state);
  const path = setupPath(state);
  const at = path.indexOf(state.screen);
  if (manage || at < 0) return items.map(() => null);
  // Home is the start, not a step, so an earlier Project step opens its first screen after Home.
  const earlier = path.slice(1, at);
  return items.map((item, index) => {
    if (index === active) return null;
    const pool = active >= 0 && index < active ? earlier : reach;
    return pool.find((screen) => SCREEN_PHASE[screen] === item.id) ?? null;
  });
}

/**
 * Each setup rail step: the screen it opens, or why it cannot be opened from
 * here. lock names the operation that is running, which locks the whole rail
 * so a click never interrupts it. Manage keeps its own plain list.
 */
export function railStepStates(state: WizardState, reach: ScreenId[], lock?: string): Array<{ target: ScreenId | null; reason?: string }> {
  const { manage, items, active } = navigationSteps(state);
  if (manage) return items.map(() => ({ target: null }));
  if (lock) return items.map(() => ({ target: null, reason: lock }));
  if (state.screen === "install" || state.screen === "ready") {
    return items.map((_, index) => ({ target: null, reason: index < active ? "Setup is installed. Use Manage installation to change it." : "Continue to reach this step." }));
  }
  // Home starts the Project step; New mod and Import a mod choose the way first.
  if (state.screen === "home") return items.map((_, index) => index === 0 ? { target: "welcome" as const } : { target: null, reason: "Not reached yet. Use Next to get here." });
  const targets = railTargets(state, reach);
  if (setupPath(state).indexOf(state.screen) < 0) return items.map(() => ({ target: null, reason: "Finish this screen first: its own buttons lead on." }));
  const recorded = new Set(Object.keys(state.visitedScreens ?? {}).map((screen) => SCREEN_PHASE[screen as ScreenId]));
  return items.map((item, index) => {
    const target = targets[index];
    if (target) return { target };
    if (index <= active) return { target: null };
    return { target: null, reason: recorded.has(item.id as PhaseId) ? "Something this step depends on changed. Use Next to reach it again." : "Not reached yet. Use Next to get here." };
  });
}

/** The short names of the pages in the side bar, below their step. */
const PAGE_LABEL: Partial<Record<ScreenId, string>> = {
  description: "Description", identity: "Mod details", scan: "Folder check", findings: "Findings",
  environments: "Coding clients", "image-generation": "Image generation", components: "Parts",
  workflows: "Choose workflows", "live-testing": "Live testing", mesh: "3D models", mcp: "Connections",
  "dry-run": "Review", install: "Installing",
};

/** The pages of the step on screen, for the choices made so far. locked is set while something runs. */
export function railPagesOf(state: WizardState, reach: ScreenId[], locked = false): RailPage<ScreenId>[] {
  const { screen } = state;
  if (inManageFlow(state) || screen === "home" || screen === "welcome" || screen === "ready") return [];
  const path = setupPath(state);
  const pages = (path.includes("dry-run") ? [...path, "install" as const] : path)
    .filter((page) => page !== "welcome" && SCREEN_PHASE[page] === SCREEN_PHASE[screen])
    .map((page) => ({ id: page, label: PAGE_LABEL[page] ?? screenCopy[page].title }));
  const at = path.indexOf(screen);
  return railPages(pages, screen, (page) => !locked && screen !== "install" && (path.indexOf(page) >= 0 && path.indexOf(page) < at || reach.includes(page)));
}

export function maintenanceReviewScreen(plan: Pick<InstallationPlan, "conflicts">): ScreenId {
  return plan.conflicts.some((conflict) => !conflict.selected) ? "conflict" : "dry-run";
}

/** The project as the account keeps it: names, folder, remote and the choices made, never secrets. */
export function accountDraft(state: WizardState): ProjectDraft | null {
  const id = state.identity.projectId?.trim();
  if (!id || !state.identity.projectRoot) return null;
  return {
    id,
    name: state.identity.displayName || id,
    // The folder name only: the full path differs from one computer to the next.
    mod_folder: displayPath(state.identity.projectRoot).split(/[\\/]/).filter(Boolean).pop() ?? id,
    git_remote: state.gitRemoteUrl?.trim() || null,
    config: accountConfig(state),
    preferences: {},
  };
}

/** What choosing a setup assistant resets: the model, the endpoint, the account check and any analysis. */
export function providerSelectionPatch(provider: AiProviderId, profiles: AiProviderProfile[]): Partial<WizardState> {
  const selectedProfile = profiles.find((candidate) => candidate.id === provider);
  return {
    aiProvider: provider,
    aiModel: selectedProfile?.default_model ?? "",
    aiModelChoiceExplicit: false,
    aiReasoningEffort: selectedProfile?.default_reasoning_effort ?? (provider === "codex" ? "xhigh" : "high"),
    aiModelCatalogStatus: "idle",
    aiEndpoint: selectedProfile?.default_endpoint ?? "",
    aiAccount: null,
    codexAnalysis: undefined,
    codexAnalysisRecord: undefined,
    semanticComponentRecommendations: undefined,
  };
}

/**
 * The assistant an installed mod was set up with. An update is refused with another one, so Update switches to it.
 * The mod folder can come from somebody else: only a local model's address is taken from it, never one that gets a key.
 */
export function installedAssistantPatch(findings: ScanFinding[], state: Pick<WizardState, "aiProvider" | "aiModel" | "aiEndpoint" | "aiProfiles">): Partial<WizardState> {
  let lock: { valid?: boolean; ai_provider?: string; ai_model?: string; ai_reasoning_effort?: string; ai_local_endpoint?: string | null };
  try {
    lock = JSON.parse(findings.find((finding) => finding.id === "installation.managed")?.value ?? "{}") as typeof lock;
  } catch {
    return {};
  }
  const profiles = state.aiProfiles ?? [];
  const provider = profiles.find((profile) => profile.id === lock.ai_provider)?.id;
  if (!lock.valid || !provider || !lock.ai_model) return {};
  if (provider === state.aiProvider && lock.ai_model === state.aiModel && (provider !== "local" || lock.ai_local_endpoint === state.aiEndpoint)) return {};
  const patch = providerSelectionPatch(provider as AiProviderId, profiles);
  return {
    ...patch,
    aiModel: lock.ai_model,
    aiModelChoiceExplicit: true,
    aiReasoningEffort: (lock.ai_reasoning_effort as WizardState["aiReasoningEffort"] | undefined) ?? patch.aiReasoningEffort,
    ...(provider === "local" && lock.ai_local_endpoint ? { aiEndpoint: lock.ai_local_endpoint } : provider === state.aiProvider ? { aiEndpoint: state.aiEndpoint } : {}),
  };
}

/** A key typed on Home that is not saved yet. The synced assistant never replaces the provider it was typed for. */
export const welcomeKeyDraft = { current: "" };

/** What belongs to the person and the computer, not to the mod, when Home opens another mod. */
function keptAcrossMods(state: WizardState): Partial<WizardState> {
  const { aiProvider, aiModel, aiModelChoiceExplicit, aiModelCatalogStatus, aiReasoningEffort, aiEndpoint, aiAccount, aiProfiles, codexAccount, clientsOnComputer, meshKeyStatus, meshCredentialReference, shareUsageData } = state;
  return { aiProvider, aiModel, aiModelChoiceExplicit, aiModelCatalogStatus, aiReasoningEffort, aiEndpoint, aiAccount, aiProfiles, codexAccount, clientsOnComputer, meshKeyStatus, meshCredentialReference, shareUsageData };
}

/**
 * Whether the account's assistant may replace this device's choice now: on
 * Home, with no key typed, no sign-in running, no model picked by hand and no
 * analysis that the switch would throw away.
 */
export function syncedAssistantSafe(state: WizardState): boolean {
  return (state.screen === "welcome" || state.screen === "home")
    && !welcomeKeyDraft.current.trim()
    && !state.codexLoginPending
    && !state.aiModelChoiceExplicit
    && !state.codexAnalysis
    && !state.codexAnalysisRecord;
}

export default function App() {
  const [state, setState] = useState<WizardState>(() => import.meta.env.DEV && window.__HOI4_DOCUMENTATION_STATE__ ? window.__HOI4_DOCUMENTATION_STATE__ : initialState);
  // Accounts (D-403): only while signed in, the open project and the assistant choice follow the account.
  // The account's synced preferences, for the Setup defaults a new mod starts from. Empty when signed out.
  const [accountPrefs, setAccountPrefs] = useState<Record<string, unknown>>({});
  const [accountOpenRequest, setAccountOpenRequest] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  // The Settings screen and the section it shows; null while it is closed.
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId | null>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const settingsWasOpen = useRef(false);
  // Closing Settings puts the focus back on the gear, never on the first render.
  useEffect(() => {
    if (settingsSection) settingsWasOpen.current = true;
    else if (settingsWasOpen.current) { settingsWasOpen.current = false; settingsButton.current?.focus({ preventScroll: true }); }
  }, [settingsSection]);
  const accountSync = useAccountSync({
    onRemote: (_projects, preferences) => setAccountPrefs((current) => sameContent(current, preferences) ? current : preferences),
    draft: accountDraft(state) ?? (stepFailed(state) ? earlySetupDraft() : null),
    preferences: assistantPreferences(state.aiProvider),
    removedProjectId: state.removalSummary ? state.identity.projectId : accountDraft(state) ? EARLY_SETUP_ID : undefined,
    // The account's assistant applies on Home only, when this app offers it and nothing typed or found would be lost.
    onRemotePreferences: (preferences) => {
      const profiles = state.aiProfiles?.length ? state.aiProfiles : FALLBACK_AI_PROFILES;
      const next = assistantToApply(preferences, state.aiProvider, (id) => profiles.some((profile) => profile.id === id), syncedAssistantSafe(state));
      if (next) setState((current) => ({ ...current, ...providerSelectionPatch(next as AiProviderId, profiles) }));
    },
  });
  // A new mod on Home starts from the account's Setup defaults. Later screens keep what the person chose.
  useEffect(() => {
    setState((current) => {
      const patch = flowDefaultsPatch(accountPrefs, current);
      return patch ? { ...current, ...patch } : current;
    });
  }, [accountPrefs, state.screen, state.mode]);
  const maintenanceAnalysisBusy = useRef(false);
  const maintenanceReviewKey = useRef("");
  maintenanceReviewKey.current = JSON.stringify([state.screen, state.sourceMode, state.pinnedRef, state.identity.projectRoot, state.scanContext?.scanId, state.aiProvider, state.aiModel, state.aiReasoningEffort, state.aiEndpoint]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fixtureScan = import.meta.env.DEV ? window.__HOI4_FIXTURE_SCAN__ : undefined;
  const [scanComplete, setScanComplete] = useState(fixtureScan?.complete ?? false);
  const [scanError, setScanError] = useState<string | undefined>(fixtureScan?.error);
  const [scanProgress, setScanProgress] = useState<ScanProgress>(() => ({ ...INITIAL_SCAN_PROGRESS, ...fixtureScan?.progress }));
  const [scanRequestId, setScanRequestId] = useState<string | undefined>(fixtureScan?.canCancel ? "fixture-scan" : undefined);
  const [scanCancellationRequested, setScanCancellationRequested] = useState(false);
  const [scanPartial, setScanPartial] = useState(fixtureScan?.partial ?? false);
  const [scanLimitsHit, setScanLimitsHit] = useState<string[]>(fixtureScan?.limitsHit ?? []);
  const [selectedFinding, setSelectedFinding] = useState(fixtureScan?.findings?.[0]?.id ?? "localisation");
  const [findings, setFindings] = useState<ScanFinding[]>(fixtureScan?.findings ?? []);
  // The last complete scan and the folder it read, kept while the user moves back and forward.
  const completedScan = useRef<{ root: string; progress: ScanProgress } | null>(null);
  const [semanticAnalysisPending, setSemanticAnalysisPending] = useState(false);
  const [semanticProgressStage, setSemanticProgressStage] = useState<"preparing" | "analyzing" | "validating">("preparing");
  const [semanticProgressStartedAt, setSemanticProgressStartedAt] = useState<number>();
  const [semanticProgressNow, setSemanticProgressNow] = useState(Date.now());
  const [planPreparationPending, setPlanPreparationPending] = useState(false);
  const [planPreparationStartedAt, setPlanPreparationStartedAt] = useState<number>();
  const [planPreparationNow, setPlanPreparationNow] = useState(Date.now());
  const [maintenancePending, setMaintenancePending] = useState(false);
  const [installationPending, setInstallationPending] = useState(false);
  const [recoveryPending, setRecoveryPending] = useState(false);
  const [activeTransactionId, setActiveTransactionId] = useState<string>();
  const [appUpdate, setAppUpdate] = useState<AppUpdateStatus | null>(null);
  // An update is offered, never installed on its own: installing restarts the app.
  const [appUpdateState, setAppUpdateState] = useState<"idle" | "installing" | "error" | "later">("idle");
  const appUpdateInstallStarted = useRef(false);
  // The desktop app shows its own installed version; the web edition and tests show the package version.
  const [appVersion, setAppVersion] = useState<string>(packageInfo.version);
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    void getVersion().then((version) => { if (active && version) setAppVersion(version); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  // Accounts: what the account remembers of this project's runs. A finished setup, update or repair adds one entry.
  const historyRecorded = useRef(false);
  useEffect(() => {
    if (state.screen !== "ready") { historyRecorded.current = false; return; }
    if (historyRecorded.current) return;
    historyRecorded.current = true;
    const event = historyEventFor(state);
    if (event) setState((current) => ({ ...current, accountHistory: appendHistory(current.accountHistory, { event, at: new Date().toISOString(), app_version: appVersion }) }));
  }, [state.screen]);
  // Accounts: the support state of the open project, scrubbed, for ChaosX Bot when the person allowed it.
  const supportErrors = useRef<SupportError[]>([]);
  const [diagnosticsText, setDiagnosticsText] = useState<string | null>(null);
  const failedStep = stepFailed(state);
  useEffect(() => {
    if (state.transactionError) supportErrors.current = recordError(supportErrors.current, state.screen, state.transactionError);
  }, [state.transactionError, state.screen]);
  useEffect(() => {
    if (!failedStep || !isTauriRuntime()) { setDiagnosticsText(null); return; }
    let active = true;
    void readDiagnostics().then((text) => { if (active) setDiagnosticsText(text); }, () => undefined);
    return () => { active = false; };
  }, [failedStep, state.transactionError]);
  useSupportState({
    projectId: accountDraft(state)?.id ?? (failedStep ? EARLY_SETUP_ID : undefined),
    key: JSON.stringify([state.screen, failedStep, state.transactionError ?? "", state.selectedComponents, state.primaryCodingEnvironment, state.additionalCodingEnvironments, Boolean(diagnosticsText), appVersion]),
    build: () => supportStateFromWizard(state, supportErrors.current, appVersion, diagnosticsText),
  });
  // Accounts: Continue on this computer asks only for this computer's mod folder. An existing folder takes the Import existing mod path.
  const continueOnThisComputer = async (project: ProjectDraft) => {
    if (!isTauriRuntime()) return;
    const folder = await chooseContinueFolder({ pickFolder: pickProjectFolder, checkLocation: checkProjectLocation });
    if (!folder) return;
    setState((current) => {
      const next = continueProjectState({ ...current, ...clearedContext(current) }, project, folder);
      return folder.launcherDescriptorPath ? { ...next, identity: { ...next.identity, launcherDescriptorPath: folder.launcherDescriptorPath } } : next;
    });
  };
  const codexAccountReadPending = useRef(false);
  const providerAccountReads = useRef(new Set<string>());

  useEffect(() => {
    if (!semanticAnalysisPending) return;
    setSemanticProgressNow(Date.now());
    const timer = window.setInterval(() => setSemanticProgressNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [semanticAnalysisPending]);

  useEffect(() => {
    if (!planPreparationPending) return;
    setPlanPreparationNow(Date.now());
    const timer = window.setInterval(() => setPlanPreparationNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [planPreparationPending]);

  const installAvailableAppUpdate = async () => {
    setAppUpdateState("installing");
    try {
      const result = await installAppUpdate();
      if (!result.error) return;
    } catch {
      // Keep the current installation usable and expose the same retry path.
    }
    appUpdateInstallStarted.current = false;
    setAppUpdateState("error");
  };

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    void checkForAppUpdate().then((result) => {
      if (!active || !result.value?.available) return;
      setAppUpdate(result.value);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    void readMeshyCredential().then((reference) => {
      if (active && reference) {
        setState((current) => ({
          ...current,
          meshKeyStatus: "present",
          meshCredentialReference: reference,
        }));
      }
    });
    return () => { active = false; };
  }, []);

  const applyAppUpdate = async () => {
    if (appUpdateInstallStarted.current) return;
    appUpdateInstallStarted.current = true;
    await installAvailableAppUpdate();
  };

  useEffect(() => {
    if (state.screen !== "welcome" && state.screen !== "description" && state.screen !== "identity" && state.screen !== "findings") return;
    if (state.aiProvider === "codex") {
      if (state.codexAccount !== null || codexAccountReadPending.current) return;
      codexAccountReadPending.current = true;
      void readCodexAccount().then((account) => {
        if (account) {
          setState((current) => ({ ...current, codexAccount: account }));
        } else if (isTauriRuntime()) {
          setState((current) => ({ ...current, codexAccount: { available: false, authenticated: false, auth_mode: "", usage_limited: false, error: "Codex could not be reached." } }));
        }
      }).finally(() => { codexAccountReadPending.current = false; });
      return;
    }
    if (!state.aiProfiles) {
      void readAiProviderProfiles().then((profiles) => setState((current) => ({ ...current, aiProfiles: profiles.length ? profiles : FALLBACK_AI_PROFILES })));
    }
    if (state.aiAccount !== null) return;
    const requestKey = JSON.stringify([state.aiProvider, state.aiModel, state.aiReasoningEffort, state.aiEndpoint]);
    if (providerAccountReads.current.has(requestKey)) return;
    providerAccountReads.current.add(requestKey);
    void readAiAccount(state.aiProvider, state.aiModel, state.aiReasoningEffort, state.aiEndpoint).then((account) => {
      if (account) setState((current) => JSON.stringify([current.aiProvider, current.aiModel, current.aiReasoningEffort, current.aiEndpoint]) === requestKey ? { ...current, aiAccount: account } : current);
    }).finally(() => { providerAccountReads.current.delete(requestKey); });
  }, [state.screen, state.codexAccount, state.aiProvider, state.aiModel, state.aiReasoningEffort, state.aiEndpoint, state.aiAccount, state.aiProfiles]);

  // A typed or picked folder is checked here, so a folder that already exists, one
  // whose parent is missing, or a launcher file in the wrong place is reported at
  // the identity step and not after every other choice is made.
  useEffect(() => {
    if (!isTauriRuntime() || state.mode !== "new" || !state.projectPathsOverridden || state.recoveryEntry) return;
    const { projectRoot, projectId } = state.identity;
    const launcherPath = state.identity.launcherDescriptorPath ?? "";
    if (!projectRoot.trim()) return;
    const rule = launcherRuleProblem(projectRoot, launcherPath, projectId);
    if (rule) {
      setState((current) => ({ ...current, projectPathStatus: "unavailable", projectPathMessage: rule }));
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      void checkProjectLocation(projectRoot, launcherPath).then((result) => {
        if (!active) return;
        const check = result.value;
        const message = !check
          ? result.error ?? "The project folder could not be checked."
          : check.project_exists
            ? "A folder already exists there. To change an existing mod, go back and choose Import existing mod. Otherwise type a folder that does not exist yet."
            : check.launcher_descriptor_exists
              ? "A launcher file with this name already exists. Change the project ID or the launcher location."
              : !check.parent_exists
                ? `The folder ${check.parent} does not exist, so the project cannot be created in it. Create it or choose another location.`
                : undefined;
        setState((current) => {
          if (current.identity.projectRoot !== projectRoot) return current;
          return message
            ? { ...current, projectPathStatus: "unavailable", projectPathMessage: message }
            : { ...current, projectPathStatus: "manual", projectPathMessage: "Using your project location." };
        });
      });
    }, 400);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [state.mode, state.projectPathsOverridden, state.recoveryEntry, state.identity.projectRoot, state.identity.launcherDescriptorPath, state.identity.projectId]);

  useEffect(() => {
    if (!isTauriRuntime() || state.mode !== "new" || state.projectPathsOverridden) return;
    const projectId = state.identity.projectId.trim();
    if (!/^[a-z][a-z0-9_]{1,63}$/.test(projectId)) return;
    let active = true;
    setState((current) => ({
      ...current,
      projectPathStatus: "resolving",
      projectPathMessage: "Finding the HOI4 mod folder…",
    }));
    void suggestProjectPaths(projectId).then((paths) => {
      if (!active) return;
      if (!paths) {
        setState((current) => ({
          ...current,
          projectPathStatus: "unavailable",
          projectPathMessage: "The standard HOI4 mod folder was not found. Choose its location once.",
        }));
        return;
      }
      const collision = paths.project_exists || paths.launcher_descriptor_exists;
      setState((current) => {
        if (current.mode !== "new" || current.projectPathsOverridden || current.identity.projectId !== projectId) return current;
        return {
          ...current,
          identity: {
            ...current.identity,
            projectRoot: paths.project_root,
            launcherDescriptorPath: paths.launcher_descriptor_path,
            // The launcher marks a mod made for another version as outdated. A version the user typed stays.
            ...(paths.game_version && !current.identityOverrides?.includes("supportedGameVersion") ? { supportedGameVersion: paths.game_version } : {}),
          },
          projectPathStatus: collision ? "collision" : "ready",
          projectPathMessage: collision
            ? "A mod already uses this project ID. Change the mod name or project ID."
            : `The project will be created in ${paths.mod_directory}.`,
        };
      });
    });
    return () => {
      active = false;
    };
  }, [state.mode, state.identity.projectId, state.projectPathsOverridden]);

  useEffect(() => {
    // A development fixture supplies the scan screens' own state, so it is never rescanned.
    if (import.meta.env.DEV && window.__HOI4_FIXTURE_SCAN__) return;
    if (state.screen === "scan" && state.mode === "existing") {
      // Back and forward again keeps a finished scan of the same folder, and with it the
      // assistant's review and the choices made since. Choosing the folder again scans afresh.
      const kept = completedScan.current;
      if (kept && kept.root === state.identity.projectRoot && findings.length > 0) {
        setScanComplete(true);
        setScanError(undefined);
        setScanProgress(kept.progress);
        setScanCancellationRequested(false);
        setScanRequestId(undefined);
        setScanPartial(false);
        setScanLimitsHit([]);
        return;
      }
      completedScan.current = null;
      setScanComplete(false);
      setScanError(undefined);
      setScanProgress(INITIAL_SCAN_PROGRESS);
      setScanCancellationRequested(false);
      setScanRequestId(undefined);
      setScanPartial(false);
      setScanLimitsHit([]);
      setFindings([]);
      setState((current) => ({ ...current, scanContext: undefined, codexAnalysis: undefined, codexAnalysisRecord: undefined, semanticComponentRecommendations: undefined }));
      if (!state.identity.projectRoot.trim()) {
        setScanError("Choose an accessible project folder before scanning.");
        return;
      }
      let active = true;
      let requestId: string | undefined;
      let finished = false;
      void scanProject(
        state.identity.projectRoot,
        setScanProgress,
        (id) => {
          requestId = id;
          setScanRequestId(id);
        },
        state.identity.launcherDescriptorPath,
      ).then((result) => {
        if (!active) return;
        if (!result) {
          setScanError("The selected folder could not be scanned. Choose an accessible project folder.");
          return;
        }
        setScanProgress((current) => ({
          ...current,
          stage: result.cancelled ? "cancelled" : "complete",
          filesScanned: result.filesScanned,
          directoriesScanned: result.directoriesScanned,
          bytesRead: result.bytesRead,
          profileStats: result.profileStats,
        }));
        setScanPartial(result.partial);
        setScanLimitsHit(result.limitsHit);
        if (result.cancelled) {
          setScanError("The scan was cancelled. Run it again before continuing.");
          setScanComplete(false);
          return;
        }
        setFindings(result.findings);
        // Only a complete scan is kept: a partial one is scanned again when the user comes back to it.
        completedScan.current = result.partial ? null : {
          root: state.identity.projectRoot,
          progress: { ...INITIAL_SCAN_PROGRESS, stage: "complete", filesScanned: result.filesScanned, directoriesScanned: result.directoriesScanned, bytesRead: result.bytesRead, profileStats: result.profileStats },
        };
        setSelectedFinding(result.findings.some((finding) => finding.id === "profile.structure") ? "profile.structure" : result.findings[0]?.id ?? "");
        const managed = managedInstallationDetails(result.findings);
        const launcherFinding = result.findings.find((finding) => finding.id === "descriptor.launcher");
        let detectedLauncherPath: string | undefined;
        if (launcherFinding) {
          try {
            const value = JSON.parse(launcherFinding.value) as { path?: string };
            detectedLauncherPath = value.path;
          } catch {
            detectedLauncherPath = undefined;
          }
        }
        // A mod that already has a Git repository keeps it: initializing again
        // is refused when the plan is prepared.
        let repositoryPresent = false;
        try {
          repositoryPresent = (JSON.parse(result.findings.find((finding) => finding.id === "git.repository")?.value ?? "{}") as { present?: boolean }).present === true;
        } catch {
          repositoryPresent = false;
        }
        setState((current) => ({
          ...current,
          gitMode: repositoryPresent && current.gitMode === "initialize" ? "preserve" : current.gitMode,
          identity: detectedLauncherPath
            ? { ...current.identity, launcherDescriptorPath: detectedLauncherPath }
            : current.identity,
          existingInstallationDetected: managed.present && managed.valid,
          installedComponentIds: managed.componentIds,
          primaryCodingEnvironment: managed.primaryCodingEnvironment,
          additionalCodingEnvironments: managed.additionalCodingEnvironments,
          imageGeneration: managed.imageGeneration ?? current.imageGeneration,
          liveTesting: managed.liveTesting ?? current.liveTesting,
          installedCodingEnvironments: managed.detectedCodingEnvironments,
          maintenanceOptionalSelections: [],
          installedWorkflow3dState: managed.workflow3d,
          installedSuperEventsState: managed.superEvents,
          installedPortraitState: managed.portraitPipeline?.enabled && managed.portraitPipeline.provider !== "disabled"
            ? managed.portraitPipeline.providerStatus === "ready" ? "ready" : "incomplete"
            : "not_selected",
          installedPortraitProvider: managed.portraitPipeline?.provider,
          meshSelected: managed.workflow3d !== "not_selected" && managed.workflow3d !== "unsupported_platform",
          superEventsSelected: managed.superEvents !== "not_selected" && managed.superEvents !== "unsupported_platform",
          portraitPipeline: managed.portraitPipeline
            ? { ...current.portraitPipeline, ...managed.portraitPipeline, workflowRepository: current.portraitPipeline.workflowRepository, workflowBranch: current.portraitPipeline.workflowBranch }
            : current.portraitPipeline,
          meshKeyStatus: managed.meshKeyConfigured ? "present" : "missing",
          scanContext: {
            scanId: result.scanId,
            projectRoot: result.projectRoot,
            completedAt: result.completedAt,
            partial: result.partial,
            limitsHit: result.limitsHit,
          },
        }));
        setScanComplete(true);
      }).finally(() => {
        finished = true;
        setScanRequestId(undefined);
      });
      return () => {
        active = false;
        if (requestId && !finished) void cancelScan(requestId);
      };
    }
    setScanComplete(false);
    setScanError(undefined);
    setScanProgress(INITIAL_SCAN_PROGRESS);
    setScanRequestId(undefined);
    setScanPartial(false);
    setScanLimitsHit([]);
  }, [state.screen, state.mode, state.identity.projectRoot]);

  useEffect(() => {
    // A new-project destination is often filled automatically before the user
    // has chosen to create anything. Do not treat that suggested path as an
    // existing-project recovery target; the apply boundary still performs the
    // exact transaction check when the user starts installation.
    if (state.mode !== "existing" || !state.identity.projectRoot || installationPending || state.screen === "home" || state.screen === "install" || state.screen === "recovery") return;
    let active = true;
    void findInterruptedTransaction(state.identity.projectRoot).then((journal) => {
      if (!active || !journal) return;
      setState((current) => current.screen === "install" ? current : ({
        ...current,
        transaction: journal,
        recoveryChoice: preferredRecoveryChoice(journal),
        screen: "recovery",
        transactionError: "A previous setup needs one recovery choice before installation can continue.",
      }));
    });
    return () => { active = false; };
  }, [state.identity.projectRoot, state.screen, installationPending]);

  useEffect(() => {
    const transactionId = activeTransactionId ?? state.plan?.plan_id;
    if (!installationPending || !transactionId || !state.identity.projectRoot) return;
    let active = true;
    let timer: number | undefined;
    const refresh = async () => {
      const journal = await readTransactionJournal(state.identity.projectRoot, transactionId);
      if (!active) return;
      if (journal) {
        setState((current) => current.screen !== "install" ? current : ({
          ...current,
          transaction: journal,
          installStage: journal.last_checkpoint,
        }));
      }
      timer = window.setTimeout(() => void refresh(), 500);
    };
    void refresh();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [installationPending, activeTransactionId, state.identity.projectRoot, state.plan?.plan_id]);

  useEffect(() => {
    if (state.screen === "ready" && !state.readiness && !state.removalSummary) {
      void evaluateReadiness(state.identity.projectRoot || "<selected project>", state.identity.projectId, state.meshSelected ? state.meshKeyStatus === "verified" ? "ready" : "incomplete" : "not_selected", state.portraitPipeline).then((result) => {
        if (result) setState((current) => ({ ...current, readiness: result }));
      });
    }
  }, [state.screen, state.readiness, state.removalSummary, state.identity.projectId, state.identity.projectRoot, state.meshSelected, state.meshKeyStatus, state.portraitPipeline]);

  const shownScreen = useRef<ScreenId | undefined>(undefined);
  useEffect(() => {
    // A new step starts at its top, with focus on its heading; the first screen
    // keeps its place, because the install progress scrolls its running row into view.
    const changed = shownScreen.current !== undefined && shownScreen.current !== state.screen;
    shownScreen.current = state.screen;
    if (changed) showStepStart(headingRef.current);
    else headingRef.current?.focus({ preventScroll: true });
  }, [state.screen]);

  // Update and repair: the installed Tripo route is whether a supported
  // client's MCP file holds a tripo entry. Read it once per project folder.
  const tripoProjectRoot = state.identity.projectRoot;
  const tripoInstalled = state.existingInstallationDetected === true
    && state.installedWorkflow3dState !== undefined
    && state.installedWorkflow3dState !== "not_selected"
    && state.installedWorkflow3dState !== "unsupported_platform";
  const tripoReadFor = state.tripoRouteReadFor;
  const tripoSupportedKey = tripoClients(state).supported.join(",");
  // A route chosen for, or read from, one project folder says nothing about
  // another: a new folder starts from the default and its own files again.
  const tripoRouteRoot = useRef(tripoProjectRoot);
  useEffect(() => {
    if (tripoRouteRoot.current === tripoProjectRoot) return;
    tripoRouteRoot.current = tripoProjectRoot;
    setState(withoutTripoRoute);
  }, [tripoProjectRoot]);
  useEffect(() => {
    if (!tripoInstalled || !tripoProjectRoot || tripoReadFor === tripoProjectRoot || !isTauriRuntime()) return;
    let cancelled = false;
    const clientIds = tripoSupportedKey ? tripoSupportedKey.split(",") : [];
    void tripoMcpStatus(tripoProjectRoot, clientIds).then((result) => {
      if (cancelled || !result.value) return;
      setState((current) => current.identity.projectRoot === tripoProjectRoot
        ? { ...current, tripoRoute: installedTripoRoute(result.value ?? []), tripoRouteReadFor: tripoProjectRoot }
        : current);
    });
    return () => { cancelled = true; };
  }, [tripoInstalled, tripoProjectRoot, tripoReadFor, tripoSupportedKey]);

  const update = (patch: Partial<WizardState>) => setState((current) => {
    const overrides = new Set(current.identityOverrides ?? []);
    const semanticOverrides = new Set(current.semanticProposalOverrides ?? []);
    if (Object.prototype.hasOwnProperty.call(patch, "identity")) overrides.clear();
    if (Object.prototype.hasOwnProperty.call(patch, "folderProfile")) {
      overrides.add("folderProfile");
      if (current.codexAnalysis) semanticOverrides.add("folder_profile");
    }
    const semanticEdit = Boolean(current.codexAnalysis)
      && (Object.prototype.hasOwnProperty.call(patch, "folderProfile") || Object.prototype.hasOwnProperty.call(patch, "conventions"));
    const analysisInputChanged = ["aiProvider", "aiModel", "aiReasoningEffort", "aiEndpoint", "sourceMode", "pinnedRef"]
      .some((field) => Object.prototype.hasOwnProperty.call(patch, field));
    const nextAnalysisRecord = semanticEdit
      ? undefined
      : Object.prototype.hasOwnProperty.call(patch, "codexAnalysisRecord")
        ? patch.codexAnalysisRecord
        : current.codexAnalysisRecord;
    return {
      ...current,
      ...patch,
      codexAnalysisRecord: nextAnalysisRecord,
      semanticComponentRecommendations: analysisInputChanged
        ? undefined
        : Object.prototype.hasOwnProperty.call(patch, "semanticComponentRecommendations")
          ? patch.semanticComponentRecommendations
          : current.semanticComponentRecommendations,
      identityOverrides: Array.from(overrides),
      semanticProposalOverrides: Array.from(semanticOverrides),
      // Another kind of setup starts over: nothing visited for the old one can be reopened.
      visitedScreens: patch.mode !== undefined && patch.mode !== current.mode ? {} : patch.visitedScreens ?? current.visitedScreens,
      draftSaved: true,
    };
  });
  const updateIdentity = (patch: Partial<ProjectIdentity>) => setState((current) => {
    const oldProjectId = current.identity.projectId;
    const identity = { ...current.identity, ...patch };
    for (const field of ["projectId", "scriptPrefix", "primaryNamespace"] as const) {
      const typed = patch[field];
      if (typeof typed === "string") identity[field] = asIdentifier(typed);
    }
    let gitHubRepository = current.gitHubRepository;
    const overrides = new Set(current.identityOverrides ?? []);
    const semanticOverrides = new Set(current.semanticProposalOverrides ?? []);
    const semanticKeyByIdentityField: Partial<Record<keyof ProjectIdentity, SemanticProposalKey>> = {
      displayName: "display_name",
      projectId: "project_id",
      scriptPrefix: "script_prefix",
      primaryNamespace: "primary_namespace",
      descriptorTags: "descriptor_tags",
    };
    for (const field of GENERATED_IDENTITY_FIELDS) {
      if (field !== "folderProfile" && Object.prototype.hasOwnProperty.call(patch, field)) overrides.add(field);
    }
    if (patch.supportedGameVersion !== undefined) overrides.add("supportedGameVersion");
    for (const [field, key] of Object.entries(semanticKeyByIdentityField) as Array<[keyof ProjectIdentity, SemanticProposalKey]>) {
      if (current.codexAnalysis && Object.prototype.hasOwnProperty.call(patch, field)) semanticOverrides.add(key);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "displayName")) {
      const generated = generatedIdentityFor(identity.displayName, current.description);
      if (!overrides.has("projectId")) identity.projectId = generated.projectId;
      if (!overrides.has("scriptPrefix")) identity.scriptPrefix = generated.scriptPrefix;
      if (!overrides.has("primaryNamespace")) identity.primaryNamespace = generated.primaryNamespace;
      // Suggested tags describe the mod's content, not its name; keep them.
      if (!overrides.has("descriptorTags") && !current.codexAnalysis) identity.descriptorTags = generated.descriptorTags;
    }
    if (identity.projectId !== oldProjectId && current.identity.launcherDescriptorPath) {
      const oldFile = current.identity.launcherDescriptorPath.split(/[\\/]/).pop()?.toLowerCase();
      const oldProjectFile = `${oldProjectId}.mod`.toLowerCase();
      if (oldFile === oldProjectFile || oldFile === "project.mod") {
        identity.launcherDescriptorPath = current.identity.launcherDescriptorPath.replace(/[^\\/]+$/, `${identity.projectId}.mod`);
      }
    }
    if (identity.projectId !== oldProjectId && (!gitHubRepository || gitHubRepository === oldProjectId)) gitHubRepository = identity.projectId;
    // Core confirmation binds every identity value, including paths and
    // advanced metadata, so each actual edit needs explicit reconfirmation.
    const confirmationChanged = Boolean(current.codexAnalysis)
      && JSON.stringify(identity) !== JSON.stringify(current.identity);
    return {
      ...current,
      identity,
      gitHubRepository,
      codexAnalysisRecord: confirmationChanged ? unconfirmedRecord(current.codexAnalysisRecord) : current.codexAnalysisRecord,
      identityOverrides: Array.from(overrides),
      semanticProposalOverrides: Array.from(semanticOverrides),
      transactionError: undefined,
      draftSaved: true,
    };
  });
  const updateDescription = (description: string, preserveAnalysis = false) => setState((current) => {
    const overrides = new Set(current.identityOverrides ?? []);
    const oldProjectId = current.identity.projectId;
    const generated = generatedIdentityFor(current.identity.displayName, description);
    const identity = { ...current.identity };
    const semanticOverrides = new Set(current.semanticProposalOverrides ?? []);
    if (current.codexAnalysis && preserveAnalysis) semanticOverrides.add("project_description");
    if (!preserveAnalysis) {
      if (!overrides.has("projectId")) identity.projectId = generated.projectId;
      if (!overrides.has("scriptPrefix")) identity.scriptPrefix = generated.scriptPrefix;
      if (!overrides.has("primaryNamespace")) identity.primaryNamespace = generated.primaryNamespace;
      if (!overrides.has("descriptorTags")) identity.descriptorTags = generated.descriptorTags;
    }
    const gitHubRepository = !preserveAnalysis && (!current.gitHubRepository || current.gitHubRepository === oldProjectId) ? generated.projectId : current.gitHubRepository;
    return {
      ...current,
      description,
      identity,
      gitHubRepository,
      folderProfile: preserveAnalysis || overrides.has("folderProfile") ? current.folderProfile : generated.folderProfile,
      codexAnalysis: preserveAnalysis ? current.codexAnalysis : undefined,
      codexAnalysisRecord: preserveAnalysis ? unconfirmedRecord(current.codexAnalysisRecord) : undefined,
      semanticProposalOverrides: Array.from(semanticOverrides),
      draftSaved: true,
    };
  });
  const chooseProjectFolder = () => {
    // Choosing the folder again, even the same one, reads it afresh.
    completedScan.current = null;
    return pickProjectFolder();
  };
  const chooseLauncherFolder = () => pickLauncherFolder();
  const buildCodexEvidence = async (sourceFindings: ScanFinding[]) => Promise.all(modelVisibleFindings(sourceFindings).map(async (finding) => ({
    reference: finding.id,
    path: finding.evidencePath ?? "",
    excerpt: finding.evidenceExcerpt ?? finding.value,
    excerpt_sha256: await sha256Text(finding.evidenceExcerpt ?? finding.value),
    confidence: finding.confidence,
  })));
  const runSemanticAnalysis = async (mode: "new_project_identity" | "existing_project_semantics"): Promise<boolean> => {
    if (state.codexAnalysisRecord) return true;
    const provider = state.aiProvider;
    let accountReady = true;
    let providerAccount = state.aiAccount;
    if (provider === "codex") {
      if (!state.codexAccount?.available) {
        if (isTauriRuntime()) update({ transactionError: "Codex is required for planning." });
        return false;
      }
      if (state.codexAccount.error) {
        update({ transactionError: state.codexAccount.error });
        return false;
      }
      if (state.codexAccount.usage_limited) {
        update({ transactionError: "Codex usage is currently limited. Planning is paused; recovery remains available." });
        return false;
      }
      accountReady = state.codexAccount.authenticated && state.codexAccount.auth_mode === "chatgpt";
      if (!accountReady) {
        update({ transactionError: "Sign in with ChatGPT through Codex before planning the setup." });
        return false;
      }
    } else {
      providerAccount = providerAccount ?? await readAiAccount(provider, state.aiModel, state.aiReasoningEffort, state.aiEndpoint);
      if (!providerAccount?.available) {
        if (isTauriRuntime()) update({ aiAccount: providerAccount, transactionError: `${assistantLabel(provider, state.aiProfiles)} is not connected. Return to the first step and connect it before planning the setup.` });
        return false;
      }
      if (providerAccount.error) {
        update({ aiAccount: providerAccount, transactionError: providerAccount.error });
        return false;
      }
      if (providerAccount.usage_limited) {
        update({ aiAccount: providerAccount, transactionError: `${assistantLabel(provider, state.aiProfiles)} usage is currently limited. Planning is paused; recovery remains available.` });
        return false;
      }
      accountReady = providerAccount.authenticated;
      if (!accountReady) {
        update({ aiAccount: providerAccount, transactionError: `Connect ${assistantLabel(provider, state.aiProfiles)} before planning the setup.` });
        return false;
      }
    }
    const evidence = await buildCodexEvidence(findings);
    if (mode === "existing_project_semantics" && !state.scanContext) {
      update({ transactionError: "The scan results are no longer available. Run the scan again." });
      return false;
    }
    if (mode === "existing_project_semantics" && state.scanContext?.partial) {
      update({ transactionError: "The scan could not check every file. Complete the scan before asking the assistant to review it." });
      return false;
    }
    if (mode === "existing_project_semantics" && evidence.some((item) => !item.path || !item.excerpt)) {
      update({ transactionError: "The scan results are incomplete. Run the scan again before asking the assistant to review them." });
      return false;
    }
    if (mode === "existing_project_semantics" && state.scanContext) {
      const approved = await approveScanEvidence(state.scanContext.projectRoot, state.scanContext.scanId, evidence);
      if (!approved) {
        update({ transactionError: "The edited scan results could not be confirmed. Run the scan again before continuing." });
        return false;
      }
    }
    setSemanticProgressStage("analyzing");
    // Documents the user added are bound by the core's context store, not by
    // the scan approval above, so they follow the approved scan evidence.
    const request: CodexAnalysisRequest = {
      mode,
      brief: analysisBrief(mode, state.description),
      evidence: [...(mode === "existing_project_semantics" ? evidence : []), ...contextEvidence(state)],
      constraints: {
        project_id_pattern: "^[a-z][a-z0-9_]{1,63}$",
        source: { mode: state.sourceMode, selected_ref: state.sourceMode === "latest" ? undefined : state.pinnedRef },
        ...(mode === "new_project_identity" && state.identity.displayName.trim() ? { requested_mod_name: state.identity.displayName.trim() } : {}),
      },
      analysis_purpose: mode === "existing_project_semantics" ? "existing_project_import" : undefined,
      project_root: mode === "existing_project_semantics" ? state.scanContext?.projectRoot : undefined,
      scan_id: mode === "existing_project_semantics" ? state.scanContext?.scanId : undefined,
    };
    const response = provider === "codex"
      ? await runCodexAnalysisResult(request, state.aiModel, state.aiReasoningEffort)
      : await runAiAnalysisResult({
        ...request,
        provider,
        model: state.aiModel,
        reasoning_effort: state.aiReasoningEffort,
        endpoint: state.aiEndpoint,
      });
    setSemanticProgressStage("validating");
    const result = response.value;
    if (!result) {
      const preserved = mode === "existing_project_semantics" ? "Your draft and scan remain unchanged." : "Your draft is unchanged.";
      const detail = response.error && !/unchanged/i.test(response.error) ? `${response.error} ${preserved}` : response.error ?? preserved;
      update({
        transactionError: response.error
          ? `${assistantLabel(provider, state.aiProfiles)} planning could not finish: ${detail}`
          : `${assistantLabel(provider, state.aiProfiles)} analysis could not be completed. ${preserved}`,
      });
      return false;
    }
    const proposal = (key: string) => result.analysis.proposals.find((item) => item.key === key)?.value;
    const displayName = proposal("display_name");
    const projectId = proposal("project_id");
    const description = proposal("project_description");
    const folderProfile = proposal("folder_profile");
    const scriptPrefix = proposal("script_prefix");
    const primaryNamespace = proposal("primary_namespace");
    const descriptorTags = proposal("descriptor_tags");
    const agentsProfile = proposal("agents_profile");
    const localisationConvention = proposal("localisation_convention");
    const documentationConvention = proposal("documentation_convention");
    const generated = deriveGeneratedIdentity(
      typeof displayName === "string" ? displayName : state.identity.displayName,
      typeof description === "string" ? description : state.description,
    );
    setState((current) => ({
      ...current,
      aiAccount: provider === "codex" ? current.aiAccount : providerAccount,
      codexAnalysis: result.analysis,
      codexAnalysisRecord: result.record,
      aiAnsweredBy: result.answered_by,
      identity: {
        ...current.identity,
        displayName: semanticProposalIsOverridden(current, "display_name") ? current.identity.displayName : typeof displayName === "string" ? displayName : current.identity.displayName,
        projectId: current.identityOverrides?.includes("projectId") || semanticProposalIsOverridden(current, "project_id") ? current.identity.projectId : typeof projectId === "string" ? projectId : current.identity.projectId || generated.projectId,
        scriptPrefix: current.identityOverrides?.includes("scriptPrefix") || semanticProposalIsOverridden(current, "script_prefix") ? current.identity.scriptPrefix : typeof scriptPrefix === "string" && scriptPrefix.trim() ? scriptPrefix : current.identity.scriptPrefix || generated.scriptPrefix,
        primaryNamespace: current.identityOverrides?.includes("primaryNamespace") || semanticProposalIsOverridden(current, "primary_namespace") ? current.identity.primaryNamespace : typeof primaryNamespace === "string" && primaryNamespace.trim() ? primaryNamespace : current.identity.primaryNamespace || generated.primaryNamespace,
        descriptorTags: current.identityOverrides?.includes("descriptorTags") || semanticProposalIsOverridden(current, "descriptor_tags") ? current.identity.descriptorTags : Array.isArray(descriptorTags) && descriptorTags.every((item) => typeof item === "string") && descriptorTags.length > 0 ? descriptorTags as string[] : current.identity.descriptorTags?.length ? current.identity.descriptorTags : generated.descriptorTags,
      },
      description: semanticProposalIsOverridden(current, "project_description") ? current.description : typeof description === "string" ? description : current.description,
      folderProfile: current.identityOverrides?.includes("folderProfile") || semanticProposalIsOverridden(current, "folder_profile") ? current.folderProfile : Array.isArray(folderProfile) && folderProfile.every((item) => typeof item === "string") && folderProfile.length > 0 ? folderProfile as string[] : current.folderProfile?.length ? current.folderProfile : generated.folderProfile,
      conventions: {
        agents_profile: semanticProposalIsOverridden(current, "agents_profile") ? current.conventions?.agents_profile ?? DEFAULT_SEMANTIC_CONVENTIONS.agents_profile : typeof agentsProfile === "string" ? agentsProfile : current.conventions?.agents_profile ?? DEFAULT_SEMANTIC_CONVENTIONS.agents_profile,
        localisation_convention: semanticProposalIsOverridden(current, "localisation_convention") ? current.conventions?.localisation_convention ?? DEFAULT_SEMANTIC_CONVENTIONS.localisation_convention : typeof localisationConvention === "string" ? localisationConvention : current.conventions?.localisation_convention ?? DEFAULT_SEMANTIC_CONVENTIONS.localisation_convention,
        documentation_convention: semanticProposalIsOverridden(current, "documentation_convention") ? current.conventions?.documentation_convention ?? DEFAULT_SEMANTIC_CONVENTIONS.documentation_convention : typeof documentationConvention === "string" ? documentationConvention : current.conventions?.documentation_convention ?? DEFAULT_SEMANTIC_CONVENTIONS.documentation_convention,
      },
      semanticComponentRecommendations: result.analysis.component_recommendations,
      contextAnalysisDocumentIds: includedContextDocumentIds(state),
      transactionError: undefined,
      draftSaved: true,
    }));
    return true;
  };
  const prepareMaintenanceReanalysis = async (left: () => boolean = () => false, from: WizardState = state): Promise<boolean> => {
    if (!isTauriRuntime()) {
      update({ transactionError: `${assistantLabel(state.aiProvider, state.aiProfiles)} reanalysis is available in the packaged desktop app.` });
      return false;
    }
    if (!from.identity.projectRoot.trim()) {
      update({ transactionError: "Choose the installed project folder before reanalysis." });
      return false;
    }
    const scanned = await scanProject(
      from.identity.projectRoot,
      undefined,
      undefined,
      from.identity.launcherDescriptorPath,
    );
    if (left()) return false;
    if (!scanned) {
      update({ transactionError: "The installed project could not be scanned. Nothing was changed." });
      return false;
    }
    setFindings(scanned.findings);
    const managed = managedInstallationDetails(scanned.findings);
    const scanWasPartial = scanned.partial || scanned.cancelled;
    const assistant = installedAssistantPatch(scanned.findings, from);
    update({
      ...assistant,
      existingInstallationDetected: managed.present && managed.valid,
      installedComponentIds: managed.componentIds,
      primaryCodingEnvironment: managed.primaryCodingEnvironment,
      additionalCodingEnvironments: managed.additionalCodingEnvironments,
      installedCodingEnvironments: managed.detectedCodingEnvironments,
      maintenanceOptionalSelections: [],
      installedWorkflow3dState: managed.workflow3d,
      installedPortraitState: managed.portraitPipeline?.enabled && managed.portraitPipeline.provider !== "disabled"
        ? managed.portraitPipeline.providerStatus === "ready" ? "ready" : "incomplete"
        : "not_selected",
      installedPortraitProvider: managed.portraitPipeline?.provider,
      meshSelected: managed.workflow3d !== "not_selected" && managed.workflow3d !== "unsupported_platform",
      portraitPipeline: managed.portraitPipeline
        ? { ...from.portraitPipeline, ...managed.portraitPipeline, workflowRepository: state.portraitPipeline.workflowRepository, workflowBranch: state.portraitPipeline.workflowBranch }
        : from.portraitPipeline,
      meshKeyStatus: managed.meshKeyConfigured ? "present" : "missing",
      scanContext: {
        scanId: scanned.scanId,
        projectRoot: scanned.projectRoot,
        completedAt: scanned.completedAt,
        partial: scanned.partial,
        limitsHit: scanned.limitsHit,
      },
      maintenanceEvidenceReady: !scanWasPartial,
      maintenanceCodexAnalysisRecord: undefined,
      codexAnalysis: undefined,
      codexAnalysisRecord: undefined,
      semanticComponentRecommendations: undefined,
      screen: "update",
      transactionError: scanWasPartial
        ? scanned.cancelled
          ? "The scan was cancelled. Run it again before reviewing the project."
          : "The scan could not check every file. Complete the scan before reviewing the project."
        : `Scan results are ready. Review them below, then ask ${assistantLabel(assistant.aiProvider ?? state.aiProvider, state.aiProfiles)} to review the project.`,
    });
    return !scanWasPartial;
  };
  const performMaintenanceReanalysis = async (): Promise<boolean> => {
    const requestKey = maintenanceReviewKey.current;
    if (!state.maintenanceEvidenceReady) return prepareMaintenanceReanalysis();
    if (!state.scanContext) {
      update({ transactionError: "Scan the project again before reviewing it." });
      return false;
    }
    const provider = state.aiProvider ?? "claude_account";
    const providerLabel = assistantLabel(provider, state.aiProfiles);
    let codexAccount = state.codexAccount;
    let aiAccount = state.aiAccount;
    if (provider === "codex") {
      codexAccount = codexAccount ?? await readCodexAccount();
      if (!codexAccount || !codexAccount.available) {
        update({ transactionError: "Codex is required to review the project again." });
        return false;
      }
      if (codexAccount.error) {
        update({ codexAccount, transactionError: codexAccount.error });
        return false;
      }
      if (codexAccount.usage_limited) {
        update({ codexAccount, transactionError: "Codex usage is currently limited. Reanalysis is paused; recovery remains available." });
        return false;
      }
      if (!codexAccount.authenticated || codexAccount.auth_mode !== "chatgpt") {
        update({ codexAccount, transactionError: "Sign in with ChatGPT through Codex before reviewing the project again." });
        return false;
      }
    } else {
      aiAccount = aiAccount ?? await readAiAccount(provider, state.aiModel, state.aiReasoningEffort, state.aiEndpoint);
      if (!aiAccount || !aiAccount.available) {
        update({ aiAccount, transactionError: `${providerLabel} is not connected for reanalysis. Return to the first step and check the connection.` });
        return false;
      }
      if (aiAccount.error) {
        update({ aiAccount, transactionError: aiAccount.error });
        return false;
      }
      if (aiAccount.usage_limited || !aiAccount.authenticated) {
        update({ aiAccount, transactionError: `${providerLabel} is not available for reanalysis. Planning is paused; recovery remains available.` });
        return false;
      }
    }
    const evidence = await buildCodexEvidence(findings);
    if (!evidence.length || evidence.some((item) => !item.path || !item.excerpt)) {
      update({ transactionError: "The scan results are incomplete. Scan the project again before reviewing it." });
      return false;
    }
    const approved = await approveScanEvidence(state.scanContext.projectRoot, state.scanContext.scanId, evidence);
    if (!approved) {
      update({ transactionError: "The edited scan results could not be confirmed. Scan the project again." });
      return false;
    }
    update({ transactionError: `Running ${providerLabel} reanalysis. This can take a few minutes; the installed project stays unchanged.` });
    const request: CodexAnalysisRequest = {
      mode: "existing_project_semantics",
      brief: "Review the installed HOI4 project for semantic changes before a workflow update. Preserve deterministic facts, identify convention or instruction changes, and propose only reviewable values. Do not write files or approve operations.",
      evidence: [...evidence, ...contextEvidence(state)],
      constraints: {
        analysis_purpose: "maintenance_reanalysis",
        update_source: { mode: state.sourceMode, selected_ref: state.sourceMode === "latest" ? undefined : state.pinnedRef },
        project_id_pattern: "^[a-z][a-z0-9_]{1,63}$",
      },
      analysis_purpose: "maintenance_reanalysis",
      project_root: state.scanContext.projectRoot,
      scan_id: state.scanContext.scanId,
    };
    const response = provider === "codex"
      ? await runCodexAnalysisResult(request, state.aiModel, state.aiReasoningEffort)
      : await runAiAnalysisResult({
        ...request,
        provider,
        model: state.aiModel,
        reasoning_effort: state.aiReasoningEffort,
        endpoint: state.aiEndpoint,
      });
    if (requestKey !== maintenanceReviewKey.current) return false;
    const result = response.value;
    if (!result) {
      update({
        transactionError: response.error
          ? `${providerLabel} reanalysis could not finish: ${response.error} The installed project and evidence remain unchanged.`
          : `${providerLabel} reanalysis could not be completed. The installed project and evidence remain unchanged.`,
      });
      return false;
    }
    update({
      codexAccount,
      aiAccount,
      codexAnalysis: result.analysis,
      codexAnalysisRecord: result.record,
      aiAnsweredBy: result.answered_by,
      ...emptyFieldsFromAnalysis(state, result.analysis),
      conventions: conventionsFromAnalysis(result.analysis, state.conventions, new Set(state.semanticProposalOverrides ?? [])),
      semanticComponentRecommendations: result.analysis.component_recommendations,
      maintenanceCodexAnalysisRecord: result.record,
      contextAnalysisDocumentIds: includedContextDocumentIds(state),
      transactionError: `Review and confirm the ${providerLabel} reanalysis before creating the update plan.`,
      screen: "update",
    });
    return true;
  };
  const runMaintenanceReanalysis = async (): Promise<boolean> => {
    if (maintenanceAnalysisBusy.current || maintenancePending) return false;
    maintenanceAnalysisBusy.current = true;
    setMaintenancePending(true);
    try {
      return await performMaintenanceReanalysis();
    } finally {
      maintenanceAnalysisBusy.current = false;
      setMaintenancePending(false);
    }
  };
  const confirmAnalysis = async (): Promise<boolean> => {
    if (!state.codexAnalysis || !state.codexAnalysisRecord) {
      update({ transactionError: `The ${assistantLabel(state.aiProvider, state.aiProfiles)} suggestions are no longer available. Go back and run the analysis again; your entries are kept.` });
      return false;
    }
    const confirmedFields = state.codexAnalysis.proposals.map((proposal) => proposal.key);
    const record = await confirmCodexAnalysis(state.codexAnalysisRecord, confirmedFields, buildAnalysisConfirmationValues(state));
    if (!record) {
      update({ transactionError: `${assistantLabel(state.aiProvider, state.aiProfiles)} suggestions could not be confirmed.` });
      return false;
    }
    update({
      codexAnalysisRecord: record,
      maintenanceCodexAnalysisRecord: state.maintenanceCodexAnalysisRecord ? record : state.maintenanceCodexAnalysisRecord,
      transactionError: undefined,
    });
    return true;
  };
  const applyReviewedPlan = async (plan: InstallationPlan) => {
    const pendingTransaction = state.identity.projectRoot.trim()
      ? await findInterruptedTransaction(state.identity.projectRoot)
      : null;
    if (pendingTransaction) {
      update({
        transaction: pendingTransaction,
        recoveryChoice: preferredRecoveryChoice(pendingTransaction),
        transactionError: "Finish recovering the previous setup before starting another installation.",
        screen: "recovery",
      });
      return;
    }
    if (plan.conflicts.some((conflict) => !conflict.selected)) {
      update({ plan, screen: "conflict", transactionError: undefined });
      return;
    }
    const originScreen = state.screen;
    const runStartedAt = Date.now();
    setInstallationPending(true);
    update({ screen: "install", transaction: undefined, installProgress: 2, installStage: "Starting setup", transactionError: undefined });
    try {
      // Missing programs come first, before anything in the mod changes. A quick click can come before the review
      // has looked for them, so the look is finished here.
      const requirements = isTauriRuntime() && state.setupRequirements?.planId !== plan.plan_id
        ? { planId: plan.plan_id, items: await checkInstallationRequirements(plan.plan_id) }
        : state.setupRequirements;
      const checked = { ...state, plan, setupRequirements: requirements };
      if (missingSetupRequirements(checked).some((item) => item.id === "git.project" || item.id === "node.hoi4_agent_tools")) {
        update({ screen: originScreen, installProgress: 0, setupRequirements: requirements });
        return;
      }
      if (setupInstalls(checked).length) {
        const problem = await installMissingTools(plan.plan_id, (line) => update({ installStage: line }));
        // What is on the computer has changed, so the review looks again.
        update({ setupRequirements: undefined, programInstallFailed: Boolean(problem) });
        if (problem) {
          update({ screen: originScreen, installProgress: 0, transactionError: problem });
          return;
        }
        update({ installStage: "Starting setup" });
      }
      if (!(await approveInstallation(plan.plan_id))) {
        update({ screen: originScreen, installProgress: 0, transactionError: "Setup could not start. Prepare the changes again." });
        return;
      }
      setActiveTransactionId(plan.plan_id);
      const installation = await applyInstallationResult(plan.plan_id, state.identity.projectRoot);
      const journal = installation.value;
      if (!journal) {
        recordSetupRun(state.maintenanceMode, "failed", state.primaryCodingEnvironment, runStartedAt);
        const interrupted = await findInterruptedTransaction(state.identity.projectRoot);
        if (interrupted) {
          update({
            transaction: interrupted,
            recoveryChoice: preferredRecoveryChoice(interrupted),
            transactionError: "Setup stopped. Choose the available recovery action before trying again.",
            screen: "recovery",
          });
        } else {
          update({ screen: originScreen, installProgress: 0, transactionError: installation.error ? `Installation could not start: ${safeRecoveryFailureMessage(installation.error)}` : "Installation could not start. Prepare the changes again." });
        }
        return;
      }
      // The installed package ships a command that prepares its own tools
      // (Python packages, game folder, agent files). It runs once the files are
      // in place; a problem is shown on the Ready screen, never here.
      if ((plan.external_actions ?? []).some((action) => action.id === "external.agent_setup.run")) {
        update({ installStage: "Preparing the development tools" });
        await runAgentSetupResult(plan.plan_id, state.identity.projectRoot);
      }
      let acceleratorMessage: string | undefined;
      if (state.acceleratorSelected && !state.maintenanceMode) {
        update({ installStage: "Installing the engine accelerator" });
        const accelerator = await placed(acceleratorStatus, acceleratorInstall);
        acceleratorMessage = accelerator.value ? await placedMessage(`HOI4 Engine Accelerator ${accelerator.value}`, acceleratorStatus, " Switch it off under Update and repair, Add or remove parts, before you play with others.") : `The accelerator was not installed: ${accelerator.error ?? "unknown error"}. The rest of the setup is done.`;
      }
      let extenderMessage: string | undefined;
      if (extenderWanted(state) && currentUiPlatform() === "windows" && state.maintenanceMode !== "remove") {
        update({ installStage: "Installing the script extender" });
        const extender = await placed(extenderStatus, extenderInstall);
        extenderMessage = extender.value ? await placedMessage(`HOI4 Script Extender ${extender.value}`, extenderStatus, " You can remove it under Update and repair, Add or remove parts.") : `The script extender was not installed: ${extender.error ?? "unknown error"}. The rest of the setup is done.`;
      }
      const maintenance = state.maintenanceMode !== undefined;
      recordSetupRun(state.maintenanceMode, "worked", state.primaryCodingEnvironment, runStartedAt);
      const removalSummary = state.maintenanceMode === "remove"
        ? {
          removed: plan.operations.filter((operation) => operation.action === "delete_managed").length,
          ...keptOnRemoval(plan.operations),
        }
        : undefined;
      update({
        removalSummary,
        maintenanceResult: maintenance && state.maintenanceMode ? maintenanceResultFor(state.maintenanceMode, plan) : undefined,
        plan: maintenance ? undefined : plan,
        maintenanceMode: maintenance ? undefined : state.maintenanceMode,
        maintenanceCodexAnalysisRecord: maintenance ? undefined : state.maintenanceCodexAnalysisRecord,
        maintenanceEvidenceReady: maintenance ? undefined : state.maintenanceEvidenceReady,
        codexAnalysis: maintenance ? undefined : state.codexAnalysis,
        codexAnalysisRecord: maintenance ? undefined : state.codexAnalysisRecord,
        transaction: journal,
        transactionError: undefined,
        acceleratorMessage,
        extenderMessage,
        acceleratorSelected: undefined,
        extenderSelected: undefined,
        readiness: maintenance ? null : state.readiness,
        installProgress: 100,
        installStage: journal.last_checkpoint,
        screen: maintenance ? "ready" : "install",
      });
    } finally {
      setActiveTransactionId(undefined);
      setInstallationPending(false);
    }
  };
  // The tools the prepared plan's setup checks run are looked up while nothing
  // has been written. Clearing the result (Check again) looks them up again.
  const requirementsPlanId = state.plan?.plan_id;
  useEffect(() => {
    if (state.screen !== "dry-run" || !requirementsPlanId || state.setupRequirements?.planId === requirementsPlanId || !isTauriRuntime()) return;
    let active = true;
    void checkInstallationRequirements(requirementsPlanId).then((items) => {
      if (active) setState((current) => ({ ...current, setupRequirements: { planId: requirementsPlanId, items } }));
    });
    return () => { active = false; };
  }, [state.screen, requirementsPlanId, state.setupRequirements?.planId]);
  // Arriving at the dry run starts preparing the plan once per visit, so the
  // review shows real changes without an extra click. A failure leaves the
  // manual Prepare changes action for retry instead of looping.
  const autoPreparedDryRun = useRef(false);
  useEffect(() => {
    if (state.screen !== "dry-run") {
      autoPreparedDryRun.current = false;
      return;
    }
    if (autoPreparedDryRun.current || state.plan || planPreparationPending || !isTauriRuntime()) return;
    autoPreparedDryRun.current = true;
    void prepareSetupPlan();
  }, [state.screen, state.plan, planPreparationPending]);
  // Once everything is installed Setup goes on to the checks by itself. There is nothing to decide here.
  useEffect(() => {
    if (state.screen !== "install" || state.installProgress < 100 || installationPending) return;
    update({ screen: "ready", removalSummary: undefined });
  }, [state.screen, state.installProgress, installationPending]);
  // Counts the reviews started. An answer for one that was left is ignored, and its plan with it.
  const preparation = useRef(0);
  const prepareSetupPlan = async () => {
    if (planPreparationPending) return;
    const mine = ++preparation.current;
    const startedAt = Date.now();
    setPlanPreparationStartedAt(startedAt);
    setPlanPreparationNow(startedAt);
    setPlanPreparationPending(true);
    update({ transactionError: undefined });
    try {
      const result = await buildInstallationPlanResult({ ...state, conflictChoice: undefined });
      if (mine !== preparation.current) return;
      const plan = result.value;
      if (!plan) {
        update({ transactionError: result.error ?? "The installation plan is unavailable. Nothing was changed." });
        return;
      }
      update({ plan, conflictChoice: undefined, transactionError: undefined, screen: plan.conflicts.some((conflict) => !conflict.selected) ? "conflict" : "dry-run" });
    } catch {
      if (mine === preparation.current) update({ transactionError: "Preparing the installation stopped unexpectedly. Nothing was changed; try again." });
    } finally {
      if (mine === preparation.current) setPlanPreparationPending(false);
    }
  };
  const startMaintenance = async (mode: "update" | "repair" | "reinstall" | "remove") => {
    if (maintenancePending) return;
    const mine = ++preparation.current;
    const left = () => mine !== preparation.current;
    setMaintenancePending(true);
    update({ transactionError: "Preparing the review…" });
    try {
    if (mode === "update" && !state.maintenanceCodexAnalysisRecord?.confirmed_fields.length) {
      if (!state.maintenanceEvidenceReady) {
        await prepareMaintenanceReanalysis(left);
      } else if (!state.maintenanceCodexAnalysisRecord) {
        update({ transactionError: `Run ${assistantLabel(state.aiProvider, state.aiProfiles)} reanalysis and confirm its proposals before checking for updates.` });
      } else {
        update({ transactionError: `Confirm the ${assistantLabel(state.aiProvider, state.aiProfiles)} reanalysis before checking for updates.` });
      }
      return;
    }
    let planningState = state;
    if (mode !== "update" && isTauriRuntime()) {
      const scanned = await scanProject(state.identity.projectRoot, undefined, undefined, state.identity.launcherDescriptorPath);
      if (left()) return;
      if (!scanned || scanned.partial || scanned.cancelled) {
        update({ transactionError: "The project could not be fully scanned. Nothing was changed; try the review again." });
        return;
      }
      setFindings(scanned.findings);
      const managed = managedInstallationDetails(scanned.findings);
      const scannedState: Partial<WizardState> = {
        scanContext: { scanId: scanned.scanId, projectRoot: scanned.projectRoot, completedAt: scanned.completedAt, partial: false, limitsHit: scanned.limitsHit },
        existingInstallationDetected: managed.present && managed.valid,
        installedComponentIds: managed.componentIds,
        installedCodingEnvironments: managed.detectedCodingEnvironments,
        installedWorkflow3dState: managed.workflow3d,
        installedSuperEventsState: managed.superEvents,
        installedPortraitState: managed.portraitPipeline?.enabled && managed.portraitPipeline.provider !== "disabled"
          ? managed.portraitPipeline.providerStatus === "ready" ? "ready" : "incomplete"
          : "not_selected",
        installedPortraitProvider: managed.portraitPipeline?.provider,
        // The wizard's default live-testing provider is not what was installed;
        // sending it would make a repair add a workflow nobody chose.
        liveTesting: managed.liveTesting ?? state.liveTesting,
        // The new scan replaces the one an earlier update review was bound to, and the core refuses that review
        // from now on. So it is dropped here, and Update starts with a fresh one.
        maintenanceEvidenceReady: false, maintenanceCodexAnalysisRecord: undefined,
        codexAnalysis: undefined, codexAnalysisRecord: undefined,
      };
      planningState = { ...state, ...scannedState };
      update(scannedState);
    }
    const addOptionalComponents = planningState.existingInstallationDetected === true
      && (mode === "repair" || mode === "update")
      ? [
        ...dynamicMaintenanceOptionalComponentIds(planningState),
        ...(planningState.meshSelected && planningState.installedWorkflow3dState === "not_selected" ? ["workflow.3d"] : []),
        ...(planningState.superEventsSelected && planningState.installedSuperEventsState === "not_selected" ? ["workflow.super_events"] : []),
        ...(planningState.portraitPipeline.enabled && planningState.portraitPipeline.provider !== "disabled" && (planningState.installedPortraitState === "not_selected" || planningState.installedPortraitProvider !== planningState.portraitPipeline.provider)
          ? portraitComponentIdsFor(planningState.portraitPipeline.provider)
          : []),
      ]
      : [];
    const planResult = await buildMaintenancePlanResult(mode, planningState.identity.projectRoot, confirmedRecord(planningState.maintenanceCodexAnalysisRecord), addOptionalComponents, planningState.portraitPipeline, planningState.primaryCodingEnvironment, planningState.additionalCodingEnvironments, planningState.codexAnalysis ? buildAnalysisConfirmationValues(planningState) : undefined, planningState.imageGeneration, planningState.liveTesting, mode === "update" ? { mode: planningState.sourceMode, selected_ref: planningState.sourceMode === "latest" ? undefined : planningState.pinnedRef } : undefined, addOptionalComponents.includes("workflow.3d") ? planningState.meshMotionLibrary !== false : undefined, addOptionalComponents.includes("workflow.3d") ? effectiveTripoRoute(planningState) : planningState.meshSelected ? planningState.tripoRoute : undefined, mode === "remove" ? undefined : planningState.reportToolFaults);
    if (left()) return;
    const plan = planResult.value;
    if (!plan) {
      update({ transactionError: planResult.error ? `The maintenance plan is unavailable: ${planResult.error}` : "The maintenance plan is unavailable. Nothing was changed." });
      return;
    }
    update({ plan, maintenanceMode: mode, removalSummary: undefined, maintenanceResult: undefined, transactionError: undefined, screen: maintenanceReviewScreen(plan) });
    } finally {
      if (!left()) setMaintenancePending(false);
    }
  };
  const chooseConflict = async (choice: ConflictChoice) => {
    const plan = state.plan;
    const conflict = plan?.conflicts.find((candidate) => !candidate.selected);
    if (!plan || !conflict) {
      update({ conflictChoice: choice });
      return;
    }
    const updatedPlan = await resolveInstallationConflict(plan.plan_id, conflict.path, choice);
    if (!updatedPlan) {
      update({ transactionError: "That conflict choice could not be applied. No files were changed." });
      return;
    }
    update({ plan: updatedPlan, conflictChoice: choice, transactionError: undefined });
  };
  const handleRecovery = async () => {
    if (recoveryPending) return;
    const transaction = state.transaction;
    if (!transaction) {
      update({ transactionError: "There is no interrupted setup for this project." });
      return;
    }
    setRecoveryPending(true);
    update({ transactionError: undefined });
    try {
    const transactionId = transaction.transaction_id;
    if (state.recoveryChoice === "resume") {
      if (!transaction.recovery.resume_allowed) {
        update({ transactionError: "This setup cannot continue. Choose Undo changes or inspect the project." });
        return;
      }
      const resumed = await resumeInstallation(state.identity.projectRoot, transactionId);
      if (!resumed) {
        const refreshed = await findInterruptedTransaction(state.identity.projectRoot);
        update(refreshed ? {
          transaction: refreshed,
          recoveryChoice: preferredRecoveryChoice(refreshed),
          transactionError: refreshed.recovery.rollback_allowed
            ? "Some files had already changed, so this setup must be undone before trying again."
            : "Setup could not continue. Choose another available recovery action.",
        } : { transactionError: "Setup could not continue. Review the project or choose Undo changes." });
        return;
      }
      update({ transaction: resumed, transactionError: undefined, installProgress: 100, installStage: resumed.last_checkpoint, screen: "install" });
      return;
    }
    if (state.recoveryChoice === "rollback") {
      if (!transaction.recovery.rollback_allowed) {
        update({ transactionError: "Undo changes is not available for this setup state." });
        return;
      }
      const result = await rollbackInstallationResult(state.identity.projectRoot, transactionId);
      if (!result.value) {
        const refreshed = await findInterruptedTransaction(state.identity.projectRoot);
        update({
          ...(refreshed ? { transaction: refreshed, recoveryChoice: preferredRecoveryChoice(refreshed) } : {}),
          transactionError: result.error
            ? `Undo could not continue: ${safeRecoveryFailureMessage(result.error)}`
            : "Undo changes was refused because the project needs review.",
        });
        return;
      }
      update(state.plan ? {
        transaction: result.value,
        plan: undefined,
        transactionError: (result.value.operations ?? []).some((operation) => operation.resolution === "kept_by_undo") ? undoneSentence(result.value) : undefined,
        readiness: null,
        installProgress: 0,
        screen: "dry-run",
      } : {
        transaction: result.value,
        transactionError: `${undoneSentence(result.value)} ${transaction.error?.message ? recoveryNextStep(transaction.error.message, false, undefined, false).replace(/^Choose an option below, then /, "To continue, ") : "You can start again."}`,
        readiness: null,
        recoveryEntry: false,
        screen: "welcome",
      });
      return;
    }
    if (!transaction.recovery.discard_staging_allowed) {
      update({ transactionError: "Prepared files cannot be discarded after project changes have started." });
      return;
    }
    const discarded = await discardInstallationStaging(state.identity.projectRoot, transactionId);
    if (!discarded) {
      update({ transactionError: "The prepared files could not be discarded." });
      return;
    }
    update({ transaction: discarded, transactionError: undefined, screen: state.maintenanceMode ? "update" : "dry-run" });
    } finally {
      setRecoveryPending(false);
    }
  };
  const goNext = async () => {
    if (state.screen === "recovery") {
      await handleRecovery();
      return;
    }
    if (state.screen === "welcome" && !state.recoveryEntry && isTauriRuntime() && !providerReady(state)) {
      update({ transactionError: `${providerConnectAction(state)} before starting setup. Recovery remains available.` });
      return;
    }
    if (state.screen === "description" && state.mode === "new" && !state.codexAnalysisRecord) {
      if (!isTauriRuntime()) {
        update({ screen: nextScreen(state) });
        return;
      }
      if (semanticAnalysisPending) return;
      setSemanticProgressStage("preparing");
      setSemanticProgressStartedAt(Date.now());
      setSemanticAnalysisPending(true);
      update({ transactionError: undefined });
      try {
        const handled = await runSemanticAnalysis("new_project_identity");
        if (handled) {
          update({ screen: "identity" });
          return;
        }
      } catch {
        update({ transactionError: `${assistantLabel(state.aiProvider, state.aiProfiles)} planning stopped unexpectedly. Your description is still saved; try again.` });
      } finally {
        setSemanticAnalysisPending(false);
      }
      return;
    }
    if (state.screen === "identity" && state.mode === "existing" && !state.identity.projectRoot.trim()) {
      update({ transactionError: "Choose an accessible project folder before scanning." });
      return;
    }
    if (state.screen === "scan" && !scanComplete) {
      update({ transactionError: scanError ?? "Wait for the scan to finish before continuing." });
      return;
    }
    if (state.screen === "findings" && state.mode === "existing" && !state.codexAnalysisRecord) {
      if (!isTauriRuntime()) {
        update({ screen: nextScreen(state) });
        return;
      }
      // Keep the review action visibly busy while the provider request is in
      // flight. This also blocks duplicate submissions through canAdvance.
      if (semanticAnalysisPending) return;
      setSemanticProgressStage("analyzing");
      setSemanticProgressStartedAt(Date.now());
      setSemanticAnalysisPending(true);
      update({ transactionError: undefined });
      try {
        const handled = await runSemanticAnalysis("existing_project_semantics");
        if (handled) return;
      } catch {
        update({ transactionError: `${assistantLabel(state.aiProvider, state.aiProfiles)} review stopped unexpectedly. Your scan is still saved; try again.` });
      } finally {
        setSemanticAnalysisPending(false);
      }
      if (isTauriRuntime()) return;
    }
    if (state.screen === "identity" && state.mode === "new" && !state.recoveryEntry
      && isTauriRuntime() && state.codexAnalysis && !analysisConfirmed(state)) {
      if (!await confirmAnalysis()) return;
      update({ screen: nextScreen(state), installProgress: state.installProgress });
      return;
    }
    if ((state.screen === "identity" && state.mode === "new")
      || (state.screen === "findings" && state.mode === "existing")) {
      if (isTauriRuntime() && !state.codexAnalysisRecord?.confirmed_fields.length) {
        update({ transactionError: `Review and confirm the ${assistantLabel(state.aiProvider, state.aiProfiles)} proposals before continuing.` });
        return;
      }
    }
    if (state.screen === "findings" && isTauriRuntime() && !state.codexAnalysisRecord) {
      update({ transactionError: `Review and confirm the ${assistantLabel(state.aiProvider, state.aiProfiles)} proposals before continuing.` });
      return;
    }
    if ((state.screen === "components" || state.screen === "environments") && isTauriRuntime() && !state.codexAnalysisRecord) {
      update({
        screen: state.mode === "existing" ? "findings" : "description",
        transactionError: "The source version changed. Run and confirm analysis for that exact source before choosing components.",
      });
      return;
    }
    if (state.screen === "dry-run") {
      const plan = state.plan ?? (state.conflictChoice ? await buildInstallationPlan(state) : null);
      if (!plan) {
        update({ transactionError: "Review the plan or resolve conflicts before installation." });
        return;
      }
      await applyReviewedPlan(plan);
      return;
    }
    if (state.screen === "update" && state.plan && manageReviewReady(state)) {
      await applyReviewedPlan(state.plan);
      return;
    }
    if (state.screen === "update") {
      // The footer primary runs the open task, so there is one action per screen.
      const mode = maintenanceTaskStart(state);
      if (mode) await startMaintenance(mode);
      return;
    }
    if (state.screen === "conflict") {
      if (!state.plan || state.plan.conflicts.some((conflict) => !conflict.selected)) return;
      if (state.maintenanceMode) {
        await applyReviewedPlan(state.plan);
      } else {
        update({ screen: "dry-run" });
      }
      return;
    }
    if (state.screen === "workflows" && isTauriRuntime()) {
      // Continuing past the box is the confirmation: only now is the answer saved.
      await confirmUsageConsent(state.shareUsageData);
    }
    if (state.screen === "ready") {
      update({ finished: true, transactionError: undefined });
      return;
    }
    update({ screen: nextScreen(state), installProgress: state.installProgress });
  };
  // Back from an open Manage task returns to the task list, the way it came.
  const goBack = () => {
    // Leaving a review that is still being prepared drops it.
    const preparing = maintenancePending || planPreparationPending;
    if (preparing) {
      preparation.current += 1;
      setMaintenancePending(false);
      setPlanPreparationPending(false);
    }
    const cleared = preparing ? { transactionError: undefined } : {};
    if (state.screen === "update" && !state.plan && maintenanceTaskOf(state) !== "pick") update({ maintenanceTask: "pick", transactionError: undefined });
    else if (state.maintenanceMode && (state.screen === "dry-run" || state.screen === "conflict")) update({ screen: "update", plan: undefined, maintenanceMode: undefined, conflictChoice: undefined, transactionError: undefined });
    else update({ screen: previousScreen(state), ...cleared });
  };
  // Forward navigation: the later screens already visited whose inputs are unchanged reopen from the rail or Return to.
  const keptScanReady = completedScan.current?.root === state.identity.projectRoot && findings.length > 0;
  const navigationBusy = semanticAnalysisPending || planPreparationPending || installationPending || recoveryPending || maintenancePending;
  const reachAhead = navigationBusy ? [] : forwardReach(state, (screen) => screenPassable(state, screen, {
    scanComplete: screen === state.screen && screen === "scan" ? scanComplete && !scanPartial && !scanError : keptScanReady,
    findings,
  }));
  const railLock = installationPending ? "Locked while the install runs, so nothing interrupts it."
    : maintenancePending ? "Locked while the change runs, so nothing interrupts it."
      : recoveryPending ? "Locked while recovery runs, so nothing interrupts it."
        : planPreparationPending ? "Locked while the changes are prepared."
          : semanticAnalysisPending ? "Locked while the setup assistant works."
            : undefined;
  const railSteps = railStepStates(state, reachAhead, railLock);
  const railPageList = railPagesOf(state, reachAhead, Boolean(railLock));
  const jumpTo = async (target: ScreenId) => {
    // A step change never interrupts a running install, change or assistant request.
    if (navigationBusy) return;
    const path = setupPath(state);
    // Leaving the usage box forward is its confirmation, as with Next.
    if (state.screen === "workflows" && isTauriRuntime() && path.indexOf(target) > path.indexOf("workflows")) await confirmUsageConsent(state.shareUsageData);
    update({ screen: target, transactionError: undefined });
  };
  const furthest = reachAhead[reachAhead.length - 1];
  // Next already goes one screen on; Return to is offered when the furthest screen is further than that, in another step.
  const returnTarget = furthest && furthest !== nextScreen(state) && SCREEN_PHASE[furthest] !== SCREEN_PHASE[state.screen] ? furthest : undefined;
  const returnLabel = returnTarget ? navigationSteps(state).items.find((item) => item.id === SCREEN_PHASE[returnTarget])?.label : undefined;
  const currentSignature = FORWARD_SCREENS.has(state.screen) ? forwardSignature(state.screen, state) : "";
  useEffect(() => {
    // The open screen is recorded with what it was built from, so it can be reopened later while that holds.
    if (!currentSignature || setupPath(state).indexOf(state.screen) < 0) return;
    setState((current) => current.screen !== state.screen || current.visitedScreens?.[current.screen] === currentSignature
      ? current
      : { ...current, visitedScreens: { ...current.visitedScreens, [current.screen]: currentSignature } });
  }, [state.screen, currentSignature]);
  // Enter continues, Alt+Left/Right (Cmd+[ and Cmd+] on a Mac) go back and forward to a step already visited.
  useWizardKeys(!helpOpen, () => {
    const target = reachAhead[0];
    if (!target || navigationBusy) return false;
    void jumpTo(target);
    return true;
  });
  // Closing the window while files are being written asks for a second close first.
  const closeWarning = useCloseGuard(installationPending || maintenancePending || recoveryPending);
  const cancelActiveScan = async () => {
    if (!scanRequestId || scanComplete || scanCancellationRequested) return;
    setScanCancellationRequested(true);
    const result = await cancelScan(scanRequestId);
    if (result.value === null && result.error && !/no longer running/i.test(result.error)) {
      setScanCancellationRequested(false);
      setScanError(`The scan could not be cancelled: ${result.error}`);
    }
  };
  const openMaintenance = async (screen: "update" | "conflict" | "recovery") => {
    const transaction = screen === "recovery" && state.identity.projectRoot.trim()
      ? await findInterruptedTransaction(state.identity.projectRoot)
      : undefined;
    // Maintenance starts from a scanned project, so its name comes from the
    // descriptor the scan read rather than the new-project default.
    const scannedName = findings.find((finding) => finding.id === "descriptor.name")?.value?.trim();
    update({
      ...(scannedName ? { identity: { ...state.identity, displayName: scannedName } } : {}),
      screen,
      maintenanceTask: "pick",
      maintenanceResult: undefined,
      removalSummary: undefined,
      ...(screen === "update" ? { sourceMode: "latest" as const, pinnedRef: "", manifestPreview: undefined } : {}),
      transaction: screen === "recovery" ? transaction ?? undefined : state.transaction,
      recoveryFromOverview: screen === "recovery" && state.screen === "update",
      recoveryChoice: transaction ? preferredRecoveryChoice(transaction) : state.recoveryChoice,
      plan: undefined,
      maintenanceMode: undefined,
      maintenanceCodexAnalysisRecord: undefined,
      maintenanceEvidenceReady: undefined,
      transactionError: screen === "recovery" && !transaction ? "There is no interrupted setup for this project." : undefined,
    });
  };

  // Home. A new mod or an import keeps a half filled start of the same kind; anything else starts clean.
  const startFromHome = (mode: "new" | "existing") => {
    const unused = !state.recoveryEntry && !state.maintenanceMode && !state.maintenanceResult && !state.removalSummary && !state.existingInstallationDetected && !state.transaction && state.installProgress === 0;
    if (unused && state.mode === mode) { update({ screen: "welcome", transactionError: undefined }); return; }
    setFindings([]);
    completedScan.current = null;
    update({ ...(unused ? clearedContext(state) : { ...initialState, ...keptAcrossMods(state) }), screen: "welcome", mode, recoveryEntry: false, identity: { ...DEFAULT_IDENTITY }, transaction: undefined, transactionError: undefined, projectPathsOverridden: false, projectPathStatus: mode === "new" ? "resolving" : "manual" });
  };
  const knownModState = (project: KnownProject): WizardState => ({ ...initialState, ...keptAcrossMods(state), mode: "existing", projectPathsOverridden: true, projectPathStatus: "manual", identity: { ...DEFAULT_IDENTITY, displayName: project.name, projectRoot: project.project_root } });
  const continueKnownMod = async (project: KnownProject) => {
    const next = knownModState(project);
    const transaction = await findInterruptedTransaction(project.project_root);
    if (!transaction) return "The unfinished setup was not found. Manage the mod to check it.";
    setFindings([]);
    completedScan.current = null;
    setState({ ...next, screen: "recovery", transaction, recoveryChoice: preferredRecoveryChoice(transaction) });
    return undefined;
  };
  const manageKnownMod = async (project: KnownProject, task: "pick" | "update") => {
    const next = { ...knownModState(project), screen: "home" as const, maintenanceTask: task };
    completedScan.current = null;
    setState(next);
    if (!await prepareMaintenanceReanalysis(() => false, next)) return "The mod folder could not be read. Nothing was changed.";
    void rememberProjectUse(project.project_root);
    return undefined;
  };
  // A finished install counts as the mod's latest use.
  useEffect(() => {
    if (state.screen === "ready" && !state.removalSummary && state.identity.projectRoot && isTauriRuntime()) void rememberProjectUse(state.identity.projectRoot);
  }, [state.screen]);

  const recoveryStage = state.screen === "recovery" && state.transaction
    ? recoveryStagePosition(state.transaction)
    : undefined;
  const resultHeading = state.screen === "ready" && state.maintenanceResult && !state.removalSummary ? maintenanceResultHeading(state.maintenanceResult, state.identity.displayName) : undefined;
  // A chosen part that could not be installed is said in the title, never only in the details.
  const missingPartCount = state.readiness?.coreReady ? partsNotInstalled(state.readiness).length : 0;
  // "Done" is said only once the checks that follow the change have passed.
  const maintenanceResultCopy = resultHeading && { ...resultHeading, status: !state.readiness ? { label: "Checking…", tone: "info" as const } : state.readiness.coreReady && !missingPartCount ? resultHeading.status : { label: "Needs review", tone: "review" as const } };
  const copy = maintenanceResultCopy
    ? maintenanceResultCopy
    // A stopped or finished scan no longer says Scanning.
    : state.screen === "scan" && (scanError || scanComplete)
    ? { ...screenCopy.scan, title: scanError ? /cancelled/i.test(scanError) ? "The scan was cancelled" : "The scan stopped" : scanPartial ? "Scan incomplete" : "Scan complete", supporting: scanError ? "Your folder was not changed." : "The mod's setup files were checked.", status: scanError ? undefined : { label: scanPartial ? "Partial" : "Scanned", tone: scanPartial ? "review" as const : "pass" as const } }
    : state.screen === "findings" && findings.length === 0
    ? { title: "Nothing to review", supporting: "The scan found no mod files in this folder." }
    : state.screen === "ready" && state.removalSummary
    ? {
      title: "Components removed",
      supporting: `${state.identity.displayName || "The project"} no longer has the app-managed setup.`,
      status: { label: "Removed", tone: "pass" as const },
    }
    : state.screen === "ready"
    ? {
      // Each line says something new: the rail and the eyebrow name the step (Ready), the title says setup is done,
      // the line under it gives the check result, and the hero names the next action. No heading repeats "ready".
      // Setup is not called complete while its checks still run.
      title: state.readiness ? missingPartCount ? `Setup finished, but ${missingPartCount === 1 ? "one part is" : `${missingPartCount} parts are`} missing` : "Setup complete" : "Checking your setup",
      supporting: state.readiness ? missingPartCount ? "Everything else is ready." : state.readiness.coreReady ? "Every required check passed." : "Some checks need your attention." : "This can take a minute or two.",
      status: state.readiness?.coreReady ? undefined : state.readiness ? { label: "Needs review", tone: "review" as const } : undefined,
    }
    : state.screen === "recovery" && state.transaction
      ? {
        title: state.transaction.error?.message ? "Setup stopped" : "Installation was interrupted",
        supporting: recoveryPathMismatch(state.transaction.error?.message) ? "Discard the prepared files, then set up again with the right project folder." : state.transaction.recovery.project_apply_started
          ? "Undo the partial setup before installing again."
          : state.transaction.recovery.resume_allowed
            ? "Continue where setup stopped."
            : "Clear the prepared files before installing again.",
        status: recoveryStage
          ? {
            label: "Interrupted",
            tone: "review" as const,
          }
          : undefined,
      }
      : state.maintenanceMode && state.screen === "dry-run"
        ? state.maintenanceMode !== "remove" && state.plan && state.plan.operations.length === 0
          ? { title: "Your setup is up to date", supporting: "Nothing changes in this review." }
          : { title: MAINTENANCE_REVIEW[state.maintenanceMode].title, supporting: MAINTENANCE_REVIEW[state.maintenanceMode].supporting }
        : state.maintenanceMode && state.screen === "install"
          ? { title: MAINTENANCE_REVIEW[state.maintenanceMode].working, supporting: "Applying the reviewed changes." }
      : state.screen === "identity" && state.mode === "existing" && !state.recoveryEntry
        ? { title: "Choose the mod folder", supporting: "Pick the mod to set up. Nothing in it changes until you review the plan." }
        : state.screen === "identity" && state.recoveryEntry
          ? { title: "Choose an installed project", supporting: "Pick a mod this app has set up to check, repair or update it." }
          : state.screen === "update" && maintenanceTaskOf(state) === "update" && !state.plan
            ? { title: "Update your setup", supporting: "Get the newest workflow files. Your own changes are reviewed first." }
            : state.screen === "update" && maintenanceTaskOf(state) === "parts"
              ? { title: "Change parts", supporting: "Choose the coding clients and workflows this mod should have." }
              : screenCopy[state.screen];
  // Installing restarts the app, so it waits while a step that writes files runs.
  const appWorkRunning = installationPending || maintenancePending || recoveryPending || planPreparationPending || semanticAnalysisPending;
  const appUpdateMessage = appUpdateState === "error"
    ? "Update failed. Try again."
    : appUpdateState === "installing"
      ? `Installing version ${appUpdate?.availableVersion}. The app restarts when it is done…`
      : appWorkRunning
        ? `Version ${appUpdate?.availableVersion} is available. Update after the current step finishes.`
        : `Version ${appUpdate?.availableVersion} is available.`;
  // Leaving a running step would let it move the screen again later, so Home waits for it.
  const homeLock = installationPending || maintenancePending || recoveryPending || planPreparationPending || semanticAnalysisPending ? "Available when the current step finishes." : undefined;
  return (
    <div className="app-shell">
      <header className="titlebar">
        <img className="brand-mark" src={appIcon} width={32} height={32} alt="" aria-hidden="true" />
        <span className="brand-name">HOI4 Agentic Setup</span>
        <span className="brand-version">{`Version ${appVersion}`}</span>
        {appUpdate && appUpdateState !== "later" && <div className="app-update" role="status" aria-live="polite">
          <span className="app-update-message">{appUpdateMessage}</span>
          {appUpdateState !== "installing" && <button className="button update-button" type="button" disabled={appWorkRunning} onClick={() => void applyAppUpdate()}>
            {appUpdateState === "error" ? "Retry update" : "Update now"}
          </button>}
          {appUpdateState !== "installing" && <button className="button secondary update-button" type="button" onClick={() => setAppUpdateState("later")}>
            Later
          </button>}
        </div>}
        <button type="button" className="titlebar-help" onClick={() => setHelpOpen(true)}><CommunityIcon id="help" /><span>Help</span></button>
        <SettingsButton buttonRef={settingsButton} onClick={() => setSettingsSection((current) => current ?? "account")} />
      </header>
      {helpOpen && <HelpPage onBack={() => setHelpOpen(false)} diagnostics={<CopyDiagnosticsButton />} />}
      {settingsSection && <AccountDefaultsProvider value={{ preferences: accountPrefs, keys: state.accountDefaultKeys, open: () => setAccountOpenRequest((value) => value + 1) }}>
        <SettingsScreen section={settingsSection} onSection={setSettingsSection} onClose={() => setSettingsSection(null)} content={(section) => {
          const setupDefaults = desktopSetupDefaults(state.manifestPreview);
          const signIn = () => setAccountOpenRequest((value) => value + 1);
          switch (section) {
            case "account": return <AccountSettings desktop onOpenAccount={signIn} />;
            // The Home card's own picker, as one unit: the same state, sign-in and model choice.
            case "assistant": return <div className="settings-assistant"><Welcome state={state} update={update} variant="settings" /></div>;
            case "images": return <DefaultsGroup title="Defaults for new mods" keys={["imagegen_route", "portraits_route", "models_3d_route"]} labels={{ imagegen_route: "Picture service" }} fields={setupDefaults} onSignIn={signIn} />;
            case "clients": return <>
              <DefaultsGroup title="Defaults for new mods" keys={["coding_client", "extra_clients", "agent_permissions"]} fields={setupDefaults} onSignIn={signIn} />
              <ClientsOnComputerGroup options={setupDefaults.find((field) => field.key === "coding_client")?.options ?? []} found={state.clientsOnComputer}
                detect={isTauriRuntime() ? async () => {
                  const offered = setupDefaults.find((field) => field.key === "coding_client")?.options ?? [];
                  const found = await detectCodingEnvironments();
                  if (found) update({ clientsOnComputer: found.filter((id) => offered.some((option) => option.id === id)) as CodingEnvironmentId[] });
                } : undefined} />
            </>;
            case "new-mods": return <DefaultsGroup title="Defaults for new mods" keys={["git_mode", "components", "workflows"]} fields={setupDefaults} onSignIn={signIn} />;
            case "privacy": return <PrivacySettings usage={state.shareUsageData} onUsageChange={(value) => update({ shareUsageData: value })} faults={state.reportToolFaults} onFaultsChange={(value) => update({ reportToolFaults: value })} faultsProjectRoot={inManageFlow(state) ? state.identity.projectRoot || undefined : undefined} />;
            case "updates": return <UpdateSettings version={appVersion} available={appUpdate?.availableVersion} installing={appUpdateState === "installing"} failed={appUpdateState === "error"} waitReason={appWorkRunning ? "Update after the current step finishes." : undefined}
              onCheck={isTauriRuntime() ? async () => {
                const result = await checkForAppUpdate();
                if (!result.value) return "error";
                if (!result.value.available) return "latest";
                setAppUpdate(result.value);
                if (appUpdateState === "later") setAppUpdateState("idle");
                return "available";
              } : undefined} onInstall={() => void applyAppUpdate()} />;
            case "advanced": return <AdvancedSettings diagnostics={<CopyDiagnosticsButton />} />;
            case "about": return <AboutSettings version={appVersion} icon={appIcon} onOpenLicences={isTauriRuntime() ? () => void openThirdPartyLicensesResult() : undefined} />;
          }
        }} />
      </AccountDefaultsProvider>}
      <ChaosXChatEmbed onSignIn={() => setAccountOpenRequest((n) => n + 1)} getContext={() => ({ page: `step:${state.screen}`, project_id: state.identity.projectId?.trim() || undefined, app_version: appVersion, os: osFamily(), last_error: supportErrors.current[supportErrors.current.length - 1]?.signature })} />
      <div className="workspace">
        <PhaseRail home={{ active: state.screen === "home", reason: homeLock, onOpen: () => update({ screen: "home", transactionError: undefined }) }} state={state} steps={railSteps} pages={railPageList} onSelect={(screen) => void jumpTo(screen)} accountPreferences={accountSync.localPreferences} openRequest={accountOpenRequest} onServerSettings={() => setSettingsSection("account")} onContinueProject={(project) => void continueOnThisComputer(project)}
          // The open mod's fault-report switch, the same one as on the Manage overview: the change is written with the next change Manage applies.
          thisMod={inManageFlow(state) && state.identity.projectRoot ? <FaultReportsSetting projectRoot={state.identity.projectRoot} value={state.reportToolFaults} onChange={(checked) => update({ reportToolFaults: checked })} /> : undefined}
          onOpenManage={() => {
          // Usage sharing lives on the Manage overview, reached from Home. Already in Manage, or while a change runs, the page stays.
          if (inManageFlow(state) || state.screen === "home" || installationPending || maintenancePending || recoveryPending) return;
          update({ screen: "home", transactionError: undefined });
        }} />
        <main className="main-viewport" aria-labelledby="screen-title" aria-describedby="screen-supporting" onKeyDown={closeDisclosureOnEscape}>
          <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">{copy.title}</div>
          {closeWarning && <div className="close-warning" role="alert">{closeWarning}</div>}
          <AccountDefaultsProvider value={{ preferences: accountPrefs, keys: state.accountDefaultKeys, open: () => setAccountOpenRequest((value) => value + 1) }}>
          {state.screen === "home" ? <HomePage headingRef={headingRef} manifest={state.manifestPreview} choices={WELCOME_CHOICES} placeholder={appIcon} onStart={startFromHome} onContinue={continueKnownMod} onManage={manageKnownMod} /> : <ScreenFrame screen={state.screen} copy={copy} state={state} canAdvance={!semanticAnalysisPending && !planPreparationPending && !installationPending && !recoveryPending && canAdvanceFromScreen(state, { scanComplete, scanError, scanPartial, findings })} scanStopped={Boolean(scanError)} scanDone={scanComplete && !scanError} pending={semanticAnalysisPending || recoveryPending} semanticProgressStage={semanticProgressStage} semanticProgressStartedAt={semanticProgressStartedAt} semanticProgressNow={semanticProgressNow} preparingPlan={planPreparationPending} planPreparationStartedAt={planPreparationStartedAt} planPreparationNow={planPreparationNow} headingRef={headingRef} onBack={goBack} onNext={goNext} forward={returnTarget && returnLabel ? { label: `Return to ${returnLabel}`, onClick: () => void jumpTo(returnTarget) } : undefined} onMaintenance={openMaintenance} onPrepareConflicts={prepareSetupPlan} onGoTo={(screen) => update({ screen, transactionError: undefined })}>
            {renderScreen(state, update, updateIdentity, updateDescription, findings, selectedFinding, setSelectedFinding, setFindings, scanComplete, scanError, scanProgress, scanPartial, scanLimitsHit, scanRequestId, scanCancellationRequested, cancelActiveScan, openMaintenance, startMaintenance, runMaintenanceReanalysis, chooseConflict, chooseProjectFolder, chooseLauncherFolder, async () => { await confirmAnalysis(); }, recoveryPending, maintenancePending)}
          </ScreenFrame>}
          </AccountDefaultsProvider>
        </main>
      </div>
    </div>
  );
}


const MAINTENANCE_FLOW_LABEL: Record<NonNullable<WizardState["maintenanceMode"]>, string> = { update: "Update", repair: "Repair", reinstall: "Reinstall", remove: "Remove" };

/** The screens of an installed project's Update, Repair, Remove or Recovery, which keep the Manage navigation to the end. */
export function inManageFlow(state: Pick<WizardState, "screen" | "maintenanceMode" | "maintenanceResult" | "removalSummary">): boolean {
  const { screen } = state;
  return screen === "update"
    || screen === "recovery"
    || (["conflict", "dry-run", "install"].includes(screen) && state.maintenanceMode !== undefined)
    || (screen === "ready" && Boolean(state.maintenanceResult || state.removalSummary));
}

/**
 * The one list of step names. The sidebar shows it, and the eyebrow above the
 * title is the active item's label, so the two never disagree.
 */
export function navigationSteps(state: WizardState): { manage: boolean; items: RailItem[]; active: number } {
  const screen = state.screen;
  if (inManageFlow(state)) {
    // Overview is a passed step only when Recovery was opened from it; a recovery found at start shows Recovery alone.
    if (screen === "recovery") return state.recoveryFromOverview ? { manage: true, items: [{ id: "overview", label: "Overview" }, { id: "recovery", label: "Recovery" }], active: 1 } : { manage: true, items: [{ id: "recovery", label: "Recovery" }], active: 0 };
    const mode = state.maintenanceResult?.mode ?? (state.removalSummary ? "remove" : state.maintenanceMode);
    const flow = maintenanceTaskOf(state) === "parts" && mode !== "remove" ? "Change parts" : mode ? MAINTENANCE_FLOW_LABEL[mode] : "Update";
    const conflicts = screen === "conflict" || (state.plan?.conflicts.length ?? 0) > 0;
    const items: RailItem[] = [
      { id: "overview", label: "Overview" },
      { id: "task", label: flow },
      { id: "review", label: "Review" },
      ...(conflicts ? [{ id: "conflicts", label: "Conflicts" }] : []),
      { id: "apply", label: "Apply" },
      { id: "result", label: "Result" },
    ];
    const activeId = screen === "update"
      ? manageReviewReady(state) ? "review" : maintenanceTaskOf(state) === "pick" ? "overview" : "task"
      : screen === "dry-run" ? "review" : screen === "conflict" ? "conflicts" : screen === "install" ? "apply" : "result";
    return { manage: true, items, active: items.findIndex((item) => item.id === activeId) };
  }
  // A new mod has no scan to review, so its rail lists only the steps it will see.
  // One fixed list per task: only an import has the Scan step. Home is the start, not a step.
  const items: RailItem[] = (state.mode === "existing" ? PHASES : PHASES.filter((phase) => phase.id !== "review"))
    .map((phase) => ({ id: phase.id, label: phase.label }));
  if (screen === "home" || screen === "welcome") return { manage: false, items, active: -1 };
  return { manage: false, items, active: Math.max(0, items.findIndex((item) => item.id === SCREEN_PHASE[screen])) };
}

/** The eyebrow above a screen title: the sidebar's active step. */
export function stepLabel(state: WizardState): string {
  const { items, active } = navigationSteps(state);
  return items[active]?.label ?? "";
}

function PhaseRail({ home, state, steps = [], pages, onSelect, accountPreferences, onOpenManage, onContinueProject, openRequest, thisMod, onServerSettings }: { home?: { active: boolean; reason?: string; onOpen: () => void }; onContinueProject?: (project: ProjectDraft) => void; state: WizardState; steps?: Array<{ target: ScreenId | null; reason?: string }>; pages?: RailPage<ScreenId>[]; onSelect?: (screen: ScreenId) => void; accountPreferences?: () => Record<string, unknown> | undefined; onOpenManage?: () => void; openRequest?: number; thisMod?: ReactNode; onServerSettings?: () => void }) {
  const profiles = state.aiProfiles?.length ? state.aiProfiles : FALLBACK_AI_PROFILES;
  const { manage, items, active } = navigationSteps(state);
  return <StepRail home={home} heading={manage ? "MANAGE" : "SETUP"} label={manage ? "Maintenance phases" : "Setup phases"} items={items} active={active} pages={pages} onPage={(target) => onSelect?.(target as ScreenId)}
    reachable={(index) => Boolean(steps[index]?.target)} reason={(index) => steps[index]?.reason} onSelect={onSelect && !manage ? (index) => { const target = steps[index]?.target; if (target) onSelect(target); } : undefined} footer={<>
    {/* The same footer on every screen, so the links and the divider never move. */}
    <ExternalLink className="rail-link rail-discord" href={DISCORD.url}><CommunityIcon id="discord" />{DISCORD.label}<span className="visually-hidden"> (opens in your browser)</span></ExternalLink>
    <ExternalLink className="rail-link rail-repo" href={COMMUNITY_LINKS.github}><CommunityIcon id="github" />Project on GitHub<span className="visually-hidden"> (opens in your browser)</span></ExternalLink>
    <AccountEntry edition="desktop" saveExport={isTauriRuntime() ? (fileName, json) => saveAccountExport(fileName, json) : undefined} localData={() => ({ drafts: [accountDraft(state)].filter((draft): draft is ProjectDraft => draft !== null), preferences: accountPreferences?.() })} assistantOptions={profiles.map((profile) => ({ id: profile.id, label: assistantLabel(profile.id, profiles) }))} onOpenManage={onOpenManage} onContinueProject={onContinueProject} openRequest={openRequest}
      setupDefaults={desktopSetupDefaults(state.manifestPreview)}
      thisComputer={isTauriRuntime() ? <UsageDataSwitch /> : undefined}
      thisMod={thisMod} onServerSettings={onServerSettings} />
    <a className="rail-link rail-licences" href={THIRD_PARTY_LICENSES_URL} onClick={(event) => {
      if (!isTauriRuntime()) return;
      // The desktop app opens the copy installed beside it, and the online copy only when that is missing.
      event.preventDefault();
      void openThirdPartyLicensesResult();
    }}><Icon name="file" />Third-party licences</a>
  </>} />;
}


/** Opens a page in the system browser from the desktop app, or in a new tab on the web. */
function openLink(href: string) {
  if (isTauriRuntime()) void openExternalUrlResult(href);
  else window.open(href, "_blank", "noopener,noreferrer");
}

function ExternalLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return <a
    className={["external-link", className].filter(Boolean).join(" ")}
    href={href}
    target="_blank"
    rel="noreferrer noopener"
    onClick={(event) => {
      if (!isTauriRuntime()) return;
      event.preventDefault();
      void openExternalUrlResult(href);
    }}
  >{children}</a>;
}

/** A recovery screen explains its own stop in one banner, so these routing notes would only repeat it. */
const REDUNDANT_RECOVERY_NOTES = [
  /needs one recovery choice/i,
  /^Setup stopped\. Choose the available recovery action/i,
  /^Finish recovering the previous setup/i,
];

/** Clients the project has that the selected source version does not offer, by display name. */
function unavailableRecordedClients(state: WizardState): string[] {
  if (!state.manifestPreview) return [];
  const options = codingEnvironmentOptions(state.manifestPreview);
  return [state.primaryCodingEnvironment, ...state.additionalCodingEnvironments]
    .filter((id): id is CodingEnvironmentId => Boolean(id) && !options.some((option) => option.id === id))
    .map((id) => state.manifestPreview?.unavailable_coding_environments?.find((item) => item.id === id)?.display_name ?? codingEnvironmentLabel(id, state.manifestPreview));
}

/** The banner for the screen's current message, or nothing. */
export function screenBanner(state: WizardState): ReturnType<typeof describeStateMessage> | undefined {
  const message = state.transactionError?.trim();
  if (!message) return undefined;
  // The recovery screen shows its own one banner, which includes the last attempt's error.
  if (state.screen === "recovery" && state.transaction) return undefined;
  return describeStateMessage(message, {
    assistant: assistantLabel(state.aiProvider, state.aiProfiles),
    freeAssistant: state.aiProvider === "free",
    unavailableClients: unavailableRecordedClients(state),
    maintenance: Boolean(state.maintenanceMode),
  });
}

/** Whether the client the Ready screen opens is on this computer, or not checked yet. */
function primaryClientFound(state: WizardState): boolean {
  if (state.clientsOnComputer === undefined) return true;
  const primary = normalizeCodingEnvironmentSelection(state.primaryCodingEnvironment, state.additionalCodingEnvironments, codingEnvironmentOptions(state.manifestPreview)).primary;
  return state.clientsOnComputer.includes(primary);
}

const HOME_VALUE_STATEMENT = "Prepare a Hearts of Iron IV mod so an AI coding agent can help you build it.";

function ScreenFrame({ screen, copy, state, canAdvance, scanStopped = false, scanDone = false, pending, semanticProgressStage, semanticProgressStartedAt, semanticProgressNow, preparingPlan, planPreparationStartedAt, planPreparationNow, headingRef, onBack, onNext, forward, onMaintenance, onPrepareConflicts, onGoTo, children }: { screen: ScreenId; copy: { title: string; supporting?: string; status?: { label: string; tone: StatusTone } }; state: WizardState; canAdvance: boolean; scanStopped?: boolean; scanDone?: boolean; pending: boolean; semanticProgressStage: "preparing" | "analyzing" | "validating"; semanticProgressStartedAt?: number; semanticProgressNow: number; preparingPlan: boolean; planPreparationStartedAt?: number; planPreparationNow: number; headingRef: { current: HTMLHeadingElement | null }; onBack: () => void; onNext: () => void; forward?: { label: string; onClick: () => void }; onMaintenance: (screen: "update" | "conflict" | "recovery") => void; onPrepareConflicts: () => Promise<void>; onGoTo?: (screen: ScreenId) => void; children: ReactNode }) {
  const unresolvedConflicts = state.plan?.conflicts.some((conflict) => !conflict.selected) === true;
  const recoveryLabel = state.recoveryChoice === "rollback" ? "Undo changes" : state.recoveryChoice === "discard" ? "Discard prepared files" : "Continue setup";
  const assistant = assistantLabel(state.aiProvider, state.aiProfiles);
  // An update that finds nothing to change ends on its review: the way out is back to the overview.
  const nothingToApply = screen === "dry-run" && Boolean(state.plan && state.maintenanceMode && state.maintenanceMode !== "remove" && state.plan.operations.length === 0);
  const manageResult = (screen === "ready" && Boolean(state.maintenanceResult || state.removalSummary)) || nothingToApply;
  const openTask = maintenanceTaskOf(state);
  // Until a review exists the primary prepares one; the task list itself has no primary.
  const updateTaskLabel = openTask === "pick" ? "" : "Review changes";
  const primaryLabel = pending && screen === "description" ? "Preparing details…" : pending && screen === "findings" && !state.codexAnalysis ? `Reviewing with ${assistant}…` : pending && screen === "recovery" ? state.recoveryChoice === "rollback" ? "Undoing changes…" : state.recoveryChoice === "discard" ? "Discarding files…" : "Continuing setup…" : screen === "welcome" ? "Continue" : screen === "identity" && state.mode === "new" && !state.recoveryEntry && state.codexAnalysis ? "Next" : screen === "findings" && !state.codexAnalysis ? `Review with ${assistant}` : screen === "dry-run" ? nothingToApply ? "Back to overview" : (state.maintenanceMode ? MAINTENANCE_REVIEW[state.maintenanceMode].action : "Start installation") : screen === "install" ? "" : screen === "ready" ? manageResult ? "Back to overview" : "" : screen === "recovery" ? (state.transaction ? recoveryLabel : "") : screen === "conflict" ? state.maintenanceMode ? "Apply" : "Review changes" : screen === "update" ? (manageReviewReady(state) ? "Apply reviewed plan" : updateTaskLabel) : "Next";
  // Enter presses the primary only where it just moves the setup on; never where it installs, applies or undoes.
  const enterContinues = FORWARD_SCREENS.has(screen) && screen !== "dry-run" && !manageResult && !state.maintenanceMode;
  // After an install there is nothing to go back to: Ready offers Update and repair instead.
  const showBack = !["welcome", "install", "ready"].includes(screen);
  // The assistant runs on the next step, so Continue waits for a working one. Choosing or changing the
  // assistant never waits: the line says what Continue needs and that another assistant works too.
  const continueNote = screen === "welcome" && !manageResult && !state.recoveryEntry && isTauriRuntime() && !providerReady(state) ? providerContinueNote(state) : undefined;
  // The Ready screen's own Open button leads only when its client is here and the checks passed.
  const banner = screenBanner(state);
  const bannerActions: BannerAction[] = [];
  if (banner?.kind === "download" && screen === "dry-run") bannerActions.push({ label: "Try again", primary: true, onClick: () => void onPrepareConflicts(), disabled: preparingPlan });
  // A refused key or a reached limit: try the same request again, or pick another assistant on Home.
  if ((banner?.kind === "key" || banner?.kind === "limit") && screen !== "welcome") {
    bannerActions.push({ label: "Try again", primary: true, onClick: onNext, disabled: !canAdvance });
    if (onGoTo) bannerActions.push({ label: banner.kind === "limit" && state.aiProvider === "free" ? "Use my own AI" : "Change assistant", onClick: () => onGoTo("welcome") });
  }
  if (banner?.kind === "client" && !state.maintenanceMode && onGoTo) bannerActions.push({ label: "Choose another client", primary: true, onClick: () => onGoTo("environments") });
  if (banner?.kind === "rollback" && screen === "welcome") bannerActions.push({ label: "Start setup again", primary: true, onClick: onNext, disabled: !canAdvance });
  // A stopped scan says so in its title; the footer does not keep saying it is reading files.
  const note = continueNote ?? (screen === "scan" && scanStopped ? "" : screen === "scan" && scanDone ? "Check what was found." : footerNote(screen, state));
  // An error or a blocked step is announced at once, unless the screen banner already announces it.
  const noteIsProblem = Boolean(note) && /\b(?:cannot|could not|failed|stopped|blocked)\b/i.test(note) && !banner;
  return <>
    <div className={`content-scroll ${screen === "welcome" ? "content-home" : ""}`}>
      {screen === "welcome"
        ? <div className="screen-heading home-hero">
          <img className="home-hero-mark" src={appIcon} width={64} height={64} alt="" aria-hidden="true" />
          <div><div className="eyebrow">HOI4 Agentic Setup</div><h1 id="screen-title" ref={headingRef} tabIndex={-1}>{copy.title}</h1><p id="screen-supporting">{HOME_VALUE_STATEMENT}</p></div>
        </div>
        : <div className="screen-heading">
          <div><div className="eyebrow">{stepLabel(state)}</div><h1 id="screen-title" ref={headingRef} tabIndex={-1}>{copy.title}</h1>{copy.supporting && <p id="screen-supporting">{copy.supporting}</p>}</div>
          {copy.status && <Status label={copy.status.label} tone={copy.status.tone} />}
        </div>}
      {banner && <div className="screen-banner"><Banner tone={banner.tone} heading={banner.heading} actions={bannerActions} actionsExtra={showDiagnosticsCopy(state) ? <CopyDiagnosticsButton /> : undefined} footer={banner.tone === "error" || showDiagnosticsCopy(state) ? <GetHelp /> : undefined} details={banner.details ? <code className="path-text">{banner.details}</code> : undefined}>{banner.body && <p>{banner.body}</p>}</Banner></div>}
      {pending && screen === "description" && <SemanticPlanningProgress stage={semanticProgressStage} startedAt={semanticProgressStartedAt} now={semanticProgressNow} />}
      {preparingPlan && screen === "dry-run" && <PlanPreparationProgress startedAt={planPreparationStartedAt} now={planPreparationNow} />}
      {children}
    </div>
    <footer className="footer-bar" data-chaosx-avoid>
      <span id="footer-note" className={`footer-note ${noteIsProblem ? "footer-note-problem" : ""}`} role={noteIsProblem ? "alert" : "status"}>{note}</span>
      <div className="footer-actions">
        {showBack && <button className="button secondary" data-wizard-back onClick={onBack}>Back</button>}
        {screen === "dry-run" && (!state.plan || unresolvedConflicts) && banner?.kind !== "download" && <button className="button secondary" onClick={() => void onPrepareConflicts()} disabled={preparingPlan} aria-busy={preparingPlan || undefined}>{preparingPlan ? "Preparing changes…" : state.plan ? "Resolve conflicts" : "Prepare changes"}</button>}
        {/* After Back: straight to the furthest screen already visited, with everything entered there kept. */}
        {forward && <button className="button secondary" onClick={forward.onClick}>{forward.label}</button>}
        {screen === "ready" && !manageResult && <button className="button secondary" onClick={() => onMaintenance("update")}>Manage installation</button>}{screen === "ready" && !manageResult && <button className="button secondary" data-chaosx-avoid onClick={() => void closeApp()}>Close</button>}
        {primaryLabel && <button className={`button primary${state.maintenanceMode === "remove" && (screen === "dry-run" || screen === "conflict") ? " danger" : ""}`} aria-describedby={continueNote ? "footer-note" : undefined} data-chaosx-avoid data-wizard-primary={enterContinues || undefined} onClick={manageResult ? () => onMaintenance("update") : onNext} disabled={!manageResult && !canAdvance} aria-busy={pending || undefined}>{primaryLabel}</button>}
      </div>
    </footer>
  </>;
}

/** Close the window: the desktop app closes itself, a browser tab may refuse. */
async function closeApp() {
  if (isTauriRuntime()) {
    try {
      await getCurrentWindow().close();
      return;
    } catch {
      // Fall through to the browser's own close.
    }
  }
  window.close();
}

const SEMANTIC_PROGRESS_COPY = {
  preparing: "Preparing your description",
  analyzing: "Generating project details",
  validating: "Checking the generated details",
} as const;

export { estimateSemanticPlanningProgress };

function SemanticPlanningProgress({ stage, startedAt, now }: { stage: keyof typeof SEMANTIC_PROGRESS_COPY; startedAt?: number; now: number }) {
  const label = SEMANTIC_PROGRESS_COPY[stage];
  const progress = estimateSemanticPlanningProgress(stage, startedAt, now);
  return <PlanningProgressCard line={label} percent={progress.percent} time={`Estimated time: ${progress.remaining}`} valueText={`${progress.percent}% complete. ${label}. Estimated time: ${progress.remaining}`} />;
}

export function estimatePlanPreparationProgress(startedAt = Date.now(), now = Date.now()): { percent: number; remaining: string; overdue?: boolean } {
  const elapsedSeconds = Math.max(0, (now - startedAt) / 1_000);
  const estimatedTotalSeconds = 30;
  const percent = Math.min(96, Math.max(4, Math.floor(4 + (elapsedSeconds / estimatedTotalSeconds) * 92)));
  const remainingSeconds = Math.max(1, Math.ceil(estimatedTotalSeconds - elapsedSeconds));
  // A first install downloads and checks every selected file, which can take
  // minutes. Past the estimate, say so instead of holding at "1 second left".
  if (elapsedSeconds > estimatedTotalSeconds) return { percent, remaining: "a first install can take a few minutes", overdue: true };
  return {
    percent,
    remaining: remainingSeconds < 60 ? `About ${remainingSeconds} seconds remaining` : `About ${Math.ceil(remainingSeconds / 60)} minutes remaining`,
  };
}

function PlanPreparationProgress({ startedAt, now }: { startedAt?: number; now: number }) {
  const progress = estimatePlanPreparationProgress(startedAt, now);
  return <section className="panel plan-preparation" role="status" aria-label="Plan preparation status" aria-live="polite" aria-busy="true">
    <div><strong>Preparing changes</strong><span>Checking the selected files and building the review.</span></div>
    <Progress value={progress.overdue ? undefined : progress.percent} label="Preparing changes" valueText={progress.overdue ? `Still working: ${progress.remaining}` : `${progress.percent}% complete. Estimated time: ${progress.remaining}`} />
    <div className="plan-preparation-meta" aria-hidden="true">{progress.overdue ? <span>Still working: {progress.remaining}</span> : <><span>{progress.percent}%</span><span>Estimated time: {progress.remaining}</span></>}</div>
  </section>;
}

/** A failure message, as opposed to progress or guidance text. */
export function showDiagnosticsCopy(state: WizardState): boolean {
  return Boolean(state.transactionError && isTauriRuntime() && /could not|did not|unavailable|failed|stopped|try again|try the/i.test(state.transactionError));
}

export { CopyDiagnosticsButton };

/** The footer's one short line: what to do to continue, or that the draft is saved. Problems go in the banner. */
function footerNote(screen: ScreenId, state: WizardState): string {
  if (screen === "welcome") return "Choose Continue to begin.";
  if (screen === "description" && state.mode === "new") {
    if (!state.identity.displayName.trim()) return "Enter the mod name.";
    if (!state.description.trim()) return "Describe the mod in a sentence or two.";
  }
  if (screen === "identity" && state.mode === "new" && !state.recoveryEntry) {
    if (state.projectPathStatus === "collision" || state.projectPathStatus === "unavailable") return "Choose another location or name to continue.";
    if (projectFolderNameMismatch(state)) return "Name the project folder after the project ID to continue.";
    if (state.projectPathStatus === "resolving") return "Finding the HOI4 mod folder…";
  }
  if (screen === "identity" && (state.mode === "existing" || state.recoveryEntry) && !state.identity.projectRoot.trim()) return "Choose a folder first.";
  if (screen === "findings" && state.codexAnalysis && !analysisConfirmed(state)) return "Confirm the suggestions to go on.";
  if (screen === "image-generation" && state.imageGeneration?.primary_provider === IMAGEGEN_PROVIDER_ID) {
    const backends = state.manifestPreview?.image_generation?.providers.find((provider) => provider.route.kind === "release_binary")?.route.backends ?? [];
    const problem = backendSettingsProblem(backends, state.imageGeneration.route_settings[IMAGEGEN_PROVIDER_ID]);
    // An empty server address is the common case, so it is said in plain words.
    if (problem) return /url is required/i.test(problem) ? "Enter the server address to continue." : problem;
  }
  if (screen === "scan") return "Reading project setup files.";
  if (screen === "workflows") return "Optional workflows can be changed from Update and repair.";
  if (screen === "mesh") return "The key is never written into the project or lock file.";
  if (screen === "mcp") return "Only variable names appear in configuration.";
  if (screen === "git") {
    if (state.gitMode !== "skip" && !state.gitBranch.trim()) return "Enter a branch name to continue.";
    if (state.gitMode !== "skip" && state.gitOnlineAction === "push_remote" && !(state.gitRemoteName.trim() && state.gitRemoteUrl.trim())) return "Enter the remote name and URL to continue, or keep the project local.";
    if (state.gitMode !== "skip" && state.gitOnlineAction === "create_public_github" && !state.gitHubRepository?.trim()) return "Enter a repository name to continue.";
    return "Online actions always ask for separate approval.";
  }
  if (screen === "dry-run") {
    if (!state.plan) return state.transactionError ? "" : "Prepare the changes before installation.";
    if (state.plan.conflicts.some((conflict) => !conflict.selected)) return "Resolve blocking conflicts before installation.";
    const missing = missingSetupRequirements(state);
    // Install refuses before any change while Node.js is missing or unsupported, so Repair cannot finish it later.
    const node = missing.find((item) => item.id === "node.hoi4_agent_tools");
    if (node) return `Install ${node.label} to continue, or go Back and turn off HOI4 Agent Tools.`;
    if (missing.some((item) => item.id === "git.project")) return "Install Git to continue.";
    if (missing.length) return "You can install now and add the missing tool later with Repair.";
    if (setupInstalls(state).length) return setupInstallsSentence(setupInstalls(state));
    if (state.maintenanceMode && state.plan.operations.length === 0) return "Nothing needs to change.";
    return state.maintenanceMode ? "The reviewed changes are ready to apply." : "The reviewed changes are ready to install.";
  }
  if (screen === "install") {
    if (state.installProgress >= 100) return "Setup saved.";
    const active = state.transaction?.stages.find((stage) => stage.status === "active");
    return active && INSTALL_CHECK_PROGRESS[active.id] ? `${installStageLabel(active.id)}…` : "Installing selected files…";
  }
  if (screen === "ready") return state.maintenanceResult || state.removalSummary ? "Changes saved." : "You can close Setup now. Your mod stays in its folder.";
  if (screen === "update") return manageReviewReady(state) ? "Files you changed are never overwritten without asking." : maintenanceTaskOf(state) === "pick" ? "Choose a task." : "Files you changed are never overwritten without asking.";
  if (screen === "conflict") return state.plan?.conflicts.some((conflict) => !conflict.selected) ? "Choose what to do with each changed file to continue." : "Preview the result of your choice.";
  if (screen === "recovery") {
    if (!state.transaction) return "";
    const recovery = state.transaction.recovery;
    // A disabled primary always says why.
    if (!recovery.resume_allowed && !recovery.rollback_allowed && !recovery.discard_staging_allowed) return "Setup cannot undo or continue this attempt by itself. Copy the diagnostics and ask on Discord.";
    if (!recoveryChoiceAllowed(state)) return "That option is not available for this attempt. Choose another one above.";
    return "Your original files stay in the backup until recovery finishes.";
  }
  return state.draftSaved ? "Draft saved locally." : "";
}

const INSTALL_STAGE_LABELS: Record<string, string> = {
  preflight: "Check the project",
  "repository source resolution": "Find the selected source",
  "selective download": "Download selected files",
  "checksum verification": "Check downloaded files",
  "dry-run review": "Confirm the changes",
  backup: "Save existing files",
  staging: "Prepare the setup",
  validation: "Check the prepared files",
  apply: "Apply the setup",
  "post-install checks": "Check the result",
  "readiness report": "Check readiness",
  "rollback record": "Save recovery information",
};

function installStageLabel(id: string): string {
  return INSTALL_STAGE_LABELS[id] ?? id;
}

// Stages that run after every file is in place and can take minutes, such
// as committing to Git or installing and starting the HOI4 MCP server.
const INSTALL_CHECK_PROGRESS: Record<string, string> = {
  "post-install checks": "Checking installed files and setting up Git",
  "readiness report": "Running setup checks, including any MCP server installation",
};

function closeDisclosureOnEscape(event: ReactKeyboardEvent<HTMLElement>) {
  if (event.key !== "Escape") return;
  const details = (event.target as HTMLElement).closest("details[open]") as HTMLDetailsElement | null;
  if (!details) return;
  details.open = false;
  details.querySelector<HTMLElement>("summary")?.focus();
  event.preventDefault();
  event.stopPropagation();
}

function recoveryChoiceAllowed(state: WizardState): boolean {
  if (state.screen !== "recovery" || !state.transaction) return false;
  if (state.recoveryChoice === "resume") return state.transaction.recovery.resume_allowed;
  if (state.recoveryChoice === "rollback") return state.transaction.recovery.rollback_allowed;
  return state.transaction.recovery.discard_staging_allowed;
}

function preferredRecoveryChoice(transaction: NonNullable<WizardState["transaction"]>): RecoveryChoice {
  // Continuing after a path mismatch stops at the same point again.
  if (recoveryPathMismatch(transaction.error?.message)) {
    if (transaction.recovery.discard_staging_allowed) return "discard";
    if (transaction.recovery.rollback_allowed) return "rollback";
  }
  if (transaction.recovery.recommended_action === "resume" && transaction.recovery.resume_allowed) return "resume";
  if (transaction.recovery.recommended_action === "rollback" && transaction.recovery.rollback_allowed) return "rollback";
  if (transaction.recovery.recommended_action === "discard_staging" && transaction.recovery.discard_staging_allowed) return "discard";
  if (transaction.recovery.rollback_allowed) return "rollback";
  if (transaction.recovery.resume_allowed) return "resume";
  return "discard";
}

/** Why Continue on Home waits for the assistant, in one line. */
export function providerContinueNote(state: WizardState): string {
  return `Continue needs a working setup assistant: ${providerConnectAction(state).replace(/^./, (first) => first.toLowerCase())}, or choose another one above.`;
}

function providerConnectAction(state: WizardState): string {
  if (state.aiProvider === "codex") return "Sign in with ChatGPT through Codex";
  if (state.aiProvider === "claude_account") {
    if (state.aiAccount && !state.aiAccount.available) return state.aiAccount.error?.includes("not installed") ? "Install Claude Code" : state.aiAccount.error?.includes("needs an update") ? "Update Claude Code" : "Check Claude Code";
    return "Sign in to Claude";
  }
  return `Connect ${aiProviderLabel(state.aiProvider, state.aiProfiles)}`;
}

/** A refused key or sign-in, or a reached usage limit, said inside the assistant card with what to do. */
export function assistantProblemMessage(state: WizardState): { heading: string; body: string } | undefined {
  const account = state.aiAccount;
  const free = state.aiProvider === "free";
  if (account?.usage_limited) {
    return free
      ? { heading: "The free assistant is used up for now", body: "Everyone shares one daily amount. It comes back during the day, often within a few hours. To go on now, choose Your account or API key here." }
      : { heading: "Your AI has reached its usage limit", body: "Try again when your plan allows it, or choose Change to pick another assistant." };
  }
  const error = account && !account.authenticated ? account.error : undefined;
  if (error && /not accepted|invalid|unauthori[sz]ed|\b401\b|\b403\b|rejected|expired/i.test(error)) {
    return { heading: "Your key or sign-in was not accepted", body: "Check that the key is copied in full and still active in your account, then choose Connect again. Or use the free assistant, which needs no key." };
  }
  return undefined;
}

function providerReady(state: WizardState): boolean {
  // Claude Code has no live model catalog. A manually entered Claude model is
  // valid even when a stale catalog state came from an earlier provider.
  if (state.aiProvider !== "claude_account" && !isAccountCli(state.aiProvider) && state.aiModelCatalogStatus === "live-missing") return false;
  if (state.aiProvider === "codex") {
    return Boolean(
      state.codexAccount?.available
      && state.codexAccount.authenticated
      && state.codexAccount.auth_mode === "chatgpt"
      && !state.codexAccount.usage_limited
      && !state.codexAccount.error,
    );
  }
  return Boolean(
    state.aiAccount?.available
    && state.aiAccount.authenticated
    && (!state.aiAccount.provider || state.aiAccount.provider === state.aiProvider)
    && (!isAccountCli(state.aiProvider) || state.aiAccount.auth_mode === "provider_account")
    && !state.aiAccount.usage_limited
    && !state.aiAccount.error,
  );
}

function analysisConfirmed(state: WizardState): boolean {
  if (!state.codexAnalysis || !state.codexAnalysisRecord) return false;
  const confirmed = new Set(state.codexAnalysisRecord.confirmed_fields);
  return REQUIRED_SEMANTIC_PROPOSAL_KEYS.every((key) => confirmed.has(key))
    && state.codexAnalysis.proposals.every((proposal) => confirmed.has(proposal.key as SemanticProposalKey));
}

/** Tools the prepared plan needs that this computer lacks. Empty until checked. */
export function missingSetupRequirements(state: WizardState): SetupRequirement[] {
  const checked = state.setupRequirements;
  if (!checked || !state.plan || checked.planId !== state.plan.plan_id) return [];
  return checked.items.filter((item) => item.status === "missing");
}

/** Programs this computer lacks and Setup installs itself. */
export function setupInstalls(state: WizardState): SetupRequirement[] {
  const checked = state.setupRequirements;
  return checked && checked.planId === state.plan?.plan_id ? checked.items.filter((item) => item.status === "installs") : [];
}

/** "Your mod's tools need Git and Python. They are missing here, so Setup installs them for you." The label of a row says what it is for, this names only the program. */
export function setupInstallsSentence(items: SetupRequirement[]): string {
  const names = items.map((item) => item.label.replace(/ for .*$/, ""));
  if (!names.length) return "";
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  return `Your mod's tools need ${list}. ${names.length > 1 ? "They are" : "It is"} missing here, so Setup installs ${names.length > 1 ? "them" : "it"} for you.`;
}

/**
 * The installer creates a new project's folder under its project ID and refuses any other folder name,
 * so a folder typed by hand is checked here instead of failing when the installation starts.
 */
export function projectFolderNameMismatch(state: Pick<WizardState, "mode" | "recoveryEntry" | "identity">): { expected: string } | undefined {
  if (state.mode !== "new" || state.recoveryEntry) return undefined;
  const root = state.identity.projectRoot.trim().replace(/[\\/]+$/, "");
  const projectId = state.identity.projectId.trim();
  if (!root || !projectId) return undefined;
  const cut = Math.max(root.lastIndexOf("/"), root.lastIndexOf("\\"));
  if (root.slice(cut + 1) === projectId) return undefined;
  return { expected: cut >= 0 ? `${root.slice(0, cut + 1)}${projectId}` : projectId };
}

function canAdvanceFromScreen(
  state: WizardState,
  scan: { scanComplete: boolean; scanError?: string; scanPartial: boolean; findings: ScanFinding[] },
): boolean {
  const planningReady = providerReady(state);
  switch (state.screen) {
    case "welcome":
      return planningReady;
    case "description":
      return planningReady
        && Boolean(state.identity.displayName.trim())
        && Boolean(state.description.trim());
    case "identity":
      if (state.recoveryEntry || state.mode === "existing") return Boolean(state.identity.projectRoot.trim());
      if (!isTauriRuntime()) {
        return planningReady
          && [
            state.identity.displayName,
            state.identity.projectId,
            state.identity.scriptPrefix,
            state.identity.primaryNamespace,
          ].every((value) => Boolean(value?.trim()))
          && Boolean(state.identity.descriptorTags?.length)
          && Boolean(state.folderProfile?.length);
      }
      return planningReady
        && (state.projectPathStatus === "ready" || state.projectPathStatus === "manual")
        && (analysisConfirmed(state) || Boolean(state.codexAnalysis && state.codexAnalysisRecord))
        && [
          state.identity.displayName,
          state.identity.projectId,
          state.identity.scriptPrefix,
          state.identity.primaryNamespace,
          state.identity.projectRoot,
          state.identity.launcherDescriptorPath,
        ].every((value) => Boolean(value?.trim()))
        && !projectFolderNameMismatch(state)
        && Boolean(state.identity.descriptorTags?.length)
        && Boolean(state.folderProfile?.length);
    case "scan":
      return scan.scanComplete && !scan.scanError && !scan.scanPartial;
    case "findings":
      if (!planningReady || scan.findings.length === 0) return false;
      return !state.codexAnalysis || analysisConfirmed(state);
    case "environments": {
      const selection = normalizeCodingEnvironmentSelection(state.primaryCodingEnvironment, state.additionalCodingEnvironments, codingEnvironmentOptions(state.manifestPreview));
      return selection.primary === (state.primaryCodingEnvironment ?? "codex")
        && selection.additional.length === (state.additionalCodingEnvironments ?? []).length
        && !selection.additional.includes(selection.primary);
    }
    case "live-testing": return true;
    case "image-generation":
      return imageGenerationReady(state);
    case "components":
      return planningReady
        && Boolean(state.manifestPreview || !isTauriRuntime())
        && state.selectedComponents.length > 0;
    case "git":
      if (state.gitMode === "skip") return true;
      if (!state.gitBranch.trim()) return false;
      if (state.gitOnlineAction === "push_remote") return Boolean(state.gitRemoteName.trim() && state.gitRemoteUrl.trim());
      if (state.gitOnlineAction === "create_public_github") return Boolean(state.gitHubRepository?.trim());
      return true;
    case "dry-run":
      // Install refuses before any change while Node.js is missing, so the button says so by staying off.
      return Boolean(state.plan) && !state.plan?.conflicts.some((conflict) => !conflict.selected) && !missingSetupRequirements(state).some((item) => item.id === "node.hoi4_agent_tools" || item.id === "git.project");
    case "install":
      return state.installProgress >= 100;
    case "recovery":
      return recoveryChoiceAllowed(state);
    case "conflict":
      return Boolean(state.plan) && !state.plan?.conflicts.some((conflict) => !conflict.selected);
    case "update":
      // An open task starts from the footer; the task list itself has nothing to continue to.
      return manageReviewReady(state) || (maintenanceTaskStart(state) !== undefined && !pinnedRefProblem(state));
    default:
      return true;
  }
}

function renderScreen(state: WizardState, update: (patch: Partial<WizardState>) => void, updateIdentity: (patch: Partial<ProjectIdentity>) => void, updateDescription: (description: string) => void, findings: ScanFinding[], selectedFinding: string, setSelectedFinding: (id: string) => void, setFindings: Dispatch<SetStateAction<ScanFinding[]>>, scanComplete: boolean, scanError: string | undefined, scanProgress: ScanProgress, scanPartial: boolean, scanLimitsHit: string[], scanRequestId: string | undefined, scanCancellationRequested: boolean, onCancelScan: () => Promise<void>, onMaintenance: (screen: "update" | "conflict" | "recovery") => void, startMaintenance: (mode: "update" | "repair" | "reinstall" | "remove") => void, onReanalyze: () => Promise<boolean>, chooseConflict: (choice: ConflictChoice) => void | Promise<void>, onPickProjectFolder: () => Promise<FolderSelection | null>, onPickLauncherFolder: () => Promise<FolderSelection | null>, onConfirmAnalysis: () => Promise<void>, recoveryPending: boolean, maintenancePending: boolean) {
  switch (state.screen) {
    case "welcome": return <Welcome state={state} update={update} />;
    case "description": return <Description state={state} update={update} updateDescription={updateDescription} updateIdentity={updateIdentity} />;
    case "identity": return <Identity state={state} update={update} updateIdentity={updateIdentity} updateDescription={updateDescription} onPickProjectFolder={onPickProjectFolder} onPickLauncherFolder={onPickLauncherFolder} onConfirmAnalysis={onConfirmAnalysis} />;
    case "scan": return <Scan onChooseFolder={() => update({ screen: "identity", transactionError: undefined })} state={state} findings={findings} complete={scanComplete} error={scanError} progress={scanProgress} partial={scanPartial} limitsHit={scanLimitsHit} canCancel={Boolean(scanRequestId)} cancellationRequested={scanCancellationRequested} onCancel={onCancelScan} />;
    case "findings": return <Findings state={state} update={update} updateIdentity={updateIdentity} updateDescription={updateDescription} findings={findings} selected={selectedFinding} setSelected={setSelectedFinding} setFindings={setFindings} onConfirmAnalysis={onConfirmAnalysis} onManageExisting={() => onMaintenance("update")} />;
    case "environments": return <CodingEnvironments state={state} update={update} />;
    case "live-testing": return <LiveTestingSetup state={state} update={update} />;
    case "image-generation": return <ImageGenerationSetup state={state} update={update} />;
    case "components": return <Components state={state} update={update} />;
    case "workflows": return <Workflows state={state} update={update} />;
    case "mesh": return <Mesh state={state} update={update} />;
    case "mcp": return <Mcp state={state} />;
    case "git": return <Git state={state} update={update} />;
    case "dry-run": return <DryRun state={state} update={update} />;
    case "install": return <Install state={state} />;
    case "ready": return <Ready state={state} update={update} onMaintenance={onMaintenance} onRetryInstall={() => startMaintenance("repair")} />;
    case "update": return <Update state={state} update={update} updateIdentity={updateIdentity} updateDescription={updateDescription} findings={findings} setFindings={setFindings} onMaintenance={onMaintenance} onStartMaintenance={startMaintenance} onReanalyze={onReanalyze} onConfirmAnalysis={onConfirmAnalysis} pending={maintenancePending} />;
    case "conflict": return <Conflict state={state} update={update} onChoice={chooseConflict} />;
    case "recovery": return <Recovery state={state} update={update} onPickProjectFolder={onPickProjectFolder} onStartMaintenance={startMaintenance} pending={recoveryPending} />;
  }
}

/** Home. `variant="settings"` shows only its Setup assistant card, open, for the Settings screen. */
export function Welcome({ state, update, variant }: { state: WizardState; update: (patch: Partial<WizardState>) => void; variant?: "settings" }) {
  const [aiKeyDraft, setAiKeyDraft] = useState("");
  // The synced assistant reads this, so a typed key keeps its provider.
  // The copy in Settings leaves Home's typed key alone unless a key is typed there.
  useEffect(() => { if (variant !== "settings" || aiKeyDraft) welcomeKeyDraft.current = aiKeyDraft; }, [aiKeyDraft]);
  useEffect(() => () => { if (variant !== "settings") welcomeKeyDraft.current = ""; }, []);
  const [liveAiModels, setLiveAiModels] = useState<AiModelOption[]>([]);
  const [modelListStatus, setModelListStatus] = useState<AiModelCatalogStatus>(state.aiModelCatalogStatus ?? "idle");
  const activeCodexLoginId = useRef<string | undefined>(undefined);
  const activeClaudeLoginId = useRef<string | undefined>(undefined);
  const [claudeLoginPending, setClaudeLoginPending] = useState(false);
  const [openRouterPending, setOpenRouterPending] = useState(false);
  const selectedProvider = state.aiProvider ?? "claude_account";
  const currentModel = useRef(state.aiModel);
  const modelChoiceExplicit = useRef(state.aiModelChoiceExplicit === true);
  currentModel.current = state.aiModel;
  modelChoiceExplicit.current = state.aiModelChoiceExplicit === true;
  // Late Claude results must not land on another provider's screen.
  const currentProvider = useRef(selectedProvider);
  currentProvider.current = selectedProvider;
  const desktopRuntime = isTauriRuntime() || Boolean(import.meta.env.DEV && window.__HOI4_DOCUMENTATION_STATE__);
  const profiles = (state.aiProfiles?.length ? state.aiProfiles : FALLBACK_AI_PROFILES).map((candidate) => candidate.id === "deepseek" ? { ...candidate, default_model: "deepseek-flash" } : candidate);
  const profile = profiles.find((candidate) => candidate.id === selectedProvider) ?? profiles[0];
  const aiModels = mergeModelOptions(verifiedModelOptions(profile), liveAiModels);
  const selectedLabel = aiProviderLabel(selectedProvider, profiles);
  // Key-related copy names the account that issues the key.
  const keyOwnerLabel = selectedProvider === "claude" ? "Anthropic" : selectedLabel.replace(/ API key$/, "");
  const providerNeedsManualDetails = selectedProvider === "local" || selectedProvider === "custom";
  const [providerChecking, setProviderChecking] = useState(false);
  // The provider, model and address Connect was last pressed for.
  const [triedConnect, setTriedConnect] = useState<string>();
  useEffect(() => {
    // Claude Code has no model-catalog command; its verified built-in choices
    // are shown without being labelled as a live result.
    const canLoad = selectedProvider !== "claude_account" && !isAccountCli(selectedProvider) && (selectedProvider === "codex" || selectedProvider === "free" || selectedProvider === "openrouter" || state.aiAccount?.authenticated || (selectedProvider === "local" && Boolean(state.aiEndpoint.trim())));
    if (!desktopRuntime || !canLoad) {
      setLiveAiModels([]);
      setModelListStatus("idle");
      update({ aiModelCatalogStatus: "idle" });
      return;
    }
    let active = true;
    setModelListStatus("loading");
    update({ aiModelCatalogStatus: "loading" });
    void readAiModels(selectedProvider, state.aiEndpoint).then((models) => {
      if (!active || currentProvider.current !== selectedProvider) return;
      setLiveAiModels(models);
      const explicit = modelChoiceExplicit.current;
      const selected = models.find((model) => model.id === currentModel.current);
      const preferred = !selected && selectedProvider === "codex" && !explicit && currentModel.current === profile?.default_model
        ? models.find((model) => model.is_default) ?? models[0] : undefined;
      const nextStatus: AiModelCatalogStatus = models.length === 0 ? "fallback-empty" : selected || preferred || selectedProvider === "free" ? "live" : "live-missing";
      setModelListStatus(nextStatus);
      update({ aiModelCatalogStatus: nextStatus });
      if (preferred) update({ aiModel: preferred.id, aiReasoningEffort: preferred.default_reasoning_effort });
      if (selected && !selected.supported_reasoning_efforts.includes(state.aiReasoningEffort)) {
        update({ aiReasoningEffort: selected.default_reasoning_effort });
      }
    }).catch(() => {
      if (active) {
        setLiveAiModels([]);
        setModelListStatus("fallback-error");
        update({ aiModelCatalogStatus: "fallback-error" });
      }
    });
    return () => { active = false; };
  }, [desktopRuntime, selectedProvider, state.aiEndpoint, state.aiAccount?.authenticated]);
  const selectedModel = liveAiModels.length
    ? liveAiModels.find((model) => model.id === state.aiModel)
    : aiModels.find((model) => model.id === state.aiModel);
  const reasoningEfforts = selectedModel?.supported_reasoning_efforts
    ?? (modelListStatus === "live-missing"
      ? [state.aiReasoningEffort]
      : selectedProvider === "codex" || selectedProvider === "deepseek"
      ? (["low", "medium", "high", "xhigh", "max"] as const)
      : (["high"] as const));
  // A model without an adjustable effort level has nothing to choose, so the
  // control is hidden instead of offering a single fixed option.
  const showReasoningEffort = selectedProvider === "codex" || reasoningEfforts.length > 1;
  const effortLabel = (effort: string) => ({ low: "Light", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" }[effort] ?? effort);
  const selectModel = (modelId: string) => {
    modelChoiceExplicit.current = true;
    currentModel.current = modelId;
    const model = liveAiModels.find((candidate) => candidate.id === modelId) ?? aiModels.find((candidate) => candidate.id === modelId);
    const nextCatalogStatus: AiModelCatalogStatus = selectedProvider === "claude_account" || isAccountCli(selectedProvider)
      ? "idle"
      : liveAiModels.length > 0
      ? selectedProvider === "free" || liveAiModels.some((candidate) => candidate.id === modelId) ? "live" : "live-missing"
      : modelListStatus;
    update({
      aiModel: modelId,
      aiModelChoiceExplicit: true,
      aiReasoningEffort: model?.default_reasoning_effort ?? "high",
      aiModelCatalogStatus: nextCatalogStatus,
      aiAccount: null,
      codexAnalysis: undefined,
      codexAnalysisRecord: undefined,
      semanticComponentRecommendations: undefined,
    });
    setModelListStatus(nextCatalogStatus);
  };
  const selectProvider = (provider: AiProviderId) => {
    if (openRouterPending && provider !== "openrouter") void cancelOpenRouterSignIn();
    const pendingClaudeLogin = activeClaudeLoginId.current;
    if (pendingClaudeLogin && provider !== "claude_account") {
      activeClaudeLoginId.current = undefined;
      setClaudeLoginPending(false);
      void cancelClaudeLogin(pendingClaudeLogin);
    }
    update({
      ...providerSelectionPatch(provider, profiles),
      meshSelected: state.meshSelected,
      meshMotionLibrary: state.meshMotionLibrary !== false,
      transactionError: undefined,
    });
    setAiKeyDraft("");
  };
  const account = state.codexAccount;
  const signIn = async (mode: "browser" | "device") => {
    if (!desktopRuntime) {
      update({ transactionError: "Open the installed desktop app to sign in." });
      return;
    }
    if (state.codexLoginPending && state.codexLogin?.login_id) {
      await cancelCodexLogin(state.codexLogin.login_id);
    }
    update({
      codexLoginPending: true,
      codexAccount: state.codexAccount ? { ...state.codexAccount, error: undefined } : state.codexAccount,
      transactionError: undefined,
    });
    const login = await startCodexLogin(mode);
    if (login) {
      activeCodexLoginId.current = login.login_id ?? undefined;
      update({ codexLogin: login, codexLoginPending: Boolean(login.login_id), transactionError: login.error ?? undefined });
      const loginUrl = mode === "browser" ? login.auth_url : login.verification_url;
      if (loginUrl) {
        const opened = await openCodexLoginUrlResult(loginUrl);
        if (opened.error) update({ transactionError: `${opened.error} Use the sign-in link shown below.` });
      }
      if (login.login_id) {
        const loginId = login.login_id;
        void waitForCodexLoginResult(loginId).then(({ value: accountStatus, error }) => {
          if (activeCodexLoginId.current !== loginId) return;
          activeCodexLoginId.current = undefined;
          update({ codexLoginPending: false, codexAccount: accountStatus ?? state.codexAccount ?? null, transactionError: error ?? accountStatus?.error ?? undefined });
        });
      }
    }
    else update({ codexLoginPending: false, transactionError: "Codex sign-in could not be started." });
  };
  const refresh = async () => {
    const next = await readCodexAccount();
    if (next) update({ codexAccount: next, transactionError: next.error ?? undefined });
    else if (isTauriRuntime()) update({ codexAccount: { available: false, authenticated: false, auth_mode: "", usage_limited: false, error: "Codex could not be reached." } });
  };
  const cancel = async () => {
    const loginId = state.codexLogin?.login_id;
    if (loginId && await cancelCodexLogin(loginId)) {
      if (activeCodexLoginId.current === loginId) activeCodexLoginId.current = undefined;
      update({ codexLoginPending: false, transactionError: "Codex login cancelled. You can retry or use the device-code flow." });
    }
  };
  const openLoginUrl = async (url: string) => {
    const result = await openCodexLoginUrlResult(url);
    update({ transactionError: result.error });
  };
  const signOut = async () => {
    activeCodexLoginId.current = undefined;
    const result = await logoutCodexResult();
    const next = await readCodexAccount();
    update({
      codexLoginPending: false,
      codexAccount: next,
      codexAnalysis: undefined,
      codexAnalysisRecord: undefined,
      semanticComponentRecommendations: undefined,
      maintenanceCodexAnalysisRecord: undefined,
      transactionError: result.error ?? undefined,
    });
  };
  const refreshProvider = async () => {
    const next = await readAiAccount(selectedProvider, state.aiModel, state.aiReasoningEffort, state.aiEndpoint);
    // The card shows the service's answer itself, so no banner repeats it.
    if (next) update({ aiAccount: next, transactionError: undefined });
    else if (isTauriRuntime()) update({ aiAccount: { available: false, authenticated: false, provider: selectedProvider, model: state.aiModel, auth_mode: "unconfigured", usage_limited: false, error: "The selected provider could not be reached by the desktop bridge." } });
  };
  const connectProvider = async () => {
    setTriedConnect(connectAsked);
    setProviderChecking(true);
    try {
      if (aiKeyDraft.trim()) {
        const credential = aiKeyDraft;
        setAiKeyDraft("");
        const stored = await storeAiProviderCredential(selectedProvider, credential);
        if (!stored) {
          update({ transactionError: `The ${selectedLabel} credential could not be stored. No project files were changed.` });
          return;
        }
      }
      // The check runs at once, for a fresh key too.
      await refreshProvider();
    } finally {
      setProviderChecking(false);
    }
  };
  const removeProviderCredential = async () => {
    if (await removeAiProviderCredential(selectedProvider)) {
      update({ aiAccount: null, transactionError: undefined });
    } else {
      update({ transactionError: `The ${selectedLabel} credential was not removed; no project files were changed.` });
    }
  };
  const signInWithOpenRouter = async () => {
    setOpenRouterPending(true);
    const result = await openRouterSignIn();
    setOpenRouterPending(false);
    if (currentProvider.current !== "openrouter") return;
    update({ aiAccount: null, transactionError: result.value ? undefined : result.error ?? "OpenRouter sign-in did not finish. No project files were changed." });
  };
  const openProviderAccount = async () => {
    if (!profile?.account_url) return;
    const result = await openExternalUrlResult(profile.account_url);
    update({ transactionError: result.error });
  };
  // A stored or typed key that the service could not confirm is saved, not connected.
  const unchecked = state.aiAccount?.auth_mode === UNCHECKED_AUTH_MODE;
  // Nothing is called wrong before Connect. Only the service's own answer about a stored key shows without it.
  const connectAsked = JSON.stringify([selectedProvider, state.aiModel, state.aiEndpoint]);
  const connectTried = triedConnect === connectAsked;
  const showProviderError = assistantMode(selectedProvider) !== "apikey" || connectTried
    || Boolean(profile?.requires_credential && SERVICE_ANSWER.test(state.aiAccount?.error ?? ""));
  const providerStatus = state.aiAccount?.authenticated
    ? unchecked
      ? `${profile?.requires_credential ? "Key" : "Address"} saved. It is checked when you continue.`
      : `${selectedLabel} is connected.`
    : showProviderError && state.aiAccount?.error && !state.aiAccount.error.toLowerCase().includes("credential is not available") && !(providerNeedsManualDetails && !state.aiModel.trim())
      ? state.aiAccount.error
      : providerNeedsManualDetails
        ? `Enter the ${selectedLabel} details and connect.`
        : selectedProvider === "openrouter"
          ? "Sign in with OpenRouter, or paste an OpenRouter API key."
          : `Paste your ${keyOwnerLabel} API key to connect.`;
  useEffect(() => () => {
    const loginId = activeClaudeLoginId.current;
    activeClaudeLoginId.current = undefined;
    if (loginId) void cancelClaudeLogin(loginId);
  }, []);
  const claudeAccount = selectedProvider === "claude_account" ? state.aiAccount : null;
  const claudeNotInstalled = Boolean(claudeAccount && !claudeAccount.available && claudeAccount.error?.includes("not installed"));
  const refreshClaude = async () => {
    const next = await readAiAccount("claude_account", state.aiModel, state.aiReasoningEffort, "");
    if (currentProvider.current !== "claude_account") return;
    if (next) update({ aiAccount: next, transactionError: undefined });
    else if (isTauriRuntime()) update({ aiAccount: { available: false, authenticated: false, provider: "claude_account", model: state.aiModel, auth_mode: "claude_account", usage_limited: false, error: "Claude Code could not be reached. Choose Check again." } });
  };
  const signInClaude = async () => {
    if (!desktopRuntime) {
      update({ transactionError: "Open the installed desktop app to sign in." });
      return;
    }
    const previous = activeClaudeLoginId.current;
    if (previous) await cancelClaudeLogin(previous);
    setClaudeLoginPending(true);
    update({ transactionError: undefined });
    const started = await startClaudeLogin();
    if (!started.value) {
      setClaudeLoginPending(false);
      update({ transactionError: started.error ?? "Claude sign-in could not be started." });
      return;
    }
    const loginId = started.value;
    activeClaudeLoginId.current = loginId;
    const { value, error } = await waitForClaudeLoginResult(loginId, state.aiModel);
    if (activeClaudeLoginId.current !== loginId || currentProvider.current !== "claude_account") return;
    activeClaudeLoginId.current = undefined;
    setClaudeLoginPending(false);
    update({ aiAccount: value ?? state.aiAccount, transactionError: error ?? (value && !value.authenticated ? value.error ?? undefined : undefined) });
  };
  const cancelClaude = async () => {
    const loginId = activeClaudeLoginId.current;
    activeClaudeLoginId.current = undefined;
    setClaudeLoginPending(false);
    if (loginId) await cancelClaudeLogin(loginId);
    update({ transactionError: "Claude sign-in cancelled. You can try again." });
  };
  const signOutClaude = async () => {
    const result = await logoutClaudeResult();
    const next = await readAiAccount("claude_account", state.aiModel, state.aiReasoningEffort, "");
    if (currentProvider.current !== "claude_account") return;
    update({
      aiAccount: next,
      codexAnalysis: undefined,
      codexAnalysisRecord: undefined,
      semanticComponentRecommendations: undefined,
      maintenanceCodexAnalysisRecord: undefined,
      transactionError: result.error ?? undefined,
    });
  };
  const openClaudeSetup = async () => {
    if (!profile?.account_url) return;
    const result = await openExternalUrlResult(profile.account_url);
    update({ transactionError: result.error });
  };
  // With a key or a local model the card shows the service's own words once, beside Connect.
  const assistantProblem = assistantMode(selectedProvider) === "apikey" && !state.aiAccount?.usage_limited ? undefined : assistantProblemMessage(state);
  return <div className="home-grid welcome-screen">
  <AssistantCard
    state={state}
    update={update}
    profiles={profiles}
    profile={profile}
    selectedProvider={selectedProvider}
    selectedLabel={selectedLabel}
    keyOwnerLabel={keyOwnerLabel}
    providerStatus={providerStatus}
    providerChecking={providerChecking}
    showProviderError={showProviderError}
    desktopRuntime={desktopRuntime}
    aiModels={aiModels}
    modelListStatus={modelListStatus}
    reasoningEfforts={reasoningEfforts}
    showReasoningEffort={showReasoningEffort}
    effortLabel={effortLabel}
    providerNeedsManualDetails={providerNeedsManualDetails}
    assistantProblem={assistantProblem}
    aiKeyDraft={aiKeyDraft}
    setAiKeyDraft={setAiKeyDraft}
    claudeAccount={claudeAccount}
    claudeLoginPending={claudeLoginPending}
    claudeNotInstalled={claudeNotInstalled}
    openRouterPending={openRouterPending}
    onSelectProvider={selectProvider}
    onSelectModel={selectModel}
    onReasoningEffort={(effort) => update({ aiReasoningEffort: effort as WizardState["aiReasoningEffort"], aiAccount: null, codexAnalysis: undefined, codexAnalysisRecord: undefined })}
    onConnectProvider={connectProvider}
    onRemoveCredential={removeProviderCredential}
    onOpenProviderAccount={openProviderAccount}
    onSignInWithOpenRouter={signInWithOpenRouter}
    onCancelOpenRouter={cancelOpenRouterSignIn}
    onRefreshClaude={refreshClaude}
    onSignInClaude={signInClaude}
    onCancelClaude={cancelClaude}
    onSignOutClaude={signOutClaude}
    onOpenClaudeSetup={openClaudeSetup}
    onSignInCodex={signIn}
    onCancelCodex={cancel}
    onRefreshCodex={refresh}
    onSignOutCodex={signOut}
    onOpenCodexLoginUrl={openLoginUrl}
    onOpenExternal={(url) => { void openExternalUrlResult(url).then((result) => update({ transactionError: result.error })); }}
  />
  {variant !== "settings" && <><HomeCard icon="folder" className="home-manage" labelId="home-manage-label" label="Already set up" title="Manage a mod" line="Update, repair or recover a mod this app set up before. No AI needed." action={<button type="button" className="button secondary" onClick={() => update({ ...clearedContext(state), screen: "identity", mode: "existing", recoveryEntry: false, identity: { ...DEFAULT_IDENTITY }, transaction: undefined, transactionError: undefined })}>Manage an existing project</button>} />
  </>}
  </div>;
}


function SemanticInputManifest({ state, analysis }: { state: WizardState; analysis?: WizardState["codexAnalysis"] }) {
  const source = state.sourceMode === "latest" ? "Latest resolved source" : `${state.sourceMode === "pinned_commit" ? "Pinned commit" : "Pinned release"}: ${state.pinnedRef || "Not selected"}`;
  return <details className="analysis-input-manifest">
    <summary>{analysis ? "Approved semantic input" : "Analysis input preview"}</summary>
    <div className="manifest-details">
      <div><strong>Mode</strong><span>{analysis?.mode === "existing_project_semantics" ? "Existing project semantics" : "New project identity"}</span></div>
      <div><strong>Brief</strong><span>{state.description || "No description entered"}</span></div>
      <div><strong>Source</strong><span>{source}</span></div>
      <div><strong>Constraints</strong><span>Project ID must match <code>{"^[a-z][a-z0-9_]{1,63}$"}</code>.</span></div>
      <div><strong>Evidence</strong><span>{analysis?.mode === "existing_project_semantics" ? "Approved scan findings only" : contextEvidence(state).length ? `${countLabel(contextEvidence(state).length, "added document")} only` : "No project files supplied for a new project"}</span></div>
    </div>
  </details>;
}

const DESCRIPTION_PLACEHOLDER = "A few sentences, for example: an Atlantis total conversion with a new island and its own focus trees.";

function Description({ state, update, updateDescription, updateIdentity }: { state: WizardState; update: (patch: Partial<WizardState>) => void; updateDescription: (description: string) => void; updateIdentity: (patch: Partial<ProjectIdentity>) => void }) {
  // Said once, early, so nobody is surprised later. There is nothing to do or to decide.
  const [installs, setInstalls] = useState<SetupRequirement[]>([]);
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    void checkToolsBeforeStart().then((items) => { if (active) setInstalls(items.filter((item) => item.status === "installs")); });
    return () => { active = false; };
  }, []);
  return <div className="stack narrow">{installs.length > 0 && <p className="muted" role="status">{setupInstallsSentence(installs)}</p>}<section className="panel form-panel"><Field label="Mod name" value={state.identity.displayName} onChange={(value) => updateIdentity({ displayName: value })} placeholder="For example, Atlantis Rising" /><label className="field"><span className="field-label">Description</span><textarea className="brief-input" aria-label="Mod description" placeholder={DESCRIPTION_PLACEHOLDER} value={state.description} onChange={(event) => updateDescription(event.target.value)} /></label><DescriptionWand description={state.description} assistantName={assistantLabel(state.aiProvider, state.aiProfiles)} onApply={updateDescription} draft={(note) => draftModDescription(state.aiProvider, state.aiModel, state.aiReasoningEffort, state.aiEndpoint, note)} /><p className="muted">The project ID, script prefix, namespace, tags, and initial folders are filled from these two fields. You can edit any generated value on the next screen.</p></section><ContextAttachments state={state} update={update} resetAnalysisOnChange /><SemanticInputManifest state={state} analysis={state.codexAnalysis} /></div>;
}

const CONTEXT_THUMBNAIL_SIZE = 600;
const CONTEXT_REFERENCE_MAX_EDGE = 1600;
const CONTEXT_REFERENCE_MAX_BYTES = 1024 * 1024;
const CONTEXT_COPY_LIMIT_BYTES = 4 * 1024 * 1024;

function contextPickOutcome(added: number, noun: string, refused: string[]): string | undefined {
  const parts: string[] = [];
  if (added) parts.push(`Added ${countLabel(added, noun)}.`);
  if (refused.length) parts.push(`Not added: ${refused.join("; ")}.`);
  return parts.length ? parts.join(" ") : undefined;
}

/** Optional documents and images that add context to setup. Documents can be
 * sent to the setup assistant and copied into the project; images can become
 * the thumbnail or saved visual references. */
export function ContextAttachments({ state, update, resetAnalysisOnChange = false }: { state: WizardState; update: (patch: Partial<WizardState>) => void; resetAnalysisOnChange?: boolean }) {
  const uid = useId();
  const documents = state.contextDocuments ?? [];
  const images = state.contextImages ?? [];
  const thumbnail = state.contextThumbnail;
  const thumbnailImage = thumbnail ? images.find((image) => image.id === thumbnail.attachmentId) : undefined;
  const [open, setOpen] = useState(documents.length + images.length > 0);
  const [message, setMessage] = useState<string>();
  const [picking, setPicking] = useState<"documents" | "images">();
  const [rendering, setRendering] = useState<string[]>([]);
  const latest = useRef(state);
  latest.current = state;
  const thumbnailRequest = useRef<string | undefined>(undefined);
  const addDocumentsButton = useRef<HTMLButtonElement>(null);
  const addImagesButton = useRef<HTMLButtonElement>(null);
  const summary = [documents.length ? countLabel(documents.length, "document") : "", images.length ? countLabel(images.length, "image") : ""].filter(Boolean).join(" · ");
  const contextChangedSinceAnalysis = !resetAnalysisOnChange && Boolean(state.codexAnalysis) && !sameIdSet(state.contextAnalysisDocumentIds ?? [], includedContextDocumentIds(state));
  const copyBytes = documents.filter((document) => document.keepCopy && document.copyable).reduce((total, document) => total + document.size, 0)
    + images.filter((image) => image.saveReference && image.referenceData).reduce((total, image) => total + base64ByteLength(image.referenceData ?? ""), 0);

  // Every context edit invalidates a prepared plan. On the description screen
  // a changed document set also discards the analysis, like a changed brief.
  const commit = (patch: Partial<WizardState>) => {
    const current = latest.current;
    const nextDocuments = patch.contextDocuments ?? current.contextDocuments ?? [];
    const analysisInputChanged = !sameIdSet(includedContextDocumentIds(current), includedContextDocumentIds({ contextDocuments: nextDocuments }));
    const resetAnalysis = resetAnalysisOnChange && analysisInputChanged && Boolean(current.codexAnalysis || current.codexAnalysisRecord);
    const next: Partial<WizardState> = { ...patch, plan: undefined, ...(resetAnalysis ? { codexAnalysis: undefined, codexAnalysisRecord: undefined, contextAnalysisDocumentIds: undefined } : {}) };
    latest.current = { ...current, ...next };
    update(next);
  };
  const markRendering = (id: string, active: boolean) => setRendering((current) => active ? [...current, id] : current.filter((item) => item !== id));
  const setDocument = (id: string, patch: Partial<ContextDocumentState>) => commit({ contextDocuments: (latest.current.contextDocuments ?? []).map((document) => document.id === id ? { ...document, ...patch } : document) });
  const patchImage = (id: string, patch: Partial<ContextImageState>) => {
    const current = latest.current.contextImages ?? [];
    if (!current.some((image) => image.id === id)) return;
    commit({ contextImages: current.map((image) => image.id === id ? { ...image, ...patch } : image) });
  };
  const renderReference = async (image: ContextImageState): Promise<string | undefined> => {
    markRendering(image.id, true);
    try {
      return await renderReferenceJpeg(image.data_url, CONTEXT_REFERENCE_MAX_EDGE, CONTEXT_REFERENCE_MAX_BYTES);
    } catch {
      setMessage(`${image.name} could not be prepared as a visual reference.`);
      return undefined;
    } finally {
      markRendering(image.id, false);
    }
  };
  const addDocuments = async () => {
    if (picking) return;
    setPicking("documents");
    setMessage(undefined);
    try {
      const result = await pickContextDocuments();
      if (!result.value) {
        setMessage(result.error ? `Documents could not be added: ${result.error}` : "Documents could not be added.");
        return;
      }
      if (result.value.cancelled) return;
      const current = latest.current.contextDocuments ?? [];
      const fresh = result.value.added.filter((document) => !current.some((known) => known.id === document.id)).map((document): ContextDocumentState => ({ ...document, includeInAnalysis: true, keepCopy: false }));
      if (fresh.length) commit({ contextDocuments: [...current, ...fresh] });
      setMessage(contextPickOutcome(fresh.length, "document", result.value.refused));
    } finally {
      setPicking(undefined);
    }
  };
  const addImages = async () => {
    if (picking) return;
    setPicking("images");
    setMessage(undefined);
    let fresh: ContextImageState[] = [];
    try {
      const result = await pickContextImages();
      if (!result.value) {
        setMessage(result.error ? `Images could not be added: ${result.error}` : "Images could not be added.");
        return;
      }
      if (result.value.cancelled) return;
      const current = latest.current.contextImages ?? [];
      fresh = result.value.added.filter((image) => !current.some((known) => known.id === image.id)).map((image): ContextImageState => ({ ...image, saveReference: true }));
      if (fresh.length) commit({ contextImages: [...current, ...fresh] });
      setMessage(contextPickOutcome(fresh.length, "image", result.value.refused));
    } finally {
      setPicking(undefined);
    }
    // New images are saved as visual references by default; one that cannot
    // be rendered is left unchecked instead of failing the plan later.
    for (const image of fresh) {
      const referenceData = await renderReference(image);
      const target = (latest.current.contextImages ?? []).find((candidate) => candidate.id === image.id);
      if (!target || !target.saveReference || target.referenceData) continue;
      patchImage(image.id, referenceData ? { referenceData } : { saveReference: false });
    }
  };
  const setSaveReference = async (image: ContextImageState, checked: boolean) => {
    if (rendering.includes(image.id)) return;
    if (!checked) {
      patchImage(image.id, { saveReference: false, referenceData: undefined });
      return;
    }
    const referenceData = await renderReference(image);
    if (referenceData) patchImage(image.id, { saveReference: true, referenceData });
  };
  const chooseThumbnail = async (image?: ContextImageState) => {
    thumbnailRequest.current = image?.id;
    if (!image) {
      commit({ contextThumbnail: undefined });
      return;
    }
    const renderingId = `thumbnail:${image.id}`;
    markRendering(renderingId, true);
    try {
      const png = await renderCoverPng(image.data_url, CONTEXT_THUMBNAIL_SIZE);
      if (thumbnailRequest.current !== image.id || !(latest.current.contextImages ?? []).some((candidate) => candidate.id === image.id)) return;
      commit({ contextThumbnail: { attachmentId: image.id, png } });
    } catch {
      setMessage(`${image.name} could not be used as the thumbnail.`);
    } finally {
      markRendering(renderingId, false);
    }
  };
  const removeDocument = async (document: ContextDocumentState) => {
    await forgetContextAttachment(document.id);
    commit({ contextDocuments: (latest.current.contextDocuments ?? []).filter((candidate) => candidate.id !== document.id) });
    setMessage(`Removed ${document.name}.`);
    addDocumentsButton.current?.focus();
  };
  const removeImage = async (image: ContextImageState) => {
    await forgetContextAttachment(image.id);
    const current = latest.current;
    if (thumbnailRequest.current === image.id) thumbnailRequest.current = undefined;
    commit({
      contextImages: (current.contextImages ?? []).filter((candidate) => candidate.id !== image.id),
      ...(current.contextThumbnail?.attachmentId === image.id ? { contextThumbnail: undefined } : {}),
    });
    setMessage(`Removed ${image.name}.`);
    addImagesButton.current?.focus();
  };
  const reviewAgain = () => update({ codexAnalysis: undefined, codexAnalysisRecord: undefined, semanticComponentRecommendations: undefined, contextAnalysisDocumentIds: undefined, plan: undefined, transactionError: undefined });

  return <details className="panel context-attachments" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Add context (optional){summary && <span className="context-summary"> · {summary}</span>}</summary>
    <div className="context-body">
      <p className="muted context-intro">Documents help the setup assistant understand the mod. Images can become the thumbnail or visual references.</p>
      {contextChangedSinceAnalysis && <div className="callout review context-note"><span>The context changed. Run the review again to use it.</span><button type="button" className="text-button" onClick={reviewAgain}>Review again</button></div>}
      <section className="context-section" aria-labelledby={`${uid}-documents`}>
        <div className="context-section-heading"><h3 id={`${uid}-documents`}>Documents</h3><button ref={addDocumentsButton} type="button" className="button" aria-busy={picking === "documents" || undefined} onClick={() => void addDocuments()}>{picking === "documents" ? "Adding documents…" : "Add documents…"}</button></div>
        {documents.length > 0 && <ul className="context-list">{documents.map((document) => {
          const nameId = `${uid}-${document.id}-name`;
          const copyReasonId = `${uid}-${document.id}-copy`;
          return <li className="context-document" key={document.id}>
            <div className="context-name"><strong id={nameId}>{document.name}</strong><small>{formatScanBytes(document.size)}{document.truncated ? " · Shortened" : ""}{document.redacted ? " · Some lines hidden" : ""}</small></div>
            <label className="context-check"><input type="checkbox" checked={document.includeInAnalysis} aria-describedby={nameId} onChange={(event) => setDocument(document.id, { includeInAnalysis: event.target.checked })} /><span>Use as context</span></label>
            <label className="context-check"><input type="checkbox" checked={document.copyable && document.keepCopy} disabled={!document.copyable} aria-describedby={document.copyable ? nameId : `${nameId} ${copyReasonId}`} onChange={(event) => setDocument(document.id, { keepCopy: event.target.checked })} /><span>Keep a copy in docs/reference</span></label>
            {!document.copyable && <small className="context-reason" id={copyReasonId}>{document.redacted ? "Not copied because some lines were hidden." : "Too large to copy (over 256 KB)."}</small>}
            <button type="button" className="text-button" aria-label={`Remove ${document.name}`} onClick={() => void removeDocument(document)}>Remove</button>
          </li>;
        })}</ul>}
      </section>
      <section className="context-section" aria-labelledby={`${uid}-images`}>
        <div className="context-section-heading"><h3 id={`${uid}-images`}>Images</h3><button ref={addImagesButton} type="button" className="button" aria-busy={picking === "images" || undefined} onClick={() => void addImages()}>{picking === "images" ? "Adding images…" : "Add images…"}</button></div>
        {images.length > 0 && <>
          <div className="context-thumbnail-row">
            {thumbnail && <img className="context-thumbnail-result" src={base64DataUrl(thumbnail.png, "image/png")} alt={`Thumbnail preview${thumbnailImage ? ` from ${thumbnailImage.name}` : ""}`} width={120} height={120} />}
            <div className="context-thumbnail-copy">
              <label className="context-check"><input type="radio" name={`${uid}-thumbnail`} checked={!thumbnail} onChange={() => void chooseThumbnail(undefined)} /><span>No thumbnail from images</span></label>
              {thumbnail && state.mode === "existing" && <small className="muted">You can keep or replace the current thumbnail when reviewing changes.</small>}
            </div>
          </div>
          <ul className="context-image-grid">{images.map((image) => {
            const nameId = `${uid}-${image.id}-name`;
            return <li className="context-image" key={image.id}>
              <img src={image.data_url} alt={image.name} />
              <div className="context-name"><strong id={nameId}>{image.name}</strong><small>{formatScanBytes(image.size)}</small></div>
              <label className="context-check"><input type="radio" name={`${uid}-thumbnail`} checked={thumbnail?.attachmentId === image.id} aria-describedby={nameId} aria-busy={rendering.includes(`thumbnail:${image.id}`) || undefined} onChange={() => void chooseThumbnail(image)} /><span>Use as thumbnail</span></label>
              <label className="context-check"><input type="checkbox" checked={image.saveReference} aria-describedby={nameId} aria-busy={rendering.includes(image.id) || undefined} onChange={(event) => void setSaveReference(image, event.target.checked)} /><span>Save as visual reference</span></label>
              <button type="button" className="text-button" aria-label={`Remove ${image.name}`} onClick={() => void removeImage(image)}>Remove</button>
            </li>;
          })}</ul>
        </>}
      </section>
      {copyBytes > CONTEXT_COPY_LIMIT_BYTES && <p className="callout review">Saved copies are larger than 4 MB together. Keep fewer copies.</p>}
      <p className="muted context-message" role="status" aria-live="polite">{message}</p>
    </div>
  </details>;
}

const PROPOSAL_LABELS: Record<string, string> = {
  display_name: "Mod name",
  project_id: "Project ID",
  script_prefix: "Script prefix",
  primary_namespace: "Primary namespace",
  project_description: "Description",
  descriptor_tags: "Descriptor tags",
  folder_profile: "Initial folders",
  agents_profile: "Project guidance",
  localisation_convention: "Localisation style",
  documentation_convention: "Documentation style",
};

function formatProposalValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.every((item) => typeof item === "string")) return value.join(", ");
  return JSON.stringify(value);
}

function proposalValueForState(state: WizardState, proposal: { key: string; value: unknown }): string | string[] {
  switch (proposal.key as SemanticProposalKey) {
    case "display_name": return state.identity?.displayName ?? formatProposalValue(proposal.value);
    case "project_id": return state.identity?.projectId ?? formatProposalValue(proposal.value);
    case "script_prefix": return state.identity?.scriptPrefix ?? formatProposalValue(proposal.value);
    case "primary_namespace": return state.identity?.primaryNamespace ?? formatProposalValue(proposal.value);
    case "project_description": return state.description ?? formatProposalValue(proposal.value);
    case "descriptor_tags": return state.identity?.descriptorTags ?? proposalStrings(state.codexAnalysis, "descriptor_tags", []);
    case "folder_profile": return state.folderProfile ?? proposalStrings(state.codexAnalysis, "folder_profile", []);
    case "agents_profile": return state.conventions?.agents_profile ?? proposalString(state.codexAnalysis, "agents_profile", DEFAULT_SEMANTIC_CONVENTIONS.agents_profile);
    case "localisation_convention": return state.conventions?.localisation_convention ?? proposalString(state.codexAnalysis, "localisation_convention", DEFAULT_SEMANTIC_CONVENTIONS.localisation_convention);
    case "documentation_convention": return state.conventions?.documentation_convention ?? proposalString(state.codexAnalysis, "documentation_convention", DEFAULT_SEMANTIC_CONVENTIONS.documentation_convention);
    default: return formatProposalValue(proposal.value);
  }
}

interface CodexReviewProps {
  state: WizardState;
  update?: (patch: Partial<WizardState>) => void;
  updateIdentity?: (patch: Partial<ProjectIdentity>) => void;
  updateDescription?: (description: string, preserveAnalysis?: boolean) => void;
  onConfirmAnalysis: () => Promise<unknown>;
  /** The identity summary's Next confirms instead of a second button. */
  hideConfirm?: boolean;
}

function CodexReview({ state, update, updateIdentity, updateDescription, onConfirmAnalysis, hideConfirm }: CodexReviewProps) {
  const analysis = state.codexAnalysis;
  const [draftValues, setDraftValues] = useState<Record<string, string | string[]>>({});
  const [confirmPending, setConfirmPending] = useState(false);
  if (!analysis) return null;
  const confirmedFields = new Set(state.codexAnalysisRecord?.confirmed_fields ?? []);
  const confirmed = analysisConfirmed(state);
  const providerLabel = assistantLabel(state.aiProvider, state.aiProfiles);
  const setProposalValue = (proposal: { key: string; value: unknown }, typed: string | string[]) => {
    const key = proposal.key as SemanticProposalKey;
    const value = typeof typed === "string" && ["project_id", "script_prefix", "primary_namespace"].includes(key) ? asIdentifier(typed) : typed;
    setDraftValues((current) => ({ ...current, [key]: value }));
    const markEdited = () => update?.({ semanticProposalOverrides: semanticProposalOverrideSet(state, key), codexAnalysisRecord: unconfirmedRecord(state.codexAnalysisRecord), transactionError: undefined });
    switch (key) {
      case "display_name": updateIdentity?.({ displayName: String(value) }); break;
      case "project_id": updateIdentity?.({ projectId: String(value) }); break;
      case "script_prefix": updateIdentity?.({ scriptPrefix: String(value) }); break;
      case "primary_namespace": updateIdentity?.({ primaryNamespace: String(value) }); break;
      case "project_description": updateDescription?.(String(value), true); break;
      case "descriptor_tags": updateIdentity?.({ descriptorTags: Array.isArray(value) ? value : String(value).split(",").map((item) => item.trim()).filter(Boolean) }); break;
      case "folder_profile": update?.({ folderProfile: Array.isArray(value) ? value : String(value).split(",").map((item) => item.trim()).filter(Boolean) }); break;
      case "agents_profile":
      case "localisation_convention":
      case "documentation_convention": {
        const conventions = { ...conventionsFromAnalysis(state.codexAnalysis, state.conventions), [key]: String(value) } as SemanticConventions;
        update?.({ conventions });
        break;
      }
      default: break;
    }
    markEdited();
  };
  const confirm = async () => {
    if (confirmPending || confirmed) return;
    setConfirmPending(true);
    try {
      await onConfirmAnalysis();
    } finally {
      setConfirmPending(false);
    }
  };
  return <section className="panel proposal-review" aria-label={`${providerLabel} proposal review`}>
    <div className="list-row"><div><strong>{confirmed ? `${providerLabel} suggestions confirmed` : `Suggested by ${providerLabel}`}{state.aiAnsweredBy ? ` (${answeredByName(state.aiAnsweredBy)})` : ""}</strong><span>{analysis.project_summary}</span></div><Status label={confirmed ? "Confirmed" : hideConfirm ? "Not confirmed yet" : "Review required"} tone={confirmed ? "pass" : hideConfirm ? "info" : "review"} /></div>
    {analysis.mode === "new_project_identity" && <SemanticInputManifest state={state} analysis={analysis} />}
    <details open={!confirmed}><summary>{analysis.proposals.length} suggested values</summary><div className="manifest-details proposal-list">{analysis.proposals.map((proposal) => {
      const label = PROPOSAL_LABELS[proposal.key] ?? proposal.key.replaceAll("_", " ");
      const value = draftValues[proposal.key] ?? proposalValueForState(state, proposal);
      const reasonId = `proposal-${proposal.key}-reason`;
      const inputId = `proposal-${proposal.key}`;
      const inputValue = Array.isArray(value) ? value.join(", ") : value;
      return <div className="proposal-row" key={proposal.key}>
        <div className="proposal-heading"><label className="proposal-label" htmlFor={inputId}>{label}</label><span className="proposal-state">{confirmedFields.has(proposal.key) ? "Confirmed" : "Suggested"}</span>{proposal.confidence < 0.8 && <span className="proposal-low-confidence">Low confidence ({Math.round(proposal.confidence * 100)}%)</span>}</div>
        {proposal.key === "project_description" ? <textarea id={inputId} className="text-input proposal-editor" value={inputValue} aria-describedby={reasonId} onChange={(event) => setProposalValue(proposal, event.target.value)} /> : <input id={inputId} className="text-input proposal-editor" value={inputValue} aria-describedby={reasonId} onChange={(event) => setProposalValue(proposal, event.target.value)} />}
        <output className="visually-hidden" aria-label={`Current ${label}`}>{inputValue}</output>
        <details className="proposal-evidence"><summary>Why this was suggested</summary><div id={reasonId}><p>{proposal.reason}</p>{proposal.evidence_refs.length > 0 && <p>Evidence references: {proposal.evidence_refs.join(", ")}</p>}</div></details>
      </div>;
    })}</div></details>
    {analysis.warnings.length > 0 && <div className="analysis-notes" role="note" aria-labelledby="analysis-notes-title"><strong id="analysis-notes-title">Before you continue</strong><ul>{analysis.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></div>}
    {!confirmed && !hideConfirm && <div className="proposal-actions"><button type="button" className="button primary" onClick={() => void confirm()} disabled={confirmPending} aria-busy={confirmPending || undefined}>{confirmPending ? "Confirming suggestions…" : `Confirm ${providerLabel} suggestions`}</button></div>}
  </section>;
}

function RecoveryProjectPicker({ state, updateIdentity, onPickProjectFolder }: { state: WizardState; updateIdentity: (patch: Partial<ProjectIdentity>) => void; onPickProjectFolder: () => Promise<FolderSelection | null> }) {
  const [message, setMessage] = useState<string>();
  const [pendingSelection, setPendingSelection] = useState<FolderSelection>();
  const choose = async () => {
    setMessage(undefined);
    setPendingSelection(undefined);
    const selected = await onPickProjectFolder();
    if (selected?.path && selected.error) {
      setPendingSelection(selected);
      setMessage(`Launcher discovery needs review: ${selected.error}`);
    } else if (selected?.path) updateIdentity({
        projectRoot: selected.path,
        launcherDescriptorPath: selected.launcher_descriptor_path ?? undefined,
      });
    else if (selected?.error) setMessage(`The selected folder could not be used: ${selected.error}`);
    else setMessage("No folder selected.");
  };
  return <div className="stack narrow"><section className="panel form-panel"><p className="muted">Check an existing setup, repair missing files, add workflows, or remove managed files without connecting an AI provider.</p><Field label="Project folder" value={state.identity.projectRoot} placeholder="Choose an installed project folder" onChange={(value) => { setPendingSelection(undefined); updateIdentity({ projectRoot: value, launcherDescriptorPath: undefined }); }} action="Browse" onAction={() => void choose()} />{pendingSelection?.path && <button type="button" className="button secondary" onClick={() => { updateIdentity({ projectRoot: pendingSelection.path ?? "", launcherDescriptorPath: undefined }); setPendingSelection(undefined); setMessage("Maintenance will continue without an external launcher file."); }}>Scan without launcher file</button>}{state.identity.launcherDescriptorPath && <div className="path-preview" role="status"><p className="muted"><strong>Launcher candidate:</strong> <code>{state.identity.launcherDescriptorPath}</code></p><p className="muted">Its path points to this project, so maintenance uses it. Leave it out only if it belongs to another mod.</p><button type="button" className="button secondary" onClick={() => { updateIdentity({ launcherDescriptorPath: undefined }); setMessage("Maintenance will continue without an external launcher file."); }}>Scan without launcher file</button></div>}{message && <p className="muted" role="status">{message}</p>}</section></div>;
}

function ExistingProjectPicker({ state, updateIdentity, onPickProjectFolder }: { state: WizardState; updateIdentity: (patch: Partial<ProjectIdentity>) => void; onPickProjectFolder: () => Promise<FolderSelection | null> }) {
  const [message, setMessage] = useState<string>();
  const [pendingSelection, setPendingSelection] = useState<FolderSelection>();
  const choose = async () => {
    setMessage(undefined);
    setPendingSelection(undefined);
    const selected = await onPickProjectFolder();
    if (selected?.path && selected.error) {
      setPendingSelection(selected);
      setMessage(`Launcher discovery needs review: ${selected.error}`);
    } else if (selected?.path) {
      updateIdentity({
        projectRoot: selected.path,
        launcherDescriptorPath: selected.launcher_descriptor_path ?? undefined,
      });
    }
    else if (selected?.error) setMessage(`The selected folder could not be used: ${selected.error}`);
    else setMessage("No folder selected.");
  };
  return <div className="stack narrow"><section className="panel form-panel"><Field label="Project folder" value={state.identity.projectRoot} placeholder="Choose an existing mod project" onChange={(value) => { setPendingSelection(undefined); updateIdentity({ projectRoot: value, launcherDescriptorPath: undefined }); }} action="Browse" onAction={() => void choose()} />{pendingSelection?.path && <button type="button" className="button secondary" onClick={() => { updateIdentity({ projectRoot: pendingSelection.path ?? "", launcherDescriptorPath: undefined }); setPendingSelection(undefined); setMessage("The scan will continue without an external launcher file."); }}>Scan without launcher file</button>}{state.identity.launcherDescriptorPath && <div className="path-preview" role="status"><p className="muted"><strong>Launcher candidate:</strong> <code>{state.identity.launcherDescriptorPath}</code></p><p className="muted">Its path points to this mod, so the scan uses it. Leave it out only if it belongs to another mod.</p><button type="button" className="button secondary" onClick={() => { updateIdentity({ launcherDescriptorPath: undefined }); setMessage("The scan will continue without an external launcher file."); }}>Scan without launcher file</button></div>}{message && <p className="muted" role="status">{message}</p>}</section></div>;
}

export function Identity({ state, update, updateIdentity, updateDescription, onPickProjectFolder, onPickLauncherFolder, onConfirmAnalysis }: { state: WizardState; update: (patch: Partial<WizardState>) => void; updateIdentity: (patch: Partial<ProjectIdentity>) => void; updateDescription?: (description: string, preserveAnalysis?: boolean) => void; onPickProjectFolder: () => Promise<FolderSelection | null>; onPickLauncherFolder: () => Promise<FolderSelection | null>; onConfirmAnalysis: () => Promise<void> }) {
  const [selectedPreview, setSelectedPreview] = useState<GeneratedArtifactPreview>();
  const [previewMessage, setPreviewMessage] = useState<string>();
  const [previewPending, setPreviewPending] = useState(false);
  const [folderMessage, setFolderMessage] = useState<string>();
  const previewReady = Boolean(state.identity.projectRoot.trim())
    && (!isTauriRuntime() || Boolean(state.codexAnalysisRecord?.confirmed_fields.length));
  const showPreview = async (componentId: string) => {
    if (!previewReady || previewPending) return;
    setPreviewPending(true);
    setPreviewMessage("Preparing preview…");
    try {
      const result = await previewDescriptorsResult(state);
      if (!result.value) {
        setSelectedPreview(undefined);
        setPreviewMessage(result.error ?? "The preview could not be prepared. Nothing was changed.");
        return;
      }
      const artifact = result.value.find((candidate) => candidate.component_id === componentId);
      setSelectedPreview(artifact);
      setPreviewMessage(artifact ? undefined : "That generated file is not available in this setup.");
    } catch {
      setSelectedPreview(undefined);
      setPreviewMessage("The preview stopped unexpectedly. Nothing was changed; try again.");
    } finally {
      setPreviewPending(false);
    }
  };
  const folderNameMismatch = projectFolderNameMismatch(state);
  const chooseFolder = async () => {
    setFolderMessage(undefined);
    const selected = state.mode === "new" ? await onPickLauncherFolder() : await onPickProjectFolder();
    if (selected?.path) {
      if (state.mode === "new") {
        const separator = selected.path.includes("\\") ? "\\" : "/";
        const modDirectory = selected.path.replace(/[\\/]+$/, "");
        updateIdentity({
          projectRoot: `${modDirectory}${separator}${state.identity.projectId}`,
          launcherDescriptorPath: `${modDirectory}${separator}${state.identity.projectId}.mod`,
        });
        update({
          projectPathsOverridden: true,
          projectPathStatus: "manual",
          projectPathMessage: `The project will be created in ${modDirectory}.`,
        });
      } else {
        updateIdentity({ projectRoot: selected.path });
      }
    } else if (selected?.error) {
      setFolderMessage(`The selected folder could not be used: ${selected.error}`);
    } else {
      setFolderMessage("No folder selected.");
    }
  };
  const chooseLauncherFolder = async () => {
    const selected = await onPickLauncherFolder();
    if (!selected?.path) return;
    const separator = selected.path.includes("\\") ? "\\" : "/";
    const modDirectory = selected.path.replace(/[\\/]+$/, "");
    updateIdentity({
      projectRoot: `${modDirectory}${separator}${state.identity.projectId || "project"}`,
      launcherDescriptorPath: `${modDirectory}${separator}${state.identity.projectId || "project"}.mod`,
    });
    update({
      projectPathsOverridden: true,
      projectPathStatus: "manual",
      projectPathMessage: `The project will be created in ${modDirectory}.`,
    });
  };
  if (state.recoveryEntry) {
    return <RecoveryProjectPicker state={state} updateIdentity={updateIdentity} onPickProjectFolder={onPickProjectFolder} />;
  }
  if (state.mode === "existing") {
    return <ExistingProjectPicker state={state} updateIdentity={updateIdentity} onPickProjectFolder={onPickProjectFolder} />;
  }
  // With a setup-assistant review on screen, identity values are edited in
  // that review only; repeating the same fields here would double the task.
  const reviewedIdentity = Boolean(state.codexAnalysis) && state.mode === "new";
  const review = state.codexAnalysis && <CodexReview state={state} update={update} updateIdentity={updateIdentity} updateDescription={updateDescription} onConfirmAnalysis={onConfirmAnalysis} hideConfirm={reviewedIdentity} />;
  const editor = <div className="two-column"><section className="panel form-panel"><p className="muted">{reviewedIdentity ? "Edit the suggested values above. Choose where the project is created and adjust advanced details here." : "Generated from the mod name and description. Edit any value when you want a different convention."}</p><div className="form-grid">
    {!reviewedIdentity && <>
    <Field label="Mod name" value={state.identity.displayName} onChange={(value) => updateIdentity({ displayName: value })} />
    <Field label="Project ID" value={state.identity.projectId} onChange={(value) => updateIdentity({ projectId: value })} mono />
    <Field label="Script prefix" value={state.identity.scriptPrefix ?? ""} onChange={(value) => updateIdentity({ scriptPrefix: value })} mono hint="Starts the names of your mod's scripts, so they never clash with the game's or another mod's." />
    <Field label="Primary namespace" value={state.identity.primaryNamespace ?? ""} onChange={(value) => updateIdentity({ primaryNamespace: value })} mono hint="The name your events are grouped under, usually the same as the prefix." />
    <fieldset className="field tag-picker"><legend className="field-label">Descriptor tags</legend><small className="field-hint">The categories the game launcher and the Workshop show for your mod.</small><div className="tag-options">{HOI4_DESCRIPTOR_TAGS.map((tag) => { const checked = state.identity.descriptorTags?.includes(tag) ?? false; return <label key={tag}><input type="checkbox" checked={checked} onChange={(event) => updateIdentity({ descriptorTags: event.target.checked ? [...(state.identity.descriptorTags ?? []), tag] : (state.identity.descriptorTags ?? []).filter((value) => value !== tag) })} /><span>{tag}</span></label>; })}</div></fieldset>
    <Field label="Initial folders" value={(state.folderProfile ?? []).join(", ")} placeholder="common, events, gfx, localisation/english, docs" onChange={(value) => update({ folderProfile: value.split(",").map((folder) => folder.trim()).filter(Boolean) })} />
    </>}
    <details><summary>Advanced project metadata</summary>
    <Field label="Author" value={state.identity.author} onChange={(value) => updateIdentity({ author: value })} />
    <Field label="Version" value={state.identity.version} onChange={(value) => updateIdentity({ version: value })} />
    <Field label="Supported game version" value={state.identity.supportedGameVersion} onChange={(value) => updateIdentity({ supportedGameVersion: value })} />
    <Field label="Default branch" value={state.identity.defaultBranch} onChange={(value) => updateIdentity({ defaultBranch: value })} />
    </details>
  </div><Field label="Project folder" value={state.identity.projectRoot} placeholder="Finding the HOI4 mod folder…" onChange={(value) => { updateIdentity({ projectRoot: value }); update({ projectPathsOverridden: true, projectPathStatus: "manual", projectPathMessage: "Using your project location." }); }} action="Change location" onAction={() => void chooseFolder()} mono />{state.projectPathMessage && <p className={state.projectPathStatus === "collision" || state.projectPathStatus === "unavailable" ? "callout review" : "muted"} role="status">{state.projectPathMessage}</p>}{folderMessage && <p className="muted" role="status">{folderMessage}</p>}{folderNameMismatch && <p className="callout review" role="status">{`The project folder must be named ${state.identity.projectId.trim()}, the project ID. `}<button type="button" className="text-button" onClick={() => updateIdentity({ projectRoot: folderNameMismatch.expected })}>{`Use ${folderNameMismatch.expected}`}</button></p>}<details><summary>Launcher file location</summary><p className="muted">The launcher file is named <code>{state.identity.projectId || "your_mod_id"}.mod</code> and sits beside the project folder, in the same folder.</p><Field label="Launcher descriptor path" value={state.identity.launcherDescriptorPath ?? ""} placeholder="Filled automatically" onChange={(value) => { updateIdentity({ launcherDescriptorPath: value }); update({ projectPathsOverridden: true, projectPathStatus: "manual", projectPathMessage: "Using your project location." }); }} action="Choose mod folder" onAction={() => void chooseLauncherFolder()} mono /></details></section><GeneratedFilesPreview state={state} ready={previewReady} pending={previewPending} selected={selectedPreview} message={previewMessage} onPreview={showPreview} /></div>;
  if (reviewedIdentity) {
    return <div className="stack"><IdentitySummary state={state} onChangeLocation={() => void chooseFolder()} folderMessage={folderMessage} /><details className="panel identity-edit"><summary>Edit details</summary><div className="stack">{review}{editor}</div></details></div>;
  }
  return <div className="stack">{review}{editor}</div>;
}

/** One card that says what will be created, so the usual answer is one click. */
export function IdentitySummary({ state, onChangeLocation, folderMessage }: { state: WizardState; onChangeLocation: () => void; folderMessage?: string }) {
  const identity = state.identity;
  const tags = identity.descriptorTags ?? [];
  const folders = state.folderProfile ?? [];
  const pathProblem = state.projectPathStatus === "collision" || state.projectPathStatus === "unavailable";
  return <section className="panel identity-summary" aria-label="Project summary">
    <div className="identity-summary-head"><h2 className="panel-title">{identity.displayName || "Your mod"}</h2>{state.codexAnalysis?.project_summary && <p><span className="identity-summary-source">Summary by Setup assistant</span>{state.codexAnalysis.project_summary}</p>}</div>
    <dl className="identity-summary-facts">
      <div><dt><Icon name="folder" size={24} />Project folder</dt><dd className="identity-summary-folder"><code className="identity-summary-path" title={identity.projectRoot || undefined}>{identity.projectRoot || "Finding the HOI4 mod folder…"}</code><button type="button" className="button secondary" onClick={onChangeLocation}>Change location</button></dd></div>
      <div><dt><Icon name="tag" size={24} />Project ID</dt><dd><code>{identity.projectId}</code></dd></div>
      <div><dt><Icon name="code" size={24} />Script prefix and namespace</dt><dd><code>{identity.scriptPrefix}</code>{identity.primaryNamespace !== identity.scriptPrefix && <> and <code>{identity.primaryNamespace}</code></>}</dd></div>
      <div><dt><Icon name="tags" size={24} />Descriptor tags</dt><dd>{tags.length ? tags.join(", ") : "None"}</dd></div>
      <div><dt><Icon name="list" size={24} />What will be created</dt><dd><ul className="identity-summary-files"><li><code>descriptor.mod</code> and the launcher file <code>{identity.projectId || "project"}.mod</code></li><li><code>thumbnail.png</code>, {state.contextThumbnail ? "from your chosen image" : "a placeholder you can replace"}</li>{folders.length > 0 && <li>Folders: {folders.join(", ")}</li>}</ul></dd></div>
    </dl>
    {state.projectPathMessage && <p className={pathProblem ? "callout review" : "muted"} role="status">{state.projectPathMessage}</p>}
    {folderMessage && <p className="muted" role="status">{folderMessage}</p>}
    {(state.codexAnalysis?.warnings ?? []).map((warning) => <p className="muted identity-summary-note" key={warning}>{warning}</p>)}
  </section>;
}

function GeneratedFilesPreview({ state, ready, pending, selected, message, onPreview }: { state: WizardState; ready: boolean; pending: boolean; selected?: GeneratedArtifactPreview; message?: string; onPreview: (componentId: string) => Promise<void> }) {
  const files = [
    { componentId: "project.descriptor", name: "descriptor.mod", detail: "Inside the project" },
    { componentId: "project.launcher_descriptor", name: `${state.identity.projectId || "project"}.mod`, detail: "HOI4 launcher file" },
    { componentId: "project.thumbnail", name: "thumbnail.png", detail: state.contextThumbnail ? "From your chosen image" : "Replaceable placeholder" },
  ];
  // The core preview renders the placeholder; the plan uses the chosen image.
  const chosenThumbnail = selected?.component_id === "project.thumbnail" && state.contextThumbnail ? base64DataUrl(state.contextThumbnail.png, "image/png") : undefined;
  const imageUrl = chosenThumbnail ?? (selected?.bytes?.length ? pngDataUrl(selected.bytes) : undefined);
  return <section className="panel generated-files-panel"><PanelTitle title="Generated files" />{files.map((file) => <div className="list-row" key={file.componentId}><div><strong>{file.name}</strong><span>{file.detail}</span></div><button type="button" className="text-button" disabled={!ready || pending} title={!ready ? "Confirm the generated details and project location first." : undefined} aria-expanded={selected?.component_id === file.componentId} onClick={() => void onPreview(file.componentId)}>{pending ? "Preparing…" : "Preview"}</button></div>)}{!ready && <p className="muted" role="status">Confirm the generated details and project location to enable previews.</p>}{message && <p className="muted" role="status">{message}</p>}{selected && <div className="artifact-preview" aria-live="polite"><div className="artifact-preview-heading"><strong>{selected.destination}</strong><button type="button" className="text-button" onClick={() => void onPreview(selected.component_id)}>Refresh</button></div>{imageUrl ? <><div className="thumbnail-preview"><img src={imageUrl} alt={chosenThumbnail ? "Thumbnail preview from your chosen image" : "Generated thumbnail placeholder preview"} /></div><p className="muted">{chosenThumbnail ? "Rendered from the image you chose." : selected.content}</p></> : <pre className="report-preview">{selected.content}</pre>}</div>}</section>;
}

function pngDataUrl(bytes: number[]): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.slice(index, index + 0x8000));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

const SCAN_STAGE_LABELS: Record<string, string> = {
  discovering_files: "Reading selected mod metadata",
  detecting_descriptors: "Checking descriptors",
  detecting_thumbnail: "Checking thumbnail",
  detecting_structure: "Checking project structure",
  detecting_git: "Checking Git state",
  detecting_identifiers: "Checking identifiers and namespaces",
  detecting_localisation: "Checking localisation",
  detecting_documentation: "Checking documentation",
  profiling_project: "Profiling the mod",
  indexing_project: "Indexing project content",
  sampling_project: "Inspecting representative content",
  detecting_agentic_files: "Checking agent files and skills",
  detecting_paths: "Checking project paths",
  detecting_components: "Checking managed components",
  complete: "Scan complete",
  cancelled: "Scan cancelled",
};

function scanCount(value: number, one: string, many = `${one}s`): string {
  return `${value.toLocaleString()} ${value === 1 ? one : many}`;
}

function formatScanBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function Scan({ state, complete, error, progress, partial, limitsHit, canCancel, cancellationRequested, onCancel, onChooseFolder, findings = [] }: { findings?: ScanFinding[]; state: WizardState; complete: boolean; error?: string; progress: ScanProgress; partial: boolean; limitsHit: string[]; canCancel: boolean; cancellationRequested: boolean; onCancel: () => Promise<void>; onChooseFolder?: () => void }) {
  const currentCheck = cancellationRequested ? "Cancellation requested" : complete && partial ? "Scan incomplete" : SCAN_STAGE_LABELS[progress.stage] ?? "Reading selected mod metadata";
  const statusText = complete ? partial ? "Partial scan complete" : "100% complete" : cancellationRequested ? "Stopping scan" : "Scan in progress";
  if (error) {
    // The screen title says the scan stopped; the panel holds only the detail and the way out.
    return (
      <div className="scan-wrap"><section className="panel scan-panel scan-error" role="alert">
        <p className="callout block">{onChooseFolder ? error : `${error} Use Back to choose the folder again.`}</p>
        {onChooseFolder && <div className="button-row"><button type="button" className="button primary" onClick={onChooseFolder}>Choose another folder</button></div>}
      </section></div>
    );
  }
  // A folder without a descriptor is said here, where it was chosen, and is not called an existing mod.
  const notAMod = complete && state.mode === "existing" && findings.some((finding) => finding.id === "descriptor.project.missing");
  return (
    <div className="scan-wrap">{notAMod && <NotAModBanner onChooseFolder={onChooseFolder} />}<section className="panel scan-panel">
      <div className="scan-top"><div aria-live="polite"><span className="muted">{complete ? "Result" : "Current check"}</span><strong>{complete && !partial ? "All setup files checked" : currentCheck}</strong></div><strong className="scan-percent">{complete ? "100%" : "Working"}</strong></div>
      <Progress value={complete ? 100 : undefined} valueText={statusText} label="Project scan progress" />
      {partial && <Banner tone="warning" announce="status" heading="Some files were not checked"><p>Review the partial results below, or go Back and scan again.</p></Banner>}
      {partial && limitsHit.length > 0 && <details><summary>Show scan limits</summary><p className="muted">{limitsHit.join(", ")}</p></details>}
      {!(error && progress.filesScanned === 0) && <div className="list-row no-border"><div><strong>{complete ? partial ? "Partial scan evidence saved for review" : "Scan evidence saved for review" : "Scanned so far"}</strong>{!complete && <span>Current path: <code className="scan-path" title={progress.currentPath || undefined}>{progress.currentPath || "."}</code></span>}<span>{progress.profileStats ? `${scanCount(progress.profileStats.files_indexed, "file")} indexed, ${scanCount(progress.profileStats.samples_read, "content sample")}, ${scanCount(progress.filesScanned, "setup file")}` : `${scanCount(progress.filesScanned, "setup file")}, ${scanCount(progress.directoriesScanned, "setup directory", "setup directories")}`}, {formatScanBytes(progress.bytesRead)} read</span></div>{!notAMod && <span className="muted">{state.mode === "existing" ? "Existing mod" : "New mod"}</span>}</div>}
      {canCancel && !complete && <button type="button" className="button secondary scan-cancel" onClick={() => void onCancel()} disabled={cancellationRequested}>{cancellationRequested ? "Cancelling scan…" : "Cancel scan"}</button>}
    </section></div>
  );
}

function NotAModBanner({ onChooseFolder }: { onChooseFolder?: () => void }) {
  return <Banner tone="warning" heading="This folder does not look like a mod yet" actions={onChooseFolder ? [{ label: "Choose another folder", onClick: onChooseFolder }] : undefined}><p>It has no descriptor.mod, the file every HOI4 mod starts with. Choose the mod's own folder, or continue and Setup creates the file during installation.</p></Banner>;
}

export function Findings({ state, update, updateIdentity, updateDescription, findings, selected, setSelected, setFindings, onConfirmAnalysis, onManageExisting }: { state: WizardState; update?: (patch: Partial<WizardState>) => void; updateIdentity?: (patch: Partial<ProjectIdentity>) => void; updateDescription?: (description: string, preserveAnalysis?: boolean) => void; findings: ScanFinding[]; selected: string; setSelected: (id: string) => void; setFindings: Dispatch<SetStateAction<ScanFinding[]>>; onConfirmAnalysis: () => Promise<void>; onManageExisting: () => void }) {
  const active = findings.find((finding) => finding.id === selected) ?? findings[0];
  const managed = managedInstallationDetails(findings);
  return <div className="stack"><details><summary>{assistantLabel(state.aiProvider, state.aiProfiles)} input preview</summary><div className="manifest-details">{modelVisibleFindings(findings).map((finding) => <div key={finding.id}><strong>{finding.label}</strong><span>{finding.evidencePath ?? "approved finding reference"}</span><small>{finding.evidenceExcerpt ?? finding.value}</small></div>)}</div></details>{managed.present && managed.valid && <section className="callout info existing-setup-callout"><div><strong>Existing setup found</strong><p>This project already has a managed setup. You can repair it now or add the 3D workflow later without starting over.</p></div><button type="button" className="button secondary" onClick={onManageExisting}>Repair or add workflows</button></section>}{state.codexAnalysis && <CodexReview state={state} update={update} updateIdentity={updateIdentity} updateDescription={updateDescription} onConfirmAnalysis={onConfirmAnalysis} />}{update && <ContextAttachments state={state} update={update} />}{findings.some((finding) => finding.id === "descriptor.project.missing") && <NotAModBanner onChooseFolder={update ? () => update({ screen: "identity" }) : undefined} />}{!findings.length ? <section className="panel empty-state"><p>Choose the folder that holds your mod's descriptor.mod.</p>{update && <div className="button-row"><button type="button" className="button primary" onClick={() => update({ screen: "identity" })}>Choose another folder</button></div>}</section> : <div className="two-column"><section className="panel"><PanelTitle title="Project facts" />{findings.length ? <div>{findings.map((finding) => { const added = findingWillBeAdded(state, finding); const review = finding.status === "needs_review" && !added; return <button type="button" key={finding.id} className={`finding-row ${review ? "review" : ""}`} aria-pressed={finding.id === active?.id} onClick={() => setSelected(finding.id)}><span className={`state-icon ${review ? "review" : added ? "info" : "pass"}`} aria-hidden="true"><Icon name={review ? "notice" : added ? "plus" : "check"} /></span><span><strong>{finding.label}</strong><small>{added ? "Will be added" : finding.status === "edited" ? finding.value : finding.displayValue ?? finding.value}</small></span><span className="text-button">{review ? "Review" : finding.id.startsWith("profile.") || finding.id === "descriptor.metadata" ? "View" : "Edit"}</span></button>; })}</div> : <p className="muted" role="status">The scan found nothing to review yet. Go back and scan the project folder again.</p>}</section><section className="panel selected-finding"><PanelTitle title="Selected finding" />{active ? <div className="selected-body">{active.id.startsWith("profile.") || active.id === "descriptor.metadata" ? <><strong>{active.label}</strong><p>{active.displayValue}</p><details><summary>Observed facts and sample evidence</summary><FindingFacts raw={active.value} /></details></> : <><label className="field-label" htmlFor="finding-value">Editable project value: {active.label}</label><input id="finding-value" className="text-input focused" value={active.value} onChange={(event) => setFindings((current) => current.map((finding) => finding.id === active.id ? { ...finding, value: event.target.value, status: "edited" } : finding))} /></>}<span className="confidence">{Math.round(active.confidence * 100)}% confidence</span><button type="button" className="text-button" aria-pressed={active.status !== "rejected"} onClick={() => setFindings((current) => current.map((finding) => finding.id === active.id ? { ...finding, status: finding.status === "rejected" ? "accepted" : "rejected" } : finding))}>{active.status === "rejected" ? `Include in ${assistantLabel(state.aiProvider, state.aiProfiles)} input` : `Exclude from ${assistantLabel(state.aiProvider, state.aiProfiles) } input`}</button><div className="evidence-block"><span>Evidence</span><p>{active.evidence}</p></div>{active.evidencePath && <details><summary>Show matching files</summary><p className="muted">Found in <code>{active.evidencePath}</code>.</p></details>}</div> : <p className="muted">Choose a finding on the left to see its details.</p>}</section></div>}</div>;
}

/** On an import, setup files the mod does not have yet are added by the setup: that is expected, not a problem. */
function findingWillBeAdded(state: WizardState, finding: ScanFinding): boolean {
  return state.mode === "existing" && /^not found$/i.test(finding.displayValue ?? "") && ["Project instructions", "Codex project configuration"].includes(finding.label);
}

function factValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "None";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return value.toLocaleString("en-US");
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.length ? value.map(factValue).join(", ") : "None";
  return Object.entries(value as Record<string, unknown>).map(([key, item]) => `${findingLabel(key)}: ${factValue(item)}`).join("; ");
}

/** A scan finding's observed facts as a key and value table instead of raw data. */
export function FindingFacts({ raw }: { raw: string }) {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { parsed = undefined; }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return <p className="profile-evidence">{raw}</p>;
  return <dl className="fact-table">{Object.entries(parsed as Record<string, unknown>).map(([key, value]) => <div key={key}><dt>{findingLabel(key)}</dt><dd>{factValue(value)}</dd></div>)}</dl>;
}

export function formatFindingDetails(raw: string): string {
  try { return JSON.stringify(JSON.parse(raw), null, 2); } catch { return raw; }
}

function formatManifestSize(component: ManifestComponentPreview): string {
  const bytes = component.expected_files.reduce((total, file) => total + (file.size ?? 0), 0);
  // A component without project files (an MCP server or tool installed for the user) is not "0 files".
  if (component.expected_files.length === 0) return "Installed for your user";
  const size = bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : bytes >= 1024 ? `${Math.round(bytes / 1024)} KB` : bytes ? `${bytes} B` : "—";
  return `${component.expected_files.length === 1 ? "1 file" : `${component.expected_files.length} files`} · ${size}`;
}

function currentUiPlatform(): "windows" | "macos" | "linux" {
  return typeof navigator !== "undefined" && /macintosh|mac os x/i.test(navigator.userAgent)
    ? "macos"
    : typeof navigator !== "undefined" && /linux/i.test(navigator.userAgent) ? "linux" : "windows";
}

// Setup drops these components' macOS route on a Mac that is not Apple silicon
// (drop_routes_the_chip_lacks in the core crate). On macOS that is the only
// reason they are unavailable, so the page can name it.
const APPLE_SILICON_ONLY_COMPONENTS = ["mcp.hoi4_agent_tools.bootstrap", "mcp.hoi4_agent_tools", "workflow.3d"];

/** The plain sentence for a component this computer cannot run. */
export function unavailableHereSentence(componentId: string, platform: "windows" | "macos" | "linux" = currentUiPlatform()): string {
  return platform === "macos" && APPLE_SILICON_ONLY_COMPONENTS.includes(componentId)
    ? "Needs a Mac with Apple silicon."
    : "Not available on this computer.";
}

export function manifestComponentSupportsPlatform(
  component: ManifestComponentPreview,
  platform: "windows" | "macos" | "linux" = currentUiPlatform(),
): boolean {
  const platforms = component.platforms ?? ["all"];
  return platforms.includes("all") || platforms.includes(platform);
}

function manifestComponentDescription(component: ManifestComponentPreview): string | undefined {
  return component.id === "mcp.hoi4_agent_tools" ? "HOI4 modding tools" : component.description ?? undefined;
}

function manifestRow(component: ManifestComponentPreview, selected: boolean, provider: AiProviderId = "codex", components: ManifestComponentPreview[] = [component]): ComponentRow {
  void provider;
  void components;
  const platform = component.platforms.length === 1 && (component.platforms[0] === "windows" || component.platforms[0] === "macos" || component.platforms[0] === "linux") ? component.platforms[0] : "all";
  const platformBlocked = !manifestComponentSupportsPlatform(component);
  return {
    id: component.id,
    title: component.id === "core.claude.instructions" && component.display_name === "Project instructions" ? "Project instructions (CLAUDE.md)" : component.display_name,
    detail: platformBlocked
      ? `${manifestComponentDescription(component) ?? `${component.category} component from the resolved manifest`} ${unavailableHereSentence(component.id)}`
      : manifestComponentDescription(component) ?? `${component.category} component from the resolved manifest`,
    coding_environment: component.coding_environment,
    size: formatManifestSize(component),
    selected,
    required: !component.optional,
    platform,
    state: platformBlocked ? "blocked" : "supported",
  };
}

function providerSupportsComponent(component: ManifestComponentPreview, components: ManifestComponentPreview[], provider: AiProviderId): boolean {
  void component;
  void components;
  void provider;
  return true;
}

function componentRecommendationLabel(value: ComponentRecommendation["recommendation"]): string {
  return value === "required" ? "Required" : "Recommended";
}

function meshWorkflowAvailable(state: WizardState): boolean {
  const component = state.manifestPreview?.components.find((candidate) => candidate.id === "workflow.3d");
  return Boolean(component && manifestComponentSupportsPlatform(component) && providerSupportsComponent(component, state.manifestPreview?.components ?? [], state.aiProvider));
}

function superEventsComponentUnavailableOnComputer(state: WizardState): boolean {
  const component = state.manifestPreview?.components.find((candidate) => candidate.id === "workflow.super_events");
  return Boolean(component && !manifestComponentSupportsPlatform(component));
}

/**
 * What detection changes: it always records the clients found, and for a new
 * mod whose clients the user has not chosen it selects them, the first found
 * (in the order Claude Code, Codex, Cursor, OpenCode, Qoder) as primary.
 */
export function codingEnvironmentDetectionPatch(
  state: Pick<WizardState, "mode" | "codingEnvironmentsChosen">,
  found: string[],
  options: CodingEnvironmentOption[],
): Partial<WizardState> {
  // Every client found is kept, also one whose card is not listed yet: the kit's client list can load after
  // detection answers, and a filtered list would show Gemini CLI as not found for the whole visit.
  const onComputer = found as CodingEnvironmentId[];
  const ids = found.filter((id) => options.some((option) => option.id === id));
  if (state.mode !== "new" || state.codingEnvironmentsChosen || ids.length === 0) return { clientsOnComputer: onComputer };
  const next = normalizeCodingEnvironmentSelection(ids[0], ids.slice(1), options);
  return { clientsOnComputer: onComputer, primaryCodingEnvironment: next.primary, additionalCodingEnvironments: next.additional, plan: undefined };
}

/** Official install pages of the clients the one-click start supports. */
/** The official link to get a client that is not on this computer. */
function clientGetLink(environment: CodingEnvironmentId, label: string, manifest?: SourceManifestPreview | null): ReactNode {
  const url = clientInstallPage(environment, manifest);
  return url ? <ExternalLink href={url}>{`Get ${label}`}<span className="visually-hidden"> (opens the official install page)</span></ExternalLink> : undefined;
}

/** The clients shown at once. The others are one click away, and one that is ticked or found is never hidden. */
const CLIENTS_SHOWN_FIRST = 5;

export function CodingEnvironments({ state, update }: { state: WizardState; update: (patch: Partial<WizardState>) => void }) {
  const options = codingEnvironmentOptions(state.manifestPreview);
  const [allShown, setAllShown] = useState(false);
  // The setup source names every client it supports. Without it this page knows only the five built-in ones.
  useEffect(() => {
    if (state.manifestPreview || !isTauriRuntime()) return;
    let active = true;
    void previewSourceManifestResult(state.sourceMode, state.pinnedRef).then((result) => {
      if (active && result.value) update(loadedManifestPatch(state, result.value));
    });
    return () => { active = false; };
  }, [Boolean(state.manifestPreview), state.sourceMode, state.pinnedRef]);
  const unavailable = (state.manifestPreview?.unavailable_coding_environments ?? []).filter((environment) => !/not supported on|only on (windows|macos|linux)/i.test(environment.reason));
  const selection = import.meta.env.DEV && new URLSearchParams(window.location.search).get("coding-environments") === "none" && state.primaryCodingEnvironment === "" ? { primary: "", additional: state.additionalCodingEnvironments } : normalizeCodingEnvironmentSelection(state.primaryCodingEnvironment, state.additionalCodingEnvironments, options);
  // A client from the account that this manifest does not offer is dropped, so the state holds only offered clients.
  useEffect(() => {
    if (!state.manifestPreview || !(state.accountDefaultKeys ?? []).some((key) => key === "coding_client" || key === "extra_clients")) return;
    const next = normalizeCodingEnvironmentSelection(state.primaryCodingEnvironment, state.additionalCodingEnvironments, options);
    if (next.primary !== state.primaryCodingEnvironment || next.additional.join() !== state.additionalCodingEnvironments.join()) update({ primaryCodingEnvironment: next.primary, additionalCodingEnvironments: next.additional, plan: undefined });
  }, [state.manifestPreview, state.primaryCodingEnvironment, state.additionalCodingEnvironments.join(), state.accountDefaultKeys?.join()]);
  const onComputer = new Set(state.clientsOnComputer ?? []);
  // Detection ran in the desktop app: a client missing from its result reads "not found",
  // never "not installed", because a portable copy or another folder is invisible to it.
  const detectionKnown = state.clientsOnComputer !== undefined;
  const [rechecking, setRechecking] = useState(false);
  const checkAgain = async () => {
    setRechecking(true);
    try {
      const found = await detectCodingEnvironments();
      if (found) update({ clientsOnComputer: found.filter((id) => options.some((option) => option.id === id)) });
    } finally {
      setRechecking(false);
    }
  };
  // Find the clients this computer already has and, for a new mod the user has
  // not configured yet, select them instead of asking.
  useEffect(() => {
    if (state.clientsOnComputer !== undefined || !isTauriRuntime()) return;
    let active = true;
    void detectCodingEnvironments().then((found) => {
      if (!active || !found) return;
      update(codingEnvironmentDetectionPatch(state, found, options));
    });
    return () => { active = false; };
    // Detection runs once per visit; later choices never re-trigger it.
  }, []);
  // One list: every ticked client gets its project files. The main client,
  // which Ready opens, is asked only when more than one is ticked.
  const ticked = [selection.primary, ...selection.additional].filter((id): id is CodingEnvironmentId => Boolean(id));
  const tickedSet = new Set<CodingEnvironmentId>(ticked);
  const tickedMissing = detectionKnown ? ticked.filter((id) => !onComputer.has(id)) : [];
  const detailCounts = new Map<string, number>();
  for (const environment of options) detailCounts.set(environment.detail, (detailCounts.get(environment.detail) ?? 0) + 1);
  const commonDetail = [...detailCounts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0];
  const sharedDetail = commonDetail && (detailCounts.get(commonDetail) ?? 0) > 1 ? commonDetail : undefined;
  const choose = (primary: CodingEnvironmentId | undefined, additional: CodingEnvironmentId[]) => {
    const next = normalizeCodingEnvironmentSelection(primary, additional, options);
    update({ primaryCodingEnvironment: next.primary, additionalCodingEnvironments: next.additional, codingEnvironmentsChosen: true, plan: undefined, transactionError: undefined });
  };
  const toggleClient = (environment: CodingEnvironmentId, checked: boolean) => {
    if (checked) {
      // A client that was not found is ticked at once like any other: it may be a portable copy Setup cannot
      // see, or the user installs it later. Its card and the note under the list say so; nothing asks first.
      choose(selection.primary || environment, [...selection.additional, environment]);
      return;
    }
    const remaining = ticked.filter((candidate) => candidate !== environment);
    if (!remaining.length) return;
    const primary = environment === selection.primary ? remaining[0] : selection.primary;
    choose(primary, remaining.filter((candidate) => candidate !== primary));
  };
  const chooseMain = (primary: CodingEnvironmentId) => choose(primary, ticked.filter((candidate) => candidate !== primary));
  const sorted = [...options].sort((a, b) => Number(Boolean(b.defaultPrimary)) - Number(Boolean(a.defaultPrimary)));
  const foldable = sorted.filter((environment, index) => index >= CLIENTS_SHOWN_FIRST && !tickedSet.has(environment.id) && !onComputer.has(environment.id));
  const shown = allShown ? sorted : sorted.filter((environment) => !foldable.includes(environment));
  return <div className="stack narrow">
    <section className="panel coding-clients">
      <FromAccount settingKey="coding_client" value={selection.primary} also={[{ settingKey: "extra_clients", value: selection.additional, offered: options.map((option) => option.id).filter((id) => id !== selection.primary) }]} />
      <p className="muted">{sharedDetail ? `Each one gets: ${sharedDetail}.` : "Each client gets the project files it reads."}</p>
      {ticked.length > 1 && <div className="field coding-main-client"><label className="field-label" htmlFor="main-coding-client">Main client</label><select id="main-coding-client" className="text-input" aria-describedby="main-coding-client-help" value={selection.primary} onChange={(event) => chooseMain(event.target.value as CodingEnvironmentId)}>{ticked.map((id) => <option key={id} value={id}>{options.find((environment) => environment.id === id)?.label ?? id}</option>)}</select><span id="main-coding-client-help" className="muted">Setup opens the project in it when it finishes.</span></div>}
      <div className="coding-environment-options" role="group" aria-label="Coding clients">
        {shown.map((environment) => <ClientCheckboxCard key={environment.id} label={environment.label} detail={environment.detail !== sharedDetail ? environment.detail : undefined} checked={tickedSet.has(environment.id)} disabled={tickedSet.has(environment.id) && ticked.length === 1} lockedReason={tickedSet.has(environment.id) && ticked.length === 1 ? "Your mod needs at least one client. Tick another to change this one." : undefined} found={detectionKnown ? onComputer.has(environment.id) : undefined} note={mcpSupportNote(environment)} getIt={detectionKnown && !onComputer.has(environment.id) ? clientGetLink(environment.id, environment.label, state.manifestPreview) : undefined} main={environment.id === selection.primary && tickedSet.has(environment.id)} onChange={(checked) => toggleClient(environment.id, checked)} />)}
      </div>
      {foldable.length > 0 && <button type="button" className="button secondary show-more-clients" aria-expanded={allShown} onClick={() => setAllShown((value) => !value)}>{allShown ? "Show fewer clients" : `Show ${foldable.length} more client${foldable.length === 1 ? "" : "s"}`}</button>}
      {detectionKnown && <div className="coding-clients-check"><span className="muted">Installed a client just now? Setup can look again without restarting.</span><button type="button" className="button secondary small" disabled={rechecking} onClick={() => void checkAgain()}>{rechecking ? "Checking…" : "Check again"}</button></div>}
      {tickedMissing.length > 0 && <p className="muted coding-clients-note coding-client-missing" role="status">{`${tickedMissing.map((id) => codingEnvironmentLabel(id, state.manifestPreview)).join(", ")} ${tickedMissing.length === 1 ? "was" : "were"} not found here. ${tickedMissing.length === 1 ? "It stays" : "They stay"} ticked: Setup still adds the files, so you can install ${tickedMissing.length === 1 ? "it" : "them"} later.`}</p>}
      {ticked.length === 1 && <p className="muted coding-clients-note">At least one client stays ticked.</p>}
      {/* A client that cannot run on this computer's system is simply not offered; only clients a newer Setup or setup package would add are mentioned, in one line. */}
      {unavailable.length > 0 && <p className="muted coding-environment-unavailable">{`${unavailable.map((environment) => environment.display_name).join(", ")} ${unavailable.length === 1 ? "needs" : "need"} a newer version of HOI4 Agentic Setup.`}</p>}
    </section>
  </div>;
}

const IMAGEGEN_PROVIDER_ID = "hoi4_imagegen";

/** The retired GPTImage route (an older setup package still lists it). */
export function isRetiredImageProvider(provider: ImageGenerationProviderDefinition): boolean {
  return provider.route.kind === "local_package";
}

/** The provider a new or migrated selection starts with. */
export function defaultImageProvider(catalog?: { default_provider: string; providers: ImageGenerationProviderDefinition[] } | null): string {
  const usable = (id: string) => catalog?.providers.some((provider) => provider.id === id && !isRetiredImageProvider(provider)) ?? false;
  if (catalog && usable(catalog.default_provider)) return catalog.default_provider;
  return usable(IMAGEGEN_PROVIDER_ID) ? IMAGEGEN_PROVIDER_ID : "none";
}

function providerAvailableForSelection(id: string, state: WizardState): boolean {
  const provider = state.manifestPreview?.image_generation?.providers.find((candidate) => candidate.id === id);
  if (!provider) return id === "none" || (!isTauriRuntime() && [IMAGEGEN_PROVIDER_ID, "midjourney_manual"].includes(id));
  if (provider.route.requires_primary_coding_environment && provider.route.requires_primary_coding_environment !== state.primaryCodingEnvironment) return false;
  // A manual provider registers nothing, so every coding client can use it.
  if (provider.route.kind === "manual") return true;
  const selected = [state.primaryCodingEnvironment, ...state.additionalCodingEnvironments];
  return selected.some((environment) => provider.supported_coding_environments.includes(environment));
}

/** Whether the Image generation step left a picture tool to install. */
export function imageGenerationOn(state: Pick<WizardState, "imageGeneration">): boolean {
  const selection = state.imageGeneration;
  return Boolean(selection && [selection.primary_provider, ...selection.additional_providers].some((id) => id && id !== "none"));
}

/** The Image generation step's choice in one line, for the review screen. */
export function imageGenerationSummary(state: Pick<WizardState, "imageGeneration" | "manifestPreview">): string {
  const selection = state.imageGeneration;
  if (!imageGenerationOn(state) || !selection) return "Off. You add artwork yourself";
  const providers = state.manifestPreview?.image_generation?.providers ?? [];
  if (selection.primary_provider === IMAGEGEN_PROVIDER_ID) {
    const backends = providers.find((provider) => provider.route.kind === "release_binary")?.route.backends ?? [];
    const recorded = selection.route_settings[IMAGEGEN_PROVIDER_ID]?.backend;
    const backend = backends.find((candidate) => candidate.id === recorded) ?? backends.find((candidate) => candidate.default);
    return backend ? `hoi4-imagegen with ${backend.display_name}` : "hoi4-imagegen";
  }
  return providers.find((provider) => provider.id === selection.primary_provider)?.display_name ?? selection.primary_provider;
}

/** Keep visible image-provider choices and their manifest component rows in sync. */
export function imageGenerationComponentIds(selection: ImageGenerationSelection, manifest?: SourceManifestPreview | null): string[] {
  const providers = manifest?.image_generation?.providers ?? [];
  const selected = new Set([selection.primary_provider, ...selection.additional_providers]);
  return Array.from(new Set(providers
    .filter((provider) => selected.has(provider.id))
    .map((provider) => provider.route.component_id)
    .filter((componentId): componentId is string => Boolean(componentId))));
}

const OFFERED_LIVE_TESTING = ["hoi4_live_tools", "none"];

/** A project written by an earlier release can record a live testing option that no longer exists. It reads as "none". */
export function offeredLiveTesting(selection: LiveTestingSelection): LiveTestingSelection {
  return { provider: OFFERED_LIVE_TESTING.includes(selection.provider) ? selection.provider : "none" };
}

export function LiveTestingSetup({ state, update }: { state: WizardState; update: (patch: Partial<WizardState>) => void }) {
  const catalog = state.manifestPreview?.live_testing;
  const selection = offeredLiveTesting(state.liveTesting);
  const platform = currentUiPlatform();
  const row = (id: string) => catalog?.providers.find((item) => item.id === id);
  // The source says where HOI4 Live Tools runs. Without a catalog, Setup's own list applies.
  const liveToolsSupported = row("hoi4_live_tools")?.supported_platforms.some((name) => name === "all" || name === platform) ?? (platform === "windows" || platform === "macos");
  const choices = [
    { id: "none", title: row("none")?.display_name ?? "Off", description: row("none")?.description ?? "Test the game by hand. Setup registers no live testing server." },
    { id: "hoi4_live_tools", title: withoutExperimentalLabel(row("hoi4_live_tools")?.display_name ?? "HOI4 Live Tools"), description: withoutExperimentalLabel(row("hoi4_live_tools")?.description ?? "") || "Game interface, console, log and save tools for your coding clients." },
  ];
  const provider = row(selection.provider);
  const save = (next: LiveTestingSelection) => {
    const withoutLive = state.selectedComponents.filter((id) => id !== "workflow.live_testing" && id !== "workflow.live_tools");
    const selectedComponents = next.provider === "none" ? withoutLive : Array.from(new Set([...withoutLive, "workflow.live_testing", "workflow.live_tools"]));
    const maintenanceOptionalSelections = next.provider === "hoi4_live_tools"
      ? Array.from(new Set([...(state.maintenanceOptionalSelections ?? []), "workflow.live_tools"]))
      : (state.maintenanceOptionalSelections ?? []).filter((id) => id !== "workflow.live_testing" && id !== "workflow.live_tools");
    update({ liveTesting: next, liveTestingVisited: state.liveTestingVisited || state.screen === "live-testing", plan: undefined, transactionError: undefined,
      selectedComponents,
      maintenanceOptionalSelections,
    });
  };
  return <div className="stack narrow"><section className="panel form-panel workflow-provider-panel live-testing-panel" aria-label="Live testing"><div className="radio-row" role="radiogroup" aria-label="Live testing provider">{choices.map((item) => <label className="radio-option" key={item.id}><input type="radio" name="live-testing-provider" disabled={item.id === "hoi4_live_tools" && !liveToolsSupported} checked={selection.provider === item.id} onChange={() => save({ provider: item.id })} /><span><strong>{item.title}</strong><small>{item.description}</small></span></label>)}</div>
    {!liveToolsSupported && <p className="muted">HOI4 Live Tools is not available on this system.</p>}
    {selection.provider === "hoi4_live_tools" && <p className="muted">Setup installs it for the current user and registers it for the selected clients.</p>}
    {provider && provider.id === "hoi4_live_tools" && <details><summary>Requirements and guidance</summary><div className="manifest-details">{[...provider.requirements, ...provider.guidance].map((text, index) => <span key={index}>{text}</span>)}</div></details>}
  </section></div>;
}

/** 1.0.0 shows no experimental or internal labels: the kit's own wording is shown neutrally. */
export function withoutExperimentalLabel(text: string): string {
  return text
    .replace(/\s*\((?:experimental|beta)\)/gi, "")
    .replace(/[;,]\s*slower and not (?:thoroughly|fully) tested/gi, "")
    .replace(/(?:^|\s)[^.]*\bnot (?:thoroughly|fully) tested[^.]*\./gi, "")
    .trim();
}

const PLATFORM_NAME = { windows: "Windows", macos: "macOS", linux: "Linux" } as const;

/** The pure rule of the entry: a verified release must exist for this system before it can be chosen. */
export function acceleratorChoice(status: AcceleratorStatus | null | undefined, platform: "windows" | "macos" | "linux"): { selectable: boolean; notice: string } {
  if (status?.available) return { selectable: true, notice: "" };
  return { selectable: false, notice: status?.reason || `Not available yet for ${PLATFORM_NAME[platform]}` };
}

type GamePartResult = Promise<{ value: string | boolean | null; error?: string }>;
/** One of our own parts that sits beside the game itself. It belongs to the computer, not to one mod. */
interface GamePart {
  /** "accelerator", as in "Remove the accelerator". */
  name: string;
  icon: IconName;
  title: string;
  detail: string;
  note: ReactNode;
  status: () => Promise<{ value: AcceleratorStatus | null; error?: string }>;
  install: () => GamePartResult;
  remove: () => GamePartResult;
  /** Off without removing it. */
  switchTo?: (on: boolean) => GamePartResult;
}
const ACCELERATOR_SOURCE = "https://github.com/hoopsmc/hoi4-engine-accelerator";
const ACCELERATOR: GamePart = {
  name: "accelerator",
  icon: "zap",
  title: "HOI4 Engine Accelerator (experimental)",
  detail: "Meant to make the game run faster in single player. How much it helps on your computer is not measured yet. Off by default.",
  note: <>An early version for single player. Switch it off before you play with others or in Ironman mode, and back up your saves first. Setup puts its files into the game folder and changes no file of the game. After a game update it stays off until a new version is out. It is not tested together with the script extender, so only one of the two can be in the game. <ExternalLink href={ACCELERATOR_SOURCE}>Source</ExternalLink>, <ExternalLink href={`${ACCELERATOR_SOURCE}/blob/main/LICENSE`}>MIT licence</ExternalLink></>,
  status: acceleratorStatus, install: acceleratorInstall, remove: acceleratorRemove, switchTo: acceleratorSwitch,
};

/** Why the part stays off in the installed game, or nothing when it fits. Each release works with one exact game file. */
export function gamePartOffReason(status: AcceleratorStatus | null | undefined): string {
  const game = status?.game;
  if (!game || game.fit === "fits") return "";
  const update = status.installed_version && status.version && status.version !== status.installed_version ? "Update it here." : "An update comes with a new version of Setup.";
  const madeFor = `${game.open_beta ? "the open beta of " : ""}${game.made_for}`;
  if (game.fit === "newer") return `your game version (${game.installed}) is newer than ${game.made_for}. ${update}`;
  if (game.fit === "older") return `your game version (${game.installed}) is older. This part works only with ${madeFor} and does nothing in your game.`;
  return game.installed === game.made_for ? `your game is another build of version ${game.made_for}. ${update}` : `Setup does not know your game version. This part works only with ${madeFor}.`;
}
/** Already there in this version: nothing to download, and a running game does not matter. */
async function placed<T extends { value: string | null; error?: string }>(statusOf: GamePart["status"], install: () => Promise<T>): Promise<{ value: string | null; error?: string }> {
  const now = (await statusOf()).value;
  return now?.in_game && !now.needs_repair && now.installed_version && now.installed_version === now.version ? { value: now.installed_version } : install();
}
/** After an installation: where the part is, and whether it works with this game. */
async function placedMessage(label: string, statusOf: GamePart["status"], rest = ""): Promise<string> {
  const reason = gamePartOffReason((await statusOf()).value);
  return `${label} is in your game folder${reason ? `, but not active: ${reason}` : "."}${rest}`;
}

/** Hidden until a verified release is pinned for this system. An installed copy can always be switched off or removed.
 *  In a new setup it is a tick that the installation carries out. Under Update and repair (`direct`) it is a button. */
function GamePartEntry({ part, checked, onCheck, direct = false, message, onMessage, onInstalled, statusOverride }: { part: GamePart; checked: boolean; onCheck: (checked: boolean) => void; direct?: boolean; message?: string; onMessage: (message: string) => void; onInstalled?: (installed: boolean) => void; statusOverride?: AcceleratorStatus }) {
  const [loaded, setLoaded] = useState<AcceleratorStatus | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (statusOverride || !isTauriRuntime()) return;
    let active = true;
    void part.status().then((result) => { if (active) setLoaded(result.value); });
    return () => { active = false; };
  }, [part, statusOverride]);
  const status = statusOverride ?? loaded;
  const available = status?.available === true;
  const installed = status?.installed_version ?? null;
  if (!available && !installed) return null;
  const run = async (action: () => GamePartResult, done: string) => {
    setBusy(true);
    const result = await action();
    setLoaded((await part.status()).value ?? status);
    setBusy(false);
    if (result.value && (action === part.install || action === part.remove)) onInstalled?.(action === part.install);
    onMessage(result.error ?? (result.value === null ? `That did not work. The ${part.name} is as it was before.` : done));
  };
  const button = (label: string, action: () => GamePartResult, done: string) => <button type="button" className="button secondary" disabled={busy} onClick={() => void run(action, done)}>{label}</button>;
  const on = status?.in_game === true;
  const newer = available && installed !== null && status?.version !== installed;
  const off = gamePartOffReason(status);
  const say = !installed ? "" : status?.needs_repair ? `Version ${installed} was installed, but a file in the game folder is missing or changed.`
    : on && off ? `Version ${installed} is installed, but not active: ${off}`
    : part.switchTo ? `Version ${installed} is switched ${on ? "on" : "off"}.` : `Version ${installed} is installed.`;
  return <section className="panel game-part" aria-label={part.title}>
    {available && !direct
      ? <ToggleRow icon={part.icon} label={part.title} detail={part.detail} checked={checked} onChange={onCheck} />
      : <div className="toggle-row"><Icon name={part.icon} size={32} className="row-icon" /><span className="toggle-copy"><strong>{part.title}</strong><small>{part.detail}</small></span></div>}
    <div className="game-part-body"><p className="muted">{part.note}</p>
      {say && <p>{say}</p>}
      {off && !on && <p>Does not work with your game now: {off}</p>}
      {(installed || direct) && <div className="button-row">
        {direct && available && !installed && button(`Install the ${part.name}`, part.install, `The ${part.name} is in your game folder.`)}
        {newer && button(`Update the ${part.name} to ${status?.version}`, part.install, `The ${part.name} is up to date.`)}
        {!newer && available && status?.needs_repair && button(`Repair the ${part.name}`, part.install, `The ${part.name} is repaired.`)}
        {installed && part.switchTo && !status?.needs_repair && button(on ? "Switch it off" : "Switch it on", () => part.switchTo!(!on), `The ${part.name} is switched ${on ? "off" : "on"}.`)}
        {installed && button(`Remove the ${part.name}`, part.remove, `The ${part.name} was removed from this computer.`)}
      </div>}
      {message && <p role="status">{message}</p>}</div>
  </section>;
}

export function AcceleratorEntry({ state, update, direct, statusOverride }: { state: WizardState; update: (patch: Partial<WizardState>) => void; direct?: boolean; statusOverride?: AcceleratorStatus }) {
  return <GamePartEntry part={ACCELERATOR} direct={direct} statusOverride={statusOverride}
    checked={state.acceleratorSelected === true} onCheck={(checked) => update({ ...(checked ? extenderChoice(state, false) : {}), acceleratorSelected: checked, plan: undefined })}
    message={state.acceleratorMessage} onMessage={(acceleratorMessage) => update({ acceleratorMessage })} />;
}

/** The kit's part for the extender (its skill and the lines in the instructions), once the chosen source has one. */
export const EXTENDER_COMPONENT = "workflow.script_extender";
/** Ticked by hand here, or already part of this mod. */
export function extenderWanted(state: Pick<WizardState, "extenderSelected" | "selectedComponents">): boolean {
  return state.extenderSelected ?? state.selectedComponents.includes(EXTENDER_COMPONENT);
}
/** One tick for the file in the game folder and the kit's part. */
export function extenderChoice(state: WizardState, checked: boolean): Partial<WizardState> {
  const offered = state.manifestPreview?.components.some((component) => component.id === EXTENDER_COMPONENT && manifestComponentSupportsPlatform(component)) === true;
  const change = (ids: string[]) => { const rest = ids.filter((id) => id !== EXTENDER_COMPONENT); return checked && offered ? [...rest, EXTENDER_COMPONENT] : rest; };
  return { extenderSelected: checked, ...(checked ? { acceleratorSelected: false } : {}), plan: undefined, selectedComponents: change(state.selectedComponents), maintenanceOptionalSelections: change(state.maintenanceOptionalSelections ?? []) };
}
const EXTENDER_SOURCE = "https://github.com/hoopsmc/hoi4-script-extender";
const EXTENDER: GamePart = {
  name: "extender",
  icon: "code",
  title: "HOI4 Script Extender (experimental)",
  detail: "Lets a mod do what the game's own scripting cannot, such as changing the terrain or a border while you play. Off by default.",
  note: <>An early version. In multiplayer every player needs the same version and the same mods. This is not tested yet, and the effects of this version pause in shared games. What a mod changed in a save with it stays there, so back up your saves first. Setup puts one file, winmm.dll, into the game folder and changes no file of the game. After a game update it stays off until a new version is out. <ExternalLink href={EXTENDER_SOURCE}>Source</ExternalLink>, <ExternalLink href={`${EXTENDER_SOURCE}/blob/main/LICENSE`}>MIT licence</ExternalLink></>,
  status: extenderStatus, install: extenderInstall, remove: extenderRemove,
};

/** Under Update and repair its buttons act at once. The kit's part of this mod follows with Review changes. */
export function ExtenderEntry({ state, update, direct, statusOverride }: { state: WizardState; update: (patch: Partial<WizardState>) => void; direct?: boolean; statusOverride?: AcceleratorStatus }) {
  return <GamePartEntry part={EXTENDER} direct={direct} statusOverride={statusOverride}
    checked={extenderWanted(state)} onCheck={(checked) => update(extenderChoice(state, checked))}
    onInstalled={(installed) => update({ ...extenderChoice(state, installed), extenderSelected: undefined })}
    message={state.extenderMessage} onMessage={(extenderMessage) => update({ extenderMessage })} />;
}

/** What a freshly read setup source changes: the source itself, and an image service it does not offer. */
function loadedManifestPatch(state: WizardState, manifest: SourceManifestPreview): Partial<WizardState> {
  const selection: ImageGenerationSelection = state.imageGeneration ?? { primary_provider: IMAGEGEN_PROVIDER_ID, additional_providers: [], route_settings: {}, credential_references: {} };
  const loaded = manifest.image_generation;
  const known = loaded?.providers.some((provider) => provider.id === selection.primary_provider && !isRetiredImageProvider(provider));
  return { manifestPreview: manifest, imageGeneration: { ...selection, primary_provider: known ? selection.primary_provider : defaultImageProvider(loaded) } };
}

export function ImageGenerationSetup({ state, update }: { state: WizardState; update: (patch: Partial<WizardState>) => void }) {
  const [loadMessage, setLoadMessage] = useState("Loading image providers…");
  const [savingKey, setSavingKey] = useState<string>();
  const [message, setMessage] = useState("");
  const catalog = state.manifestPreview?.image_generation;
  const selection: ImageGenerationSelection = state.imageGeneration ?? { primary_provider: IMAGEGEN_PROVIDER_ID, additional_providers: [], route_settings: {}, credential_references: {} };
  const drafts = state.imageGenerationCredentialDrafts ?? {};

  useEffect(() => {
    if (catalog || !isTauriRuntime()) {
      setLoadMessage(catalog ? "Image providers loaded." : "Provider details are available from the setup source.");
      return;
    }
    let active = true;
    void previewSourceManifestResult(state.sourceMode, state.pinnedRef).then((result) => {
      if (!active) return;
      if (!result.value) {
        setLoadMessage(result.error ?? "The provider list could not be loaded. Go back and try again.");
        return;
      }
      update(loadedManifestPatch(state, result.value));
      setLoadMessage("Image providers loaded.");
    });
    return () => { active = false; };
  }, [catalog, state.sourceMode, state.pinnedRef]);

  const fallbackManual: ImageGenerationProviderDefinition = {
    id: "none", display_name: "None. I make the art myself", description: "Use artwork you create or source yourself.", availability: "supported", requirements: ["No account or install."], good_for: ["Your own artwork"], cost_summary: "No provider charge.", models: [], supported_coding_environments: ["claude_code", "codex", "cursor", "qoder", "opencode"], route: { kind: "manual", auth_method: "none" }, capabilities: { reference_images: { supported: false, notes: "Add your own files to the project." }, image_edits: false, transparent_background: { native: false, notes: "Check the alpha in the files you add." }, size_limits: { notes: "Use the required asset dimensions." }, one_image_per_call: true, fallback_if_no_alpha: "Edit the image yourself and check its alpha.", fallback_if_no_edits: "Edit the image yourself." },
  };
  // The retired GPTImage route can still be listed by an older setup package. It is never offered.
  const providers = (catalog?.providers ?? [fallbackManual]).filter((provider) => !isRetiredImageProvider(provider));
  const retiredListed = (catalog?.providers ?? []).some(isRetiredImageProvider);
  const selectedIds = [...new Set([selection.primary_provider, ...selection.additional_providers])];
  const compatible = (provider: ImageGenerationProviderDefinition) => {
    if (provider.route.requires_primary_coding_environment && provider.route.requires_primary_coding_environment !== state.primaryCodingEnvironment) return false;
    if (provider.route.kind === "manual") return true;
    const environments = [state.primaryCodingEnvironment, ...state.additionalCodingEnvironments].filter(Boolean);
    return environments.length === 0 || environments.some((environment) => provider.supported_coding_environments.includes(environment));
  };
  const syncImageComponents = (next: ImageGenerationSelection): string[] => {
    const retained = state.selectedComponents.filter((id) => !id.startsWith("imagegen."));
    return Array.from(new Set([...retained, ...imageGenerationComponentIds(next, state.manifestPreview)]));
  };
  const saveSelection = (next: ImageGenerationSelection) => update({ imageGeneration: next, selectedComponents: syncImageComponents(next), plan: undefined, transactionError: undefined });
  const saveCredential = async (provider: ImageGenerationProviderDefinition, fieldId: string) => {
    const key = `${provider.id}.${fieldId}`;
    const value = drafts[key]?.trim();
    if (!value) return;
    setSavingKey(key);
    const reference = await storeImageGenerationCredential(provider.id, fieldId, value);
    setSavingKey(undefined);
    if (!reference) {
      setMessage(`Could not store the ${provider.display_name} credential. Check credential storage and try again.`);
      return;
    }
    const nextDrafts = { ...drafts };
    delete nextDrafts[key];
    saveSelection({ ...selection, credential_references: { ...selection.credential_references, [key]: reference.reference } });
    update({ imageGenerationCredentialDrafts: nextDrafts });
    setMessage(`${provider.display_name} credential stored on this computer.`);
  };
  const deleteCredential = async (provider: ImageGenerationProviderDefinition, fieldId: string) => {
    const key = `${provider.id}.${fieldId}`;
    if (!await removeImageGenerationCredential(provider.id, fieldId)) {
      setMessage(`Could not remove the ${provider.display_name} credential.`);
      return;
    }
    const refs = { ...selection.credential_references };
    delete refs[key];
    saveSelection({ ...selection, credential_references: refs });
    setMessage(`${provider.display_name} credential removed from this computer.`);
  };
  const setRouteSetting = (providerId: string, key: string, value: string) => saveSelection({
    ...selection,
    route_settings: { ...selection.route_settings, [providerId]: { ...selection.route_settings[providerId], [key]: value } },
  });

  useEffect(() => {
    // A saved GPTImage choice moves to hoi4-imagegen, or to none for an older package.
    if (!catalog || providers.some((provider) => provider.id === selection.primary_provider)) return;
    const replacement = defaultImageProvider(catalog);
    saveSelection({ ...selection, primary_provider: replacement, additional_providers: selection.additional_providers.filter((id) => id !== replacement && providers.some((provider) => provider.id === id)) });
  }, [catalog, selection.primary_provider]);

  useEffect(() => {
    if (!catalog) return;
    const expected = syncImageComponents(selection);
    if (expected.join("\u0000") !== state.selectedComponents.join("\u0000")) update({ selectedComponents: expected });
  }, [catalog, selection.primary_provider, selection.additional_providers.join("\u0000"), state.selectedComponents.join("\u0000")]);

  useEffect(() => {
    if (!catalog || !isTauriRuntime()) return;
    let active = true;
    void Promise.all(selectedIds.flatMap((providerId) => {
      const provider = providers.find((candidate) => candidate.id === providerId);
      return (provider?.route.credential_fields ?? []).map(async (field) => {
        const key = `${providerId}.${field.id}`;
        if (selection.credential_references[key]) return null;
        const reference = await readImageGenerationCredential(providerId, field.id);
        return reference ? [key, reference.reference] as const : null;
      });
    })).then((values) => {
      if (!active) return;
      const refs = Object.fromEntries(values.filter((value): value is readonly [string, string] => value !== null));
      if (Object.keys(refs).length) saveSelection({ ...selection, credential_references: { ...selection.credential_references, ...refs } });
    });
    return () => { active = false; };
  }, [catalog, selectedIds.join(","), selection.credential_references]);

  const primary = providers.find((provider) => provider.id === selection.primary_provider);
  const imagegen = providers.find((provider) => provider.route.kind === "release_binary");
  const backends = imagegen?.route.backends ?? [];
  const recorded = selection.route_settings[IMAGEGEN_PROVIDER_ID]?.backend;
  const backend = backends.find((candidate) => candidate.id === recorded) ?? backends.find((candidate) => candidate.default) ?? backends[0];
  // A new mod starts on the account's picture service, once, when the setup source lists it.
  const account = useAccountDefaults();
  useEffect(() => {
    if (!account || state.mode !== "new" || state.accountDefaultKeys?.includes("imagegen_route")) return;
    const wanted = readChoice(account.preferences, "imagegen_route", IMAGEGEN_BACKEND_CHOICES.map((choice) => choice.id));
    if (!wanted || selection.primary_provider !== IMAGEGEN_PROVIDER_ID || !backends.some((candidate) => candidate.id === wanted)) return;
    update({
      imageGeneration: { ...selection, route_settings: { ...selection.route_settings, [IMAGEGEN_PROVIDER_ID]: { ...selection.route_settings[IMAGEGEN_PROVIDER_ID], backend: wanted } } },
      accountDefaultKeys: [...(state.accountDefaultKeys ?? []), "imagegen_route"],
      plan: undefined,
    });
  }, [account?.preferences, catalog]);
  const legacyIds = selectedIds.filter((id) => id !== IMAGEGEN_PROVIDER_ID && id !== "none");
  const usingImagegen = selection.primary_provider === IMAGEGEN_PROVIDER_ID;
  const chooseImagegen = (use: boolean) => saveSelection({ ...selection, primary_provider: use ? IMAGEGEN_PROVIDER_ID : "none", additional_providers: [] });
  const chooseBackend = (id: string) => {
    // A setting belongs to the backend that declared it.
    const settings: Record<string, string> = { ...selection.route_settings[IMAGEGEN_PROVIDER_ID], backend: id };
    const keep = new Set(backends.find((candidate) => candidate.id === id)?.settings.map((setting) => setting.key));
    for (const key of Object.keys(settings)) if (key !== "backend" && !keep.has(key)) delete settings[key];
    saveSelection({ ...selection, route_settings: { ...selection.route_settings, [IMAGEGEN_PROVIDER_ID]: settings } });
  };
  const moveToImagegen = async (legacy: ImageGenerationProviderDefinition) => {
    const replacement = legacy.replaced_by;
    if (!imagegen || !replacement) return;
    const references = { ...selection.credential_references };
    for (const move of replacement.credential_moves) {
      const key = `${legacy.id}.${move.from_field}`;
      if (!references[key]) continue;
      const moved = await moveImageGenerationCredential(legacy.id, move.from_field, move.to_field);
      if (!moved) {
        setMessage(`Could not move the ${legacy.display_name} key. Nothing was changed.`);
        return;
      }
      delete references[key];
      references[`${IMAGEGEN_PROVIDER_ID}.${move.to_field}`] = moved.reference;
    }
    const settings = { ...selection.route_settings };
    delete settings[legacy.id];
    settings[IMAGEGEN_PROVIDER_ID] = { ...settings[IMAGEGEN_PROVIDER_ID], backend: replacement.backend };
    const wasPrimary = selection.primary_provider === legacy.id;
    saveSelection({
      ...selection,
      primary_provider: wasPrimary ? IMAGEGEN_PROVIDER_ID : selection.primary_provider,
      additional_providers: Array.from(new Set([
        ...selection.additional_providers.filter((id) => id !== legacy.id),
        ...(wasPrimary ? [] : [IMAGEGEN_PROVIDER_ID]),
      ])).filter((id) => id !== (wasPrimary ? IMAGEGEN_PROVIDER_ID : selection.primary_provider)),
      route_settings: settings,
      credential_references: references,
    });
    setMessage(`${legacy.display_name} moved to hoi4-imagegen. Its key stayed in this computer's credential store.`);
  };
  const backendField = imagegen?.route.credential_fields?.find((field) => field.id === backend?.credential_field);
  const backendKey = backendField ? `${IMAGEGEN_PROVIDER_ID}.${backendField.id}` : "";
  const backendKeySaved = Boolean(backendKey && selection.credential_references[backendKey]);
  const backendHint = (option: ImageBackend) => {
    if (option.default) return "No key needed. Sign in after setup.";
    const field = imagegen?.route.credential_fields?.find((candidate) => candidate.id === option.credential_field);
    if (field) return field.display_name;
    if (option.settings.some((setting) => setting.kind === "url")) return "Your own server address";
    return "No key needed";
  };
  const capabilities = primary && <div className="image-capabilities" role="group" aria-label="What this backend supports">
    <div><strong>References</strong><span>{primary.capabilities.reference_images?.notes ?? "Check the selected provider's model limits."}</span></div>
    <div><strong>Transparent images</strong><span>{primary.capabilities.transparent_background?.notes ?? "Check the selected provider's model limits."}</span></div>
    <div><strong>Edits</strong><span>{primary.capabilities.image_edits ? "Reference edits are available on supported models." : "This provider may make a new image from references instead of editing."}</span></div>
  </div>;
  return <div className="stack narrow">
    <section className={`panel image-panel${usingImagegen ? " is-on" : ""}`}>
      {!catalog && <p className="muted image-loading" role="status">{loadMessage}</p>}
      {catalog && imagegen && legacyIds.length === 0 && <label className="image-install"><Icon name="image" size={32} className="row-icon" />
        <span className="image-install-copy">
          <strong>Let the AI make mod pictures</strong>
          <small>{imagegen.description} <span className="image-install-tool">Install hoi4-imagegen</span></small>
        </span>
        <span className={`switch-state ${usingImagegen ? "on" : ""}`} aria-hidden="true">{usingImagegen ? "On" : "Off"}</span>
        <input className="switch" type="checkbox" name="image-generation" checked={usingImagegen} disabled={!compatible(imagegen)} onChange={(event) => chooseImagegen(event.target.checked)} />
      </label>}
      {catalog && imagegen && legacyIds.length === 0 && (usingImagegen
        ? <ul className="image-facts" aria-label="How hoi4-imagegen runs">
          <li>Runs on this computer</li>
          <li>Keys stay in the OS credential store</li>
          {backend?.default ? <li>Sign in with ChatGPT after setup</li> : <li>The download is verified before install</li>}
        </ul>
        : <p className="muted image-off">No image tool is installed. You add artwork yourself.</p>)}
      {catalog && imagegen && usingImagegen && legacyIds.length === 0 && backends.length > 0 && <FromAccount settingKey="imagegen_route" value={backend?.id} />}
      {/* The picture service is this step's own choice, so it is shown, not folded away. */}
      {catalog && imagegen && usingImagegen && legacyIds.length === 0 && backends.length > 0 && <div className="image-backend-choice">
        <div className="image-backend-panel">
          <span className="image-backend-heading" id="image-backend-label">Picture service</span>
          <div className="image-backend-grid" role="radiogroup" aria-labelledby="image-backend-label">{backends.map((option) => <div className="image-backend-option" key={option.id}>
            <input id={`image-backend-${option.id}`} type="radio" name="image-backend" value={option.id} checked={backend?.id === option.id} onChange={() => chooseBackend(option.id)} aria-describedby={`image-backend-hint-${option.id}`} />
            
            {/* Only the name labels the radio; the whole tile is clickable through the label's overlay. */}
            <span className="image-backend-copy"><span className="image-backend-title"><label className="image-backend-name" htmlFor={`image-backend-${option.id}`}>{option.display_name}</label>{option.default && <span className="image-backend-pill">Default</span>}</span><small id={`image-backend-hint-${option.id}`}>{backendHint(option)}</small>{option.live_verified === false && <small className="image-backend-untested"><Icon name="info" />Untested with the real service.</small>}</span>
          </div>)}</div>
          {backendField && <div className="image-provider-secret" key={backendField.id}><label className="field-label" htmlFor={`image-secret-${backendKey}`}>{backendField.display_name}</label><div className="input-with-action"><SecretInput id={`image-secret-${backendKey}`} value={drafts[backendKey] ?? ""} onChange={(next) => update({ imageGenerationCredentialDrafts: { ...drafts, [backendKey]: next } })} placeholder="Paste your key here" /><button type="button" className="input-action" disabled={!drafts[backendKey]?.trim() || savingKey === backendKey} onClick={() => imagegen && void saveCredential(imagegen, backendField.id)}>{savingKey === backendKey ? "Saving…" : "Store"}</button>{backendKeySaved && <button type="button" className="text-button" onClick={() => imagegen && void deleteCredential(imagegen, backendField.id)}>Delete</button>}</div><small className="muted">{backendKeySaved ? "Stored in the operating-system credential vault." : "Needed only for this backend. The key is not added to project files."}</small></div>}
          {backend?.settings.map((setting) => { const value = selection.route_settings[IMAGEGEN_PROVIDER_ID]?.[setting.key] ?? ""; const problem = imageSettingProblem(setting.kind, value); return <div className="image-provider-secret" key={setting.key}><Field label={`${imageSettingLabel(setting.key)}${setting.required ? "" : " (optional)"}`} value={value} onChange={(next) => setRouteSetting(IMAGEGEN_PROVIDER_ID, setting.key, next.trim())} placeholder={setting.default ?? undefined} />{problem && <small className="status-review" role="alert">{problem}</small>}</div>; })}
          {capabilities}
        </div>
      </div>}
      {catalog && legacyIds.map((id) => {
        const legacy = catalog.providers.find((candidate) => candidate.id === id);
        const name = legacy?.display_name ?? id;
        const target = legacy?.replaced_by ? backends.find((candidate) => candidate.id === legacy.replaced_by?.backend) : undefined;
        return <div className="image-backend-panel" key={id} role="group" aria-label={`${name} image provider`}>
          <p><strong>{name}</strong> is set up in this project. It keeps working.</p>
          {legacy && target ? <><p className="muted">hoi4-imagegen now covers it with the {target.display_name} backend.{legacy.replaced_by?.credential_moves.length ? " Moving keeps your saved key in this computer's credential store." : ""}</p><button type="button" className="button secondary" onClick={() => void moveToImagegen(legacy)}>Move to hoi4-imagegen ({target.display_name})</button></> : <p className="muted">hoi4-imagegen does not cover it yet. Nothing changes until it does.</p>}
        </div>;
      })}
      {retiredListed && <p className="muted image-note" role="note">GPTImage is retired. Setup no longer installs it; use the ChatGPT sign-in in hoi4-imagegen instead.</p>}
      {message && <p role="status" className="muted image-note">{message}</p>}
      {catalog && <p className="visually-hidden" aria-live="polite">{loadMessage}</p>}
    </section>
  </div>;
}

export function Components({ state, update }: { state: WizardState; update: (patch: Partial<WizardState>) => void }) {
  const [manifest, setManifest] = useState<SourceManifestPreview | null>(state.manifestPreview ?? null);
  const [manifestMessage, setManifestMessage] = useState(state.manifestPreview ? "Components loaded." : "Loading setup components…");
  const [manifestFailed, setManifestFailed] = useState(false);
  const [manifestRetrying, setManifestRetrying] = useState(false);
  const [manifestRequest, setManifestRequest] = useState(0);
  const manifestStatusRef = useRef<HTMLParagraphElement | null>(null);
  const account = useAccountDefaults();

  useEffect(() => {
    if (import.meta.env.DEV && window.__HOI4_DOCUMENTATION_STATE__ && state.manifestPreview) {
      setManifest(state.manifestPreview);
      setManifestMessage("Components loaded.");
      return;
    }
    let active = true;
    setManifest(null);
    if (!manifestRetrying) setManifestFailed(false);
    setManifestMessage("Loading setup components…");
    const returningFromRetry = manifestRetrying;
    const apply = (response: { value: SourceManifestPreview | null; error?: string }) => {
      if (!active) return;
      const result = response.value;
      if (!result) {
        setManifest(null);
        setManifestFailed(true);
        setManifestRetrying(false);
        setManifestMessage(response.error ? `The setup components could not be loaded: ${response.error}` : "The setup components could not be loaded.");
        return;
      }
      const environmentIds = new Set(result.components.filter((component) => component.coding_environment).map((component) => component.id));
      const requiredIds = result.components.filter((component) => !environmentIds.has(component.id) && manifestComponentSupportsPlatform(component) && providerSupportsComponent(component, result.components, state.aiProvider) && !component.optional).map((component) => component.id);
      const defaultProfileIds = ((result.profiles ?? []).find((profile) => profile.default)?.components ?? [])
        .filter((id) => !environmentIds.has(id) && result.components.some((component) => component.id === id && manifestComponentSupportsPlatform(component) && providerSupportsComponent(component, result.components, state.aiProvider)));
      const availableIds = new Set(result.components.map((component) => component.id));
      const supportedIds = new Set(result.components.filter((component) => manifestComponentSupportsPlatform(component) && providerSupportsComponent(component, result.components, state.aiProvider)).map((component) => component.id));
      const installedIds = new Set(state.installedComponentIds ?? []);
      const explicitlyRequestedIds = new Set(state.maintenanceOptionalSelections ?? []);
      const retainedSelections = state.selectedComponents.filter((id) => {
        const component = result.components.find((candidate) => candidate.id === id);
        return !environmentIds.has(id)
          && availableIds.has(id)
          && supportedIds.has(id)
          && (!state.existingInstallationDetected
            || component?.optional !== true
            || installedIds.has(id)
            || explicitlyRequestedIds.has(id));
      });
      const profileSelections = state.existingInstallationDetected
        ? defaultProfileIds.filter((id) => result.components.find((component) => component.id === id)?.optional !== true)
        : defaultProfileIds;
      const platformDefaultIds = state.existingInstallationDetected || currentUiPlatform() !== "linux"
        ? []
        : LINUX_ONLY_DEFAULT_COMPONENT_IDS.filter((id) => supportedIds.has(id));
      const selectedComponents = Array.from(new Set([
        ...retainedSelections,
        ...profileSelections,
        ...platformDefaultIds,
        ...Array.from(installedIds).filter((id) => !environmentIds.has(id) && availableIds.has(id) && supportedIds.has(id)),
        ...Array.from(explicitlyRequestedIds).filter((id) => availableIds.has(id) && supportedIds.has(id)),
        ...requiredIds,
      ]));
      // A new mod starts from the account's components and workflows, once, for the parts this source offers here.
      let ticked = selectedComponents;
      let accountPatch: Partial<WizardState> = {};
      const appliedKeys = [...(state.accountDefaultKeys ?? [])];
      if (account && state.mode === "new" && !state.existingInstallationDetected) {
        const offeredHere = (ids: string[]) => ids.filter((id) => supportedIds.has(id));
        const componentIds = offeredHere(optionalComponentUniverse(result.components));
        const wantedComponents = appliedKeys.includes("components") ? null : accountListFor(account.preferences, "components", componentIds);
        if (wantedComponents) { ticked = tickedWithAccountList(ticked, componentIds, wantedComponents) ?? ticked; appliedKeys.push("components"); }
        const workflowIds = offeredHere(workflowUniverse(result.components));
        const wantedWorkflows = appliedKeys.includes("workflows") ? null : accountListFor(account.preferences, "workflows", workflowIds);
        if (wantedWorkflows) {
          ticked = tickedWithAccountList(ticked, workflowIds, wantedWorkflows) ?? ticked;
          if (wantedWorkflows.includes("workflow.live_tools")) ticked = Array.from(new Set([...ticked, "workflow.live_testing"]));
          accountPatch = {
            meshSelected: wantedWorkflows.includes("workflow.3d"),
            superEventsSelected: wantedWorkflows.includes("workflow.super_events"),
            ...(workflowIds.includes("workflow.live_tools") ? { liveTesting: { provider: wantedWorkflows.includes("workflow.live_tools") ? "hoi4_live_tools" : "none" } as LiveTestingSelection } : {}),
          };
          appliedKeys.push("workflows");
        }
        if (appliedKeys.length !== (state.accountDefaultKeys ?? []).length) accountPatch = { ...accountPatch, accountDefaultKeys: appliedKeys, plan: undefined };
      }
      const rows = result.components.map((component) => manifestRow(component, ticked.includes(component.id), state.aiProvider, result.components));
      setManifest(result);
      setManifestMessage("Components loaded.");
      setManifestFailed(false);
      setManifestRetrying(false);
      update({ manifestPreview: result, components: rows, selectedComponents: ticked, ...accountPatch });
      if (returningFromRetry) window.setTimeout(() => manifestStatusRef.current?.focus(), 0);
    };
    // Every source change clears the stored manifest, so one in state belongs
    // to the current source; reuse it instead of fetching it again.
    if (state.manifestPreview && !returningFromRetry) apply({ value: state.manifestPreview });
    else void previewSourceManifestResult(state.sourceMode, state.pinnedRef).then(apply);
    return () => { active = false; };
  }, [state.sourceMode, state.pinnedRef, manifestRequest]);

  const rows = manifest?.components.map((component) => manifestRow(component, state.selectedComponents.includes(component.id), state.aiProvider, manifest.components)) ?? [];
  // Optional components that only exist to support another optional choice
  // (such as a portrait provider's helpers) are chosen through that choice.
  // Required components always stay visible.
  const optionalComponentIds = new Set((manifest?.components ?? []).filter((component) => component.optional).map((component) => component.id));
  const dependencyOnlyOptionalIds = new Set((manifest?.components ?? [])
    .filter((component) => component.optional)
    .flatMap((component) => component.dependencies)
    .filter((id) => optionalComponentIds.has(id)));
  const visibleRows = rows.filter((component) => !component.coding_environment && !component.id.startsWith("workflow.") && !dependencyOnlyOptionalIds.has(component.id));
  const toggle = (id: string) => {
    const component = rows.find((row) => row.id === id);
    if (!component || component.required || component.state === "blocked") return;
    const selected = component.selected ? state.selectedComponents.filter((value) => value !== id) : [...state.selectedComponents, id];
    const manifestComponent = manifest?.components.find((candidate) => candidate.id === id);
    const maintenanceOptionalSelections = state.existingInstallationDetected && manifestComponent?.optional
      ? component.selected
        ? (state.maintenanceOptionalSelections ?? []).filter((componentId) => componentId !== id)
        : Array.from(new Set([...(state.maintenanceOptionalSelections ?? []), id]))
      : state.maintenanceOptionalSelections;
    update({ selectedComponents: selected, maintenanceOptionalSelections, components: rows.map((row) => row.id === id ? { ...row, selected: !row.selected } : row) });
  };
  const retryManifest = () => {
    if (manifestRetrying) return;
    setManifestRetrying(true);
    setManifestRequest((request) => request + 1);
  };
  const recommendations = componentRecommendationsFromAnalysis(state.codexAnalysis, state.semanticComponentRecommendations).filter((item) => item.recommendation !== "not_recommended");
  const recommendationFor = new Map(recommendations.map((item) => [item.component_id, item]));
  const supportedHere = new Set((manifest?.components ?? []).filter((component) => manifestComponentSupportsPlatform(component) && providerSupportsComponent(component, manifest?.components ?? [], state.aiProvider)).map((component) => component.id));
  const componentsOffered = optionalComponentUniverse(manifest?.components ?? []).filter((id) => supportedHere.has(id));
  // The recommended parts: the setup package's default profile, the parts this
  // system needs, and the ones the setup assistant suggested. The default ones
  // start ticked; an assistant suggestion is only marked, never ticked for the user.
  const recommendedIds = new Set([
    ...((manifest?.profiles ?? []).find((profile) => profile.default)?.components ?? []),
    ...(state.existingInstallationDetected || currentUiPlatform() !== "linux" ? [] : LINUX_ONLY_DEFAULT_COMPONENT_IDS),
    ...recommendations.map((item) => item.component_id),
  ]);
  const selectedVisible = visibleRows.filter((component) => component.selected);
  const recommendedSelection = (component: ComponentRow) => component.required || (component.state !== "blocked" && recommendedIds.has(component.id));
  const hasRecommended = visibleRows.some((component) => !component.required && recommendedIds.has(component.id));
  const differsFromRecommended = visibleRows.some((component) => component.selected !== recommendedSelection(component));
  const useRecommended = () => {
    const visibleIds = new Set(visibleRows.map((component) => component.id));
    const selected = [...state.selectedComponents.filter((id) => !visibleIds.has(id)), ...visibleRows.filter(recommendedSelection).map((component) => component.id)];
    update({ selectedComponents: selected, components: rows.map((row) => visibleIds.has(row.id) ? { ...row, selected: recommendedSelection(row) } : row) });
  };
  const partTag = (component: ComponentRow) => {
    if (component.required) return <Status label="Required" tone="muted" />;
    const suggestion = recommendationFor.get(component.id);
    if (suggestion) return <Status label={componentRecommendationLabel(suggestion.recommendation)} tone={suggestion.recommendation === "required" ? "review" : "info"} />;
    return recommendedIds.has(component.id) ? <Status label="Recommended" tone="info" /> : null;
  };
  // The parts list is the step: every part shows with its tick, nothing to open first.
  return <div className="stack narrow"><section className="panel component-list" aria-labelledby="component-list-title"><div className="component-list-head"><h2 className="panel-title" id="component-list-title">Parts</h2>{manifest && <span className="component-count">{`${selectedVisible.length} of ${visibleRows.length} parts selected`}</span>}{manifest && !state.existingInstallationDetected && hasRecommended && differsFromRecommended && <button type="button" className="text-button component-use-recommended" onClick={useRecommended}>Use recommended</button>}</div><FromAccount settingKey="components" value={state.selectedComponents.filter((id) => componentsOffered.includes(id))} offered={componentsOffered} />{manifest && visibleRows.map((component) => { const reason = recommendationFor.get(component.id)?.reason; return <button type="button" key={component.id} className="component-row" onClick={() => toggle(component.id)} aria-pressed={component.selected} aria-disabled={component.required || component.state === "blocked" || undefined} disabled={component.required || component.state === "blocked"}><span className={`checkbox ${component.selected ? "checked" : ""}`}>{component.selected && <Icon name="check" />}</span><Icon name={componentIcon(component.id)} size={24} className="row-icon" /><span className="component-text"><span className="component-title"><strong>{component.title}</strong>{partTag(component)}</span><small>{component.detail}</small>{reason && <small className="component-reason">Setup assistant: {reason}</small>}</span><span className="size">{component.size}</span></button>; })}{manifestFailed || manifestRetrying ? <div className="callout block" role={manifestRetrying ? "status" : "alert"}><span>{manifestMessage}</span><button type="button" className="button secondary" aria-disabled={manifestRetrying || undefined} aria-busy={manifestRetrying || undefined} onClick={retryManifest}>{manifestRetrying ? "Loading components…" : "Retry loading components"}</button></div> : <p className={manifest ? "visually-hidden" : "muted component-loading"} role="status" tabIndex={-1} ref={manifestStatusRef}>{manifestMessage}</p>}<details><summary>Dependencies and file list</summary>{manifest ? <div className="manifest-details">{manifest.components.map((component) => <div key={component.id}><strong>{component.display_name}</strong><span>{component.dependencies.length ? `Requires ${component.dependencies.join(", ")}` : "No additional components required"}</span><small>Platforms: {component.platforms.join(", ")}</small><small>{component.expected_files.length === 1 ? "1 file" : `${component.expected_files.length} files`} · destination: {component.destination.path}</small>{component.expected_files.map((file) => <small className="manifest-file-path" key={`${component.id}-${file.path}`}>{file.path}</small>)}</div>)}</div> : <p className="muted">Dependencies appear after the components load.</p>}</details><details><summary>Choose source version</summary><label className="field"><span className="field-label">Version</span><select className="text-input" value={state.sourceMode} onChange={(event) => update({ sourceMode: event.target.value as WizardState["sourceMode"], pinnedRef: "", manifestPreview: undefined, components: [], codexAnalysis: undefined, codexAnalysisRecord: undefined, semanticComponentRecommendations: undefined, plan: undefined, transactionError: "Changing the source requires a new analysis before setup can continue." })}><option value="latest">Latest</option><option value="pinned_commit">Specific commit</option><option value="pinned_release">Release</option></select></label>{state.sourceMode !== "latest" && <Field label={state.sourceMode === "pinned_commit" ? "Commit" : "Release"} value={state.pinnedRef} onChange={(value) => update({ pinnedRef: value, manifestPreview: undefined, components: [], codexAnalysis: undefined, codexAnalysisRecord: undefined, semanticComponentRecommendations: undefined, plan: undefined, transactionError: "Changing the source requires a new analysis before setup can continue." })} mono placeholder={state.sourceMode === "pinned_commit" ? "40-character commit" : "v1.0.0"} />}</details><p className="component-source">From <ExternalLink href="https://github.com/hoopsmc/Agentic-HOI4-Modding">Agentic HOI4 Modding<Icon name="external" /></ExternalLink>. The download size appears before installation.</p></section></div>;
}

export function Workflows({ state, update }: { state: WizardState; update: (patch: Partial<WizardState>) => void }) {
  const [localDiscovery, setLocalDiscovery] = useState<LocalPortraitDiscovery>();
  const [localDiscoveryPending, setLocalDiscoveryPending] = useState(false);
  const [localInstallPending, setLocalInstallPending] = useState(false);
  const [localInstallMessage, setLocalInstallMessage] = useState<string>();
  const meshUnavailable = !meshWorkflowAvailable(state);
  const superEventsComponent = state.manifestPreview?.components.find((component) => component.id === "workflow.super_events");
  const superEventsUnavailable = Boolean(state.manifestPreview && (!superEventsComponent || !manifestComponentSupportsPlatform(superEventsComponent)));
  const manifestComponents = state.manifestPreview?.components ?? [];
  const dependencyOnlyWorkflowIds = new Set(manifestComponents
    .filter((component) => component.optional && component.id.startsWith("workflow."))
    .flatMap((component) => component.dependencies.filter((dependency) => dependency.startsWith("workflow."))));
  const genericWorkflowComponents = manifestComponents.filter((component) =>
    component.optional
    && component.id.startsWith("workflow.")
    && !dependencyOnlyWorkflowIds.has(component.id)
    && component.id !== "workflow.3d"
    && component.id !== "workflow.super_events"
    && component.id !== EXTENDER_COMPONENT
    && !component.id.startsWith("workflow.portraits")
  );
  const setWorkflow = (id: string, checked: boolean, patch: Partial<WizardState>) => {
    const isLiveTools = id === "workflow.live_tools";
    const liveTesting: LiveTestingSelection = { provider: checked ? "hoi4_live_tools" : "none" };
    const selectedComponents = checked
      ? Array.from(new Set([
        ...state.selectedComponents,
        id,
        ...(isLiveTools ? ["workflow.live_testing"] : []),
      ]))
      : state.selectedComponents.filter((componentId) => {
        if (componentId === id) return false;
        return !(isLiveTools && state.liveTesting.provider === "hoi4_live_tools" && componentId === "workflow.live_testing");
      });
    const genericMaintenanceChoice = state.existingInstallationDetected
      && id !== "workflow.3d"
      && id !== "workflow.super_events"
      && !id.startsWith("workflow.portraits");
    const maintenanceOptionalSelections = genericMaintenanceChoice
      ? checked
        ? Array.from(new Set([...(state.maintenanceOptionalSelections ?? []), id]))
        : (state.maintenanceOptionalSelections ?? []).filter((componentId) => componentId !== id)
      : state.maintenanceOptionalSelections;
    update({ ...patch, selectedComponents, maintenanceOptionalSelections, ...(id === "workflow.live_tools" ? { liveTesting } : {}) });
  };
  const portrait = state.portraitPipeline ?? DEFAULT_PORTRAIT_PIPELINE;
  const portraitComponents = manifestComponents.filter((component) => ["workflow.portraits.local", "workflow.portraits.runpod"].includes(component.id));
  const portraitAvailable = portraitComponents.some((component) => manifestComponentSupportsPlatform(component));
  const portraitPlatformUnavailable = portraitComponents.length > 0 && !portraitAvailable;
  const choosePortraitProvider = (provider: PortraitProviderId) => {
    const enabled = provider !== "disabled";
    const providerStatus: PortraitProviderStatus = provider === "disabled"
      ? "not_selected"
      : provider === "local"
        ? "needs_hardware"
        : "needs_runpod";
    const selectedComponents = enabled
      ? Array.from(new Set([...state.selectedComponents.filter((id) => !id.startsWith("workflow.portraits")), ...portraitComponentIdsFor(provider)]))
      : state.selectedComponents.filter((id) => !id.startsWith("workflow.portraits"));
    update({
      portraitPipeline: { ...portrait, enabled, provider, providerStatus, mcpRegistered: false, portraitsKeptFromRetiredCloud: false },
      selectedComponents,
      transactionError: undefined,
    });
  };
  const inspectLocal = async () => {
    if (localDiscoveryPending) return;
    setLocalDiscoveryPending(true);
    const result = await inspectLocalPortraitProvider(portrait.localComfyuiRoot, portrait.localServerUrl);
    setLocalDiscoveryPending(false);
    if (!result) {
      update({ portraitPipeline: { ...portrait, providerStatus: "temporarily_unavailable" }, transactionError: "The local ComfyUI check could not be started." });
      return;
    }
    setLocalDiscovery(result);
    const knownStatuses: PortraitProviderStatus[] = ["not_selected", "ready", "needs_authorization", "needs_subscription", "needs_huggingface_access", "needs_models", "needs_workflow_install", "needs_hardware", "needs_runpod", "unreachable", "temporarily_unavailable"];
    const providerStatus = knownStatuses.includes(result.status as PortraitProviderStatus) ? result.status as PortraitProviderStatus : "temporarily_unavailable";
    update({
      portraitPipeline: {
        ...portrait,
        providerStatus,
        localComfyuiRoot: result.detectedRoot || portrait.localComfyuiRoot,
      },
      transactionError: undefined,
    });
  };
  const installLocal = async () => {
    if (localInstallPending) return;
    const root = localDiscovery?.detectedRoot || portrait.localComfyuiRoot;
    if (!root) {
      setLocalInstallMessage("Choose or find a ComfyUI folder first.");
      return;
    }
    setLocalInstallPending(true);
    const result = await installLocalPortraitWorkflows(root);
    setLocalInstallPending(false);
    if (result.error || !result.value) {
      setLocalInstallMessage(result.error ?? "The pinned portrait workflows could not be installed.");
      return;
    }
    setLocalInstallMessage(result.value.message);
    if (result.value.status === "ready") {
      update({ portraitPipeline: { ...portrait, localComfyuiRoot: root, providerStatus: "needs_models" }, transactionError: undefined });
    }
  };
  // The two report choices sit in the same column and card style as the workflows, one switch row each.
  const reports = state.maintenanceMode ? undefined : <section className="panel consent-panel" aria-label="Reports">
    <FaultReportsBox checked={state.reportToolFaults} onChange={(checked) => update({ reportToolFaults: checked })} />
    <UsageConsentBox checked={state.shareUsageData} onChange={(checked) => update({ shareUsageData: checked })} />
  </section>;
  return <PortraitProviderSetup state={state} portrait={portrait} portraitAvailable={portraitAvailable} portraitPlatformUnavailable={portraitPlatformUnavailable} update={update} localDiscovery={localDiscovery} localDiscoveryPending={localDiscoveryPending} localInstallPending={localInstallPending} localInstallMessage={localInstallMessage} inspectLocal={inspectLocal} installLocal={installLocal} choosePortraitProvider={choosePortraitProvider} meshUnavailable={Boolean(meshUnavailable)} superEventsUnavailable={superEventsUnavailable} genericWorkflowComponents={genericWorkflowComponents} setWorkflow={setWorkflow} after={<><ExtenderEntry state={state} update={update} /><AcceleratorEntry state={state} update={update} />{reports}</>} />;
}

export const PREVIEW_GALLERY_HINT = "Ask the agent for a preview or a prototype";

/** Opens the kit's preview gallery (previews, prototype pages and image
 * batches) that the agent writes into the mod. Setup finds the page itself
 * and looks again whenever its window gets the focus back. */
export function PreviewGalleryAction({ projectRoot }: { projectRoot: string }) {
  const [page, setPage] = useState<string | null>(null);
  const [message, setMessage] = useState<string>();
  useEffect(() => {
    let current = true;
    const look = () => void previewGalleryPageResult(projectRoot).then((result) => { if (current) setPage(result.value ?? null); });
    look();
    window.addEventListener("focus", look);
    return () => { current = false; window.removeEventListener("focus", look); };
  }, [projectRoot]);
  const open = async () => {
    const result = await openPreviewGalleryResult(projectRoot);
    setMessage(result.error === undefined ? undefined : result.error || "The preview gallery could not be opened.");
  };
  // One row like the checks above it: what it is on the left, the button on the right.
  return <div className="check-row preview-gallery-action">
    <span className="preview-gallery-copy"><strong>Preview gallery</strong><small id="preview-gallery-help" className="muted">{page ? "Previews, prototype pages and image batches the agent made, in your browser." : `${PREVIEW_GALLERY_HINT}.`}</small></span>
    <button type="button" className="button secondary small" disabled={!page} aria-describedby="preview-gallery-help" onClick={() => void open()}>Open preview gallery<Icon name="external" /></button>
    {message && <p className="preview-gallery-message" role="alert">{message}</p>}
  </div>;
}

/** The steps under the "3D models workflow" toggle, identical on every platform. */
function ThreeDSubSteps({ state, update }: { state: WizardState; update: (patch: Partial<WizardState>) => void }) {
  return <div className="workflow-provider-panel" role="group" aria-label="3D models workflow steps">
    <ToggleRow icon="motion" label="Humanoid motion library" detail="Ready-made animations for humanoid units, about 6 MB" checked={state.meshMotionLibrary !== false} onChange={(checked) => update({ meshMotionLibrary: checked })} />
    <div className="workflow-provider-summary">
      <Status label="Tripo: recommended" tone="info" />
      <span>Tripo gives better, more reliable results and is tested more. No account yet, or want to subscribe?</span>
      <ExternalLink href={tripoSignup.url}>Sign up for Tripo (referral link)</ExternalLink>
    </div>
    <TripoRouteStep state={state} update={update} />
    <div className="workflow-provider-summary">
      <Status label="Meshy key: optional" tone="info" />
      <span>Meshy is fully supported for every kind of model. Store its key here or later; Setup keeps it in your computer's credential vault.</span>
      <ExternalLink href={COMMUNITY_LINKS.meshyReferral}>Sign up for Meshy (referral link)</ExternalLink>
    </div>
  </div>;
}

/** The Tripo route sub-step: the MCP route (default) or the website. */
export function TripoRouteStep({ state, update }: { state: WizardState; update: (patch: Partial<WizardState>) => void }) {
  const { supported, unsupported } = tripoClients(state);
  const route = effectiveTripoRoute(state);
  const kitLacksMcp = !kitShipsTripoMcp(state.manifestPreview);
  const mcpUnavailable = supported.length === 0 || kitLacksMcp;
  // On a new install the tripo entry exists only after Setup installs, so
  // the sign-in waits for the last screen. In Update and repair it can
  // happen here.
  const installed = state.existingInstallationDetected === true;
  return <div className="workflow-provider-fields tripo-route" role="group" aria-labelledby="tripo-route-label">
    <span className="field-label" id="tripo-route-label">How the agent reaches Tripo</span>
    <FromAccount settingKey="models_3d_route" value={route} />
    <div className="radio-row" role="radiogroup" aria-labelledby="tripo-route-label">
      {TRIPO_ROUTE_OPTIONS.map((option) => {
        const disabled = option.id === "mcp" && mcpUnavailable;
        return <label className="radio-option" key={option.id}>
          <input type="radio" name="tripo-route" value={option.id} checked={route === option.id} disabled={disabled} onChange={() => update({ tripoRoute: option.id })} />
          <Icon name={option.id === "mcp" ? "boxes" : "website"} size={32} className="row-icon" />
          <span><strong>{disabled ? option.label.replace(/\s*\(recommended\)/i, "") : option.label}</strong><small>{option.detail}</small></span>
        </label>;
      })}
    </div>
    <p className="workflow-resource-note tripo-cost-note">{TRIPO_COST_NOTE}</p>
    {kitLacksMcp && <p className="workflow-resource-note">{TRIPO_KIT_LACKS_MCP_NOTE}</p>}
    {unsupported.length > 0 && <ul className="tripo-unsupported" role="list" aria-label="Clients on the website route">
      {unsupported.map((id) => {
        const detail = tripoUnsupportedDetail(id);
        return <li key={id}><strong>{codingEnvironmentLabel(id as CodingEnvironmentId, state.manifestPreview)}</strong> {tripoUnsupportedReason(id)}{detail && <details><summary>Details</summary><small>{detail}</small></details>}</li>;
      })}
    </ul>}
    {route === "website"
      ? <div className="workflow-provider-summary"><Status label="Website route" tone="info" /><span>{TRIPO_WEBSITE_NOTE}{state.existingInstallationDetected ? " Update removes the tripo entry Setup added. A file you changed since is listed for review instead." : ""}</span></div>
      : <>
        <div className="workflow-provider-summary">
          <Status label="MCP route" tone="info" />
          <span>Setup adds Tripo&apos;s server <code>{TRIPO_MCP_URL}</code> to each client below and stores no key. {TRIPO_SIGN_IN_WHEN[installed ? "now" : "after"]}</span>
        </div>
        <TripoSignIn state={state} when={installed ? "now" : "after"} />
      </>}
  </div>;
}

/** Each ticked client's sign-in line, in the default view, with Check. Check
 * asks the clients again on every press, so signing in and pressing Check
 * shows Connected without restarting Setup. `onSignedIn` hears whether at
 * least one client is connected or confirmed. */
export function TripoSignIn({ state, when, terminalButton = false, onSignedIn }: { state: WizardState; when: TripoSignInWhen; terminalButton?: boolean; onSignedIn?: (signedIn: boolean) => void }) {
  const [check, setCheck] = useState<TripoMcpCheck>();
  const [checkError, setCheckError] = useState<string>();
  const [checking, setChecking] = useState(false);
  const projectRoot = state.identity.projectRoot ?? "";
  const [, setConfirmations] = useState(0);
  const setConfirmed = (clientId: string, value: boolean) => {
    setTripoSignInConfirmed(projectRoot, clientId, value);
    setConfirmations((count) => count + 1);
  };
  const { supported } = tripoClients(state);
  const runCheck = async () => {
    if (checking) return;
    setChecking(true);
    setCheckError(undefined);
    const result = await tripoMcpCheck(state.identity.projectRoot, supported);
    setChecking(false);
    if (result.value) setCheck(result.value);
    else setCheckError(result.error ?? "The check could not run.");
  };
  // Before a new install there is no entry to sign in to, so the Check
  // waits for the Ready screen.
  const canCheck = when === "now";
  const rows = supported.map((id) => {
    const signIn = TRIPO_SIGN_IN[id];
    // Clients Setup cannot ask are confirmed by the user instead.
    const askable = signIn.cliCheck;
    const result = askable ? check?.clients.find((client) => client.clientId === id) : undefined;
    const confirmed = !askable && tripoSignInConfirmed(projectRoot, id);
    const connected = result?.state === "connected";
    const status = !askable
      ? confirmed ? { label: "Confirmed", tone: "pass" as const } : { label: "You confirm this one", tone: "muted" as const }
      : result ? { label: tripoCheckLabel(result.state), tone: tripoCheckTone(result.state) } : undefined;
    return { id, signIn, askable, result, confirmed, connected, status };
  });
  const signedIn = rows.some((row) => row.connected || row.confirmed);
  useEffect(() => { onSignedIn?.(signedIn); }, [signedIn, onSignedIn]);
  return <div className="tripo-route tripo-sign-in-panel">
        <ul className="tripo-sign-in" role="list" aria-label="Sign in to Tripo">
          {rows.map(({ id, signIn, askable, result, confirmed, connected, status }) => {
            const label = codingEnvironmentLabel(id as CodingEnvironmentId, state.manifestPreview);
            const note = result && ["pending_approval", "not_found"].includes(result.state) ? result.detail : undefined;
            // Once a client is connected its instruction moves into Details.
            const done = connected || confirmed;
            return <li key={id} data-client={id}>
              <span className="tripo-client-head"><strong>{label}</strong>{status && canCheck && <Status label={status.label} tone={status.tone} />}</span>
              {done && canCheck ? <span className="tripo-ready-line">{`Tripo is ready for ${label}.`}</span> : <TripoSignInText clientId={id} when={when} terminalButton={terminalButton} />}
              {note && <small className="tripo-client-note">{note}</small>}
              {!askable && canCheck && <label className="tripo-confirm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(id, event.target.checked)} /> I signed in (Setup cannot ask this client)</label>}
              <details><summary>Details</summary><ul>
                {done && canCheck && <li><small><TripoSignInText clientId={id} when={when} terminalButton={terminalButton} /></small></li>}
                {[...signIn.details, TRIPO_ACCOUNT_NOTE].map((detail) => <li key={detail}><small>{detail}</small></li>)}
              </ul></details>
            </li>;
          })}
        </ul>
        {canCheck && <div className="tripo-check-row">
          <button type="button" className="button secondary" aria-busy={checking || undefined} disabled={checking} onClick={() => void runCheck()}>{checking ? "Checking Tripo…" : "Check"}</button>
          <small>{TRIPO_CHECK_NOTE}</small>
        </div>}
        {checkError && <small className="tripo-note" role="alert">{checkError}</small>}
        {check && !(check.reachability.reachable && signedIn) && <div className="tripo-reachability" role="status">
          {check.reachability.reachable
            ? <small>{TRIPO_REACHABLE_NOTE}</small>
            : <><Status label="Tripo server not reachable" tone="review" /><small>{check.reachability.detail}</small></>}
        </div>}
  </div>;
}

/** A client's sign-in line, with its command in mono. */
function TripoSignInText({ clientId, when, terminalButton = false }: { clientId: string; when: TripoSignInWhen; terminalButton?: boolean }) {
  const line = tripoSignInLine(clientId, when, terminalButton);
  const command = TRIPO_SIGN_IN[clientId]?.command;
  const at = command ? line.indexOf(command) : -1;
  return <><span className="tripo-sign-in-line">
    {at < 0 || !command ? line : <>{line.slice(0, at)}<code>{command}</code>{line.slice(at + command.length)}</>}
  </span>{at >= 0 && command && <CopyCommandButton command={command} />}</>;
}

function PortraitProviderSetup({
  state,
  portrait,
  portraitAvailable,
  portraitPlatformUnavailable,
  update,
  localDiscovery,
  localDiscoveryPending,
  localInstallPending,
  localInstallMessage,
  inspectLocal,
  installLocal,
  choosePortraitProvider,
  meshUnavailable,
  superEventsUnavailable,
  genericWorkflowComponents,
  setWorkflow,
  after,
}: {
  state: WizardState;
  portrait: PortraitPipelineState;
  portraitAvailable: boolean;
  portraitPlatformUnavailable: boolean;
  update: (patch: Partial<WizardState>) => void;
  localDiscovery?: LocalPortraitDiscovery;
  localDiscoveryPending: boolean;
  localInstallPending: boolean;
  localInstallMessage?: string;
  inspectLocal: () => Promise<void>;
  installLocal: () => Promise<void>;
  choosePortraitProvider: (provider: PortraitProviderId) => void;
  meshUnavailable?: boolean;
  superEventsUnavailable: boolean;
  genericWorkflowComponents: ManifestComponentPreview[];
  setWorkflow: (id: string, checked: boolean, patch: Partial<WizardState>) => void;
  /** Rendered in the same column, under the workflows card. */
  after?: ReactNode;
}) {
  const manifestParts = state.manifestPreview?.components ?? [];
  const workflowsOffered = workflowUniverse(manifestParts).filter((id) => manifestParts.some((component) => component.id === id && manifestComponentSupportsPlatform(component)));
  const localStatus = localDiscovery?.status === "ready" ? "Local provider ready" : "Local setup needs review";
  const localTone: StatusTone = localDiscovery?.status === "ready" ? "pass" : "review";
  const runpodInstall = "scripts/install_runpod.sh /workspace/runpod-slim/ComfyUI";
  const meshComponent = state.manifestPreview?.components.find((component) => component.id === "workflow.3d");
  const meshPlatformUnavailable = Boolean(meshComponent && !manifestComponentSupportsPlatform(meshComponent));
  const meshProviderUnavailable = Boolean(meshComponent && !providerSupportsComponent(meshComponent, state.manifestPreview?.components ?? [], state.aiProvider));
  const meshUnavailableReason = meshPlatformUnavailable
    ? unavailableHereSentence("workflow.3d")
    : meshProviderUnavailable
      ? "This workflow requires Codex as the setup assistant."
      : "Unavailable in the selected source version";
  return <div className="stack narrow workflows-step">
    <section className="panel">
      <FromAccount settingKey="workflows" value={state.selectedComponents.filter((id) => workflowsOffered.includes(id))} offered={workflowsOffered} also={[{ settingKey: "portraits_route", value: portrait.provider }]} />
      <ToggleRow icon="box" label="3D models workflow" detail={meshUnavailable ? meshUnavailableReason : "Prepares Blender with the HOI4 mesh tools and HOI4 Blender Tools, for Tripo or Meshy models"} checked={state.meshSelected && !meshUnavailable} disabled={Boolean(meshUnavailable)} onChange={(checked) => setWorkflow("workflow.3d", checked, { meshSelected: checked })} />
      {state.meshSelected && !meshUnavailable && <ThreeDSubSteps state={state} update={update} />}
      <ToggleRow icon="star" label="Super Events workflow" detail={superEventsUnavailable ? (superEventsComponentUnavailableOnComputer(state) ? "Not available on this computer" : "Unavailable in the selected source version") : "Adds a ready-to-use popup, templates, example, and reusable registration workflow"} checked={state.superEventsSelected && !superEventsUnavailable} disabled={superEventsUnavailable} onChange={(checked) => setWorkflow("workflow.super_events", checked, { superEventsSelected: checked })} />
      <ToggleRow icon="portrait" label="ComfyUI portrait production" detail={!portraitAvailable ? (portraitPlatformUnavailable ? "Not available on this computer" : "Unavailable in the selected source version") : "Optional provider-backed portraits with a source-based fallback"} checked={portrait.enabled && portraitAvailable} disabled={!portraitAvailable} onChange={(checked) => choosePortraitProvider(checked ? "local" : "disabled")} />
      <RetiredCloudPortraitNotice portrait={portrait} choose={choosePortraitProvider} />
      {portraitAvailable && portrait.enabled && <div className="workflow-provider-panel">
        <p className="workflow-resource-note">{PORTRAIT_RESOURCE_REQUIREMENT}</p>
        <span className="field-label" id="portrait-provider-label">Portrait provider</span>
        <div className="radio-row" role="radiogroup" aria-labelledby="portrait-provider-label">
          {(["local", "runpod"] as PortraitProviderId[]).map((provider) => <label className="radio-option" key={provider}>
            <input type="radio" name="portrait-provider" checked={portrait.provider === provider} onChange={() => choosePortraitProvider(provider)} />
            <Icon name={provider === "local" ? "computer" : "server"} size={32} className="row-icon" />
            <span><strong>{provider === "local" ? "Local ComfyUI" : "RunPod"}</strong><small>{provider === "local" ? "Runs on this computer with your own ComfyUI and models" : "Runs on a RunPod server you rent. Setup gives the install steps"}</small></span>
          </label>)}
        </div>
        {portrait.provider === "local" && <div className="workflow-provider-fields">
          <Field label="Local ComfyUI folder" value={portrait.localComfyuiRoot} onChange={(value) => update({ portraitPipeline: { ...portrait, localComfyuiRoot: value } })} placeholder="Optional configured folder" mono />
          <Field label="Local server" value={portrait.localServerUrl} onChange={(value) => update({ portraitPipeline: { ...portrait, localServerUrl: value } })} mono />
          <button type="button" className="button secondary" disabled={localDiscoveryPending} onClick={() => void inspectLocal()}>{localDiscoveryPending ? "Checking local setup…" : "Check local setup"}</button>
          <button type="button" className="button secondary" disabled={localInstallPending || !(localDiscovery?.detectedRoot || portrait.localComfyuiRoot)} onClick={() => void installLocal()}>{localInstallPending ? "Installing pinned workflows…" : "Install pinned workflows"}</button>
          {localInstallMessage && <small className="muted" role="status">{localInstallMessage}</small>}
          {localDiscovery && <div className="workflow-provider-summary">
            <Status label={localStatus} tone={localTone} />
            <span>{localDiscovery.detectedRoot ? `Detected root: ${localDiscovery.detectedRoot}` : "No ComfyUI root detected"}</span>
            <span>GPU: {localDiscovery.gpuName ? `${localDiscovery.gpuName}${localDiscovery.vramGb ? ` (${localDiscovery.vramGb.toFixed(1)} GiB)` : ""}` : "Not detected"}</span>
            <span>Workflows: {localDiscovery.workflowStatus}; models: {localDiscovery.modelStatus}; server: {localDiscovery.serverStatus}</span>
            <small>{localDiscovery.message}</small>
            <small>Workflow install: <code>{localDiscovery.installCommand}</code></small>
          </div>}
        </div>}
        {portrait.provider === "runpod" && <div className="workflow-provider-fields">
          <Field label="RunPod URL" value={portrait.runpodUrl} onChange={(value) => update({ portraitPipeline: { ...portrait, runpodUrl: value } })} placeholder="Optional HTTPS URL" mono />
          <div className="workflow-provider-summary"><Status label="RunPod setup deferred" tone="review" /><span>Open the pod URL after the pinned workflow package is installed and visible.</span><small>Run the pinned install script: <code>{runpodInstall}</code></small></div>
        </div>}
        {portrait.provider !== "runpod" && <div className="workflow-provider-summary"><Status label={portrait.providerStatus === "ready" ? "Provider ready" : "Setup deferred"} tone={portrait.providerStatus === "ready" ? "pass" : "review"} /><span>Current portrait workflow commit: <code>{portrait.workflowCommit.slice(0, 12)}</code></span></div>}
      </div>}
      {genericWorkflowComponents.map((component) => {
        const platformUnavailable = !manifestComponentSupportsPlatform(component);
        const providerUnavailable = !providerSupportsComponent(component, state.manifestPreview?.components ?? [], state.aiProvider);
        const unavailable = platformUnavailable || providerUnavailable;
        const detail = platformUnavailable
          ? "Not available on this computer"
          : providerUnavailable
            ? "This workflow requires Codex as the setup assistant."
            : component.description ?? "Optional workflow declared by the selected source version";
        return <ToggleRow key={component.id} icon={/live/.test(component.id) ? "play" : /preview|gallery|image/.test(component.id) ? "image" : "workflow"} label={component.display_name} detail={detail} checked={state.selectedComponents.includes(component.id) && !unavailable} disabled={unavailable} onChange={(checked) => setWorkflow(component.id, checked, {})} />;
      })}
    </section>
    {after}
  </div>;
}

function WorkflowDeclaration({ state }: { state: WizardState }) {
  const component = state.manifestPreview?.components.find((candidate) => candidate.id === "workflow.3d" && state.selectedComponents.includes(candidate.id));
  if (!component) {
    return <details><summary>Workflow details</summary><p className="muted">Tools, requirements, and checks appear after the selected source version is loaded.</p></details>;
  }
  const tools = component.required_tools.map((tool) => tool.id).join(", ") || "None declared";
  const health = component.required_tools.flatMap((tool) => tool.health_checks).join(", ") || "None declared";
  const validation = component.validation.map((rule) => `${rule.id} · ${rule.severity}`).join(", ") || "None declared";
  return <details><summary>Workflow details</summary><div className="manifest-details"><div><strong>Source</strong><span>{component.source.path}</span></div><div><strong>Destination</strong><span>{component.destination.path}</span></div><div><strong>Tools</strong><span>{tools}</span></div><div><strong>Health checks</strong><span>{health}</span></div><div><strong>Setup checks</strong><span>{validation}</span></div></div></details>;
}

export function Mesh({ state, update }: { state: WizardState; update: (patch: Partial<WizardState>) => void }) {
  const save = async () => {
    const value = state.meshKeyDraft;
    update({ meshKeyDraft: "" });
    const result = await storeMeshyCredential(value);
    update({ meshKeyStatus: result ? "present" : "missing", meshCredentialReference: result ?? undefined });
  };
  const credentialLabel = state.meshKeyStatus === "present" ? "Stored; checking…" : state.meshKeyStatus === "verified" ? "Ready" : "Not stored yet";
  const remove = async () => {
    if (!state.meshCredentialReference) return;
    if (await removeMeshyCredential(state.meshCredentialReference)) {
      update({ meshKeyStatus: "missing", meshCredentialReference: undefined, transactionError: undefined });
    } else {
      update({ transactionError: "The operating-system credential was not removed; no project files were changed." });
    }
  };
  return <div className="stack narrow"><section className="panel form-panel"><label className="field-label" htmlFor="meshy-key">Meshy API key</label><p className="muted">A Meshy key is optional. Meshy is fully supported for every kind of model. Tripo is recommended because it gives better, more reliable results and is tested more, and it needs no key here. Meshy.ai may charge for provider usage: review its current pricing and account limits before using a key.</p><input id="meshy-key" className="text-input focused" type="password" value={state.meshKeyDraft} onChange={(event) => update({ meshKeyDraft: event.target.value })} autoComplete="off" /><div className="button-row mesh-actions"><button type="button" className="button primary" onClick={save} disabled={!state.meshKeyDraft.trim()}>Store</button><button type="button" className="button secondary" onClick={() => update({ meshKeyDraft: "", meshKeyStatus: state.meshCredentialReference ? "present" : "missing", screen: "mcp" })}>Configure later</button>{state.meshCredentialReference && <button type="button" className="text-button" onClick={() => void remove()}>Delete stored key</button>}</div></section><section className="panel"><div className="list-row"><div><strong>Key storage</strong><span>Kept in your computer's credential vault and passed to the 3D tools only while they run</span></div><Status label={credentialLabel} tone={state.meshKeyStatus === "verified" ? "pass" : state.meshKeyStatus === "present" ? "info" : "muted"} /></div><WorkflowDeclaration state={state} /></section></div>;
}

export function Mcp({ state }: { state: WizardState }) {
  const selectedEnvironmentIds = new Set([state.primaryCodingEnvironment, ...(state.additionalCodingEnvironments ?? [])]);
  const component = state.manifestPreview?.components.find((candidate) => {
    const selected = state.selectedComponents.includes(candidate.id)
      || (candidate.id === "mcp.hoi4_agent_tools" && selectedEnvironmentIds.size > 0);
    return selected
      && (candidate.category === "mcp" || candidate.id === "mcp.hoi4_agent_tools")
      && manifestComponentSupportsPlatform(candidate);
  });
  const toolText = component?.required_tools.map((tool) => `${tool.id}${tool.version ? ` ${tool.version}` : ""}`).join(", ") || "None declared";
  const environmentText = component?.environment.map((environment) => `${environment.name}${environment.secret ? " · secret" : ""}`).join(", ") || "None declared";
  const capabilityText = component?.capabilities.join(", ") || "None declared";
  const healthText = component?.required_tools.flatMap((tool) => tool.health_checks).join(", ") || "No health checks declared";
  // Technical details list only what the component declares: a list of "None declared" rows tells the user nothing.
  const technicalFacts = ([
    ["Tools", component?.required_tools.length ? toolText : ""],
    ["Environment names", component?.environment.length ? environmentText : ""],
    ["Capabilities", component?.capabilities.length ? capabilityText : ""],
    ["Health checks", component?.required_tools.some((tool) => tool.health_checks.length) ? healthText : ""],
    ["Setup checks", component?.validation.map((rule) => `${rule.id} · ${rule.severity}`).join(", ") ?? ""],
  ] as Array<[string, string]>).filter(([, value]) => value);
  const liveTools = state.selectedComponents.includes("workflow.live_tools")
    ? state.manifestPreview?.components.find((candidate) => candidate.id === "workflow.live_tools" && manifestComponentSupportsPlatform(candidate))
    : undefined;
  return <div className="stack narrow mcp-review"><section className="panel"><PanelTitle title="Integrations" />{liveTools && <div className="server-row"><img className="server-icon server-icon-image" src={appIcon} alt="" aria-hidden="true" /><span><strong>{liveTools.display_name}</strong><small>Optional live-game MCP server. Register it once for your user with the command in the installed setup guide.</small></span><Status label="Per-user setup" tone="info" /></div>}{component ? <div className="server-row"><img className="server-icon server-icon-image" src={appIcon} alt="" aria-hidden="true" /><span><strong>{component.display_name}</strong><small>{manifestComponentDescription(component) ?? "Selected integration"}</small></span></div> : <p className="muted">No integration is selected.</p>}{component && technicalFacts.length > 0 && <details><summary>Technical details</summary><div className="manifest-details">{technicalFacts.map(([label, value]) => <div key={label}><strong>{label}</strong><span>{value}</span></div>)}</div></details>}</section><section className="panel"><PanelTitle title="Credentials" />{state.meshSelected && <div className="list-row"><div><strong>Meshy API key</strong><span>Stored securely by this computer</span></div><Status label={state.meshKeyStatus === "present" || state.meshKeyStatus === "verified" ? "Stored" : "Not stored yet"} tone={state.meshKeyStatus === "present" || state.meshKeyStatus === "verified" ? "pass" : "muted"} /></div>}<div className="list-row"><div><strong>Project secrets</strong><span>Secret values are never added to the project.</span></div><Status label="Protected" tone="info" /></div></section></div>;
}

/** The Setup defaults the desktop flow reads (src/accounts/flowDefaults.ts), with the names its screens use. */
function desktopSetupDefaults(manifest: SourceManifestPreview | null | undefined) {
  // The clients the loaded setup package offers, or the known five before one is loaded.
  const clients = manifest ? codingEnvironmentOptions(manifest).map((option) => ({ id: option.id as string, label: option.label })) : CODING_CLIENT_CHOICES;
  return DESKTOP_SETUP_DEFAULTS.map((field) => field.key === "coding_client" || field.key === "extra_clients" ? { ...field, options: clients } : field);
}
const DESKTOP_SETUP_DEFAULTS = [
  { key: "git_mode" as const, options: [{ id: "initialize", label: "Initialize a Git repository" }, { id: "skip", label: "Skip Git setup" }] },
  { key: "models_3d_route" as const, options: TRIPO_ROUTE_OPTIONS.map((option) => ({ id: option.id, label: option.label.replace(/\s*\(recommended\)/i, "") })) },
  { key: "coding_client" as const, options: CODING_CLIENT_CHOICES },
  { key: "extra_clients" as const, options: CODING_CLIENT_CHOICES, multiple: true },
  { key: "agent_permissions" as const, options: PERMISSION_CHOICES },
  { key: "components" as const, options: COMPONENT_CHOICES, multiple: true },
  { key: "workflows" as const, options: WORKFLOW_CHOICES, multiple: true },
  { key: "imagegen_route" as const, options: IMAGEGEN_BACKEND_CHOICES },
  { key: "portraits_route" as const, options: PORTRAIT_CHOICES },
];

export function Git({ state, update }: { state: WizardState; update: (patch: Partial<WizardState>) => void }) {
  const onlineAction = state.gitOnlineAction ?? "none";
  const repository = state.gitHubRepository || state.identity?.projectId || "my-mod";
  const chooseGitMode = (mode: WizardState["gitMode"]) => update({ gitMode: mode, ...(mode === "skip" ? { gitOnlineAction: "none" as const } : {}), ...(mode !== "initialize" && !state.gitBranch.trim() ? { gitBranch: "main" } : {}) });
  const chooseOnlineAction = (action: GitOnlineAction) => update({ gitOnlineAction: action });
  const gitModes = state.mode === "new" && state.gitMode !== "preserve" ? (["initialize", "skip"] as const) : (["initialize", "preserve", "skip"] as const);
  return <div className="stack narrow"><section className="panel"><FromAccount settingKey="git_mode" value={state.gitMode} />{gitModes.map((mode) => <label key={mode} className="radio-row"><input type="radio" name="git-mode" checked={state.gitMode === mode} onChange={() => chooseGitMode(mode)} /><span><strong>{mode === "initialize" ? "Initialize a Git repository" : mode === "preserve" ? "Preserve the existing repository" : "Skip Git setup"}</strong><small>{mode === "initialize" ? "Tracks your changes: creates the repository, a .gitignore and a first commit" : mode === "preserve" ? "Keep remotes, history, and branch state" : "Continue without creating a Git repository"}</small></span>{mode === "initialize" && <Status label="Recommended" tone="info" />}</label>)}{state.gitMode === "initialize" && <div className="git-details"><div className="form-grid"><Field label="Default branch" value={state.gitBranch} onChange={(value) => update({ gitBranch: value })} /><label className="field"><span className="field-label">Initial commit</span><select className="text-input" value={state.initialCommit ? "after-validation" : "none"} onChange={(event) => update({ initialCommit: event.target.value === "after-validation" })}><option value="after-validation">Create after setup checks</option><option value="none">Do not create</option></select></label></div></div>}</section>{state.gitMode !== "skip" && <section className="panel online-git-choices"><PanelTitle title="Online Git" /><p className="muted">Git keeps every version of your mod. A remote is an online copy, for example on GitHub.</p>{(["none", "push_remote", "create_public_github"] as const).map((action) => <label key={action} className="radio-row"><input type="radio" name="git-online-action" checked={onlineAction === action} onChange={() => chooseOnlineAction(action)} /><span><strong>{action === "none" ? "Keep this project local" : action === "push_remote" ? "Push to an existing remote" : "Create a public GitHub repository"}</strong><small>{action === "none" ? "No online action will run." : action === "push_remote" ? "Push this branch after setup." : "Create the repository as public, then push this project."}</small></span>{action === "create_public_github" && <Status label="Asks you first" tone="info" />}</label>)}{onlineAction === "push_remote" && <><div className="form-grid"><Field label="Remote name" value={state.gitRemoteName} onChange={(value) => update({ gitRemoteName: value })} placeholder="origin" /><Field label="Remote URL" value={state.gitRemoteUrl} onChange={(value) => update({ gitRemoteUrl: value })} placeholder="https://github.com/owner/repo.git" mono /></div><p className="muted">The remote must already be configured and signed in through your Git credential helper.</p></>}{onlineAction === "create_public_github" && <><Field label="GitHub repository" value={repository} onChange={(value) => update({ gitHubRepository: value })} placeholder="my-hoi4-mod" /><p className="muted">The app uses the GitHub sign-in already set up on this computer. It asks you to approve publication after setup.</p></>}</section>}</div>;
}

const TOOL_DOWNLOADS: Array<{ match: RegExp; name: string; url: string; why: string }> = [
  { match: /^python\./, name: "Python", url: COMMUNITY_LINKS.pythonDownload, why: "HOI4 Agent Tools uses it to set up its offline wiki." },
  { match: /^node\./, name: "Node.js", url: COMMUNITY_LINKS.nodeDownload, why: "HOI4 Agent Tools runs on it." },
  { match: /^git\./, name: "Git", url: COMMUNITY_LINKS.gitDownload, why: "Setup keeps your mod's history with it." },
];

/** The NodeSource commands for Ubuntu and Debian. Each step stops the next when it fails: a piped script would go on
 * without curl or without a connection, and install the old Node.js of the distribution. On Linux a Node.js from nodejs.org is refused, so no link leads there. */
export const LINUX_NODE_COMMAND = "sudo apt-get install -y curl && curl -fsSL https://deb.nodesource.com/setup_24.x -o nodesource_setup.sh && sudo -E bash nodesource_setup.sh && sudo apt-get install -y nodejs";

/** A missing or too old tool: what it is for, where to get it, and whether setup can go on without it. */
function MissingToolBanner({ requirement, failed, onCheckAgain }: { requirement: { id: string; label: string; detail: string; command?: string | null }; failed?: boolean; onCheckAgain: () => void }) {
  const tool = TOOL_DOWNLOADS.find((candidate) => candidate.match.test(requirement.id));
  const tooOld = /was found[\s\S]*(?:or newer|or later) is needed|too old|unsupported version|is older than Python \d\.\d+\./i.test(requirement.detail);
  // The only place the found Python version shows is its folder or file name (Python38, python3.8).
  const oldPython = /python\D?(3)\.?(\d{1,2})(?:[\\/][^\\/]*?)*? is older than Python \d/i.exec(requirement.detail);
  const subject = oldPython ? `Python ${oldPython[1]}.${oldPython[2]}` : requirement.label;
  // A detail that already says to choose Check again is not told so twice.
  const saysCheckAgain = /choose Check again/i.test(requirement.detail);
  const blocking = requirement.id === "node.hoi4_agent_tools" || requirement.id === "git.project";
  // Node.js on Linux comes from the package manager, so the box shows that way instead of the nodejs.org download.
  const onLinux = currentUiPlatform() === "linux";
  const linuxNode = tool?.name === "Node.js" && onLinux;
  return <Banner tone={blocking ? "error" : "warning"} heading={`${subject} is ${tooOld ? "too old" : "missing"}`} actions={[{ label: "Check again", primary: true, onClick: onCheckAgain }]}>
    <p>{failed ? "Setup could not install it. Choose Start installation to try again, or install it yourself and choose Check again." : requirement.detail}{tool ? ` ${tool.why}` : ""}</p>
    {linuxNode ? <>
      <p><ExternalLink href={COMMUNITY_LINKS.nodeSourceGuide}>NodeSource guide<span className="visually-hidden"> (opens the NodeSource page on GitHub)</span></ExternalLink></p>
      <p>On Ubuntu or Debian, run this in a terminal:</p>
      <CopyableCommand command={LINUX_NODE_COMMAND} />
    </> : onLinux && requirement.command ? <CopyableCommand command={requirement.command} /> : tool && !(onLinux && tool.name === "Python") && <p><ExternalLink href={tool.url}>{`Download ${tool.name}`}<span className="visually-hidden"> (opens the official download page)</span></ExternalLink></p>}
    {!failed && <p>{blocking ? `${saysCheckAgain || linuxNode ? "" : "Install it, then choose Check again. "}Setup cannot start without it.` : "You can install now and add it later with Repair."}</p>}
  </Banner>;
}

/** The plan's placeholder for the mod folder, in words. */
const inModFolder = (text?: string) => text?.replace(/<project_root>/g, "your mod folder");

export function DryRun({ state, update }: { state: WizardState; update: (patch: Partial<WizardState>) => void }) {
  const [showFilePlan, setShowFilePlan] = useState(false);
  const plan = state.plan;
  const removing = state.maintenanceMode === "remove";
  const counts = plan?.operations.reduce((summary, operation) => {
    if (removing && operation.action === "skip") {
      const reason = removalKeepReason(operation);
      if (reason === "changed") summary.skip += 1;
      else if (reason === "mod") summary.unchanged += 1;
    }
    else if (operation.action === "create" || operation.action === "generate") summary.create += 1;
    else if (operation.action === "replace" || operation.action === "merge" || operation.action === "rename") summary.update += 1;
    // A kept file is one of two things: the person changed it, or it already matches.
    else if (operation.action === "skip" && operation.local_state === "modified") summary.skip += 1;
    else if (operation.action === "skip") summary.unchanged += 1;
    else if (operation.action === "delete_managed") summary.remove += 1;
    return summary;
  }, { create: 0, update: 0, skip: 0, unchanged: 0, remove: 0 }) ?? { create: 0, update: 0, skip: 0, unchanged: 0, remove: 0 };
  const totalBytes = plan?.operations.reduce((sum, operation) => sum + (operation.action !== "skip" && operation.action !== "delete_managed" ? operation.source_size ?? 0 : 0), 0) ?? 0;
  // A maintenance run changes files in a project that already exists, so it creates no folders and has no Git step.
  const profileDirectories = state.maintenanceMode ? [] : (plan?.transaction?.directories ?? []).filter((directory) => directory !== ".tmp");
  counts.create += profileDirectories.length;
  const unresolved = plan?.conflicts.filter((conflict) => !conflict.selected).length;
  const planStatus = plan ? [`${plan.operations.length} files`, `${profileDirectories.length} folders`, totalBytes > 0 ? formatScanBytes(totalBytes) : ""].filter(Boolean).join(" · ") : "Plan unavailable";
  const missingTools = missingSetupRequirements(state);
  const clientNames = [state.primaryCodingEnvironment, ...(state.additionalCodingEnvironments ?? [])].filter(Boolean).map((id) => codingEnvironmentLabel(id, state.manifestPreview));
  const permissionScope = state.maintenanceMode ? state.maintenanceMode === "repair" ? "Unchanged by this repair." : state.maintenanceMode === "reinstall" ? "Unchanged by this reinstall." : "Unchanged by this update." : `In ${clientNames.length > 1 ? `${clientNames.slice(0, -1).join(", ")} and ${clientNames[clientNames.length - 1]}` : clientNames[0] ?? "your coding client"}, for this mod only. You can switch it off later.`;
  const upToDate = Boolean(plan && state.maintenanceMode && state.maintenanceMode !== "remove" && plan.operations.length === 0);
  const onlineActionLabel = state.gitOnlineAction === "push_remote" ? "Push to an existing remote" : state.gitOnlineAction === "create_public_github" ? "Create a public GitHub repository" : "Keep this project local";
  const setupChecks = plan?.external_actions ?? [];
  const setupCheckLabel = (componentId: string) => componentId === "mcp.hoi4_agent_tools"
    ? "Check the installed AI tools"
    : componentId === "workflow.3d"
      ? "Set up Blender and its HOI4 add-ons"
      : componentId === "runtime.agent_sync"
        ? "Prepare the development tools"
        : "Check an installed integration";
  return <div className="stack">{upToDate && <Banner tone="success" heading="Nothing to apply"><p>The installed files already match the selected version.</p></Banner>}{missingTools.map((requirement) => <MissingToolBanner key={requirement.id} requirement={requirement} onCheckAgain={() => update({ setupRequirements: undefined })} />)}{state.programInstallFailed && setupInstalls(state).map((requirement) => <MissingToolBanner key={requirement.id} requirement={requirement} failed onCheckAgain={() => update({ setupRequirements: undefined })} />)}{plan && !upToDate && state.maintenanceMode !== "remove" && <section className="panel permission-card" aria-label="Agent permissions"><PermissionNote detail={permissionScope} /></section>}{plan && !upToDate && (counts.update > 0 || counts.skip > 0 || counts.unchanged > 0 || counts.remove > 0 || (unresolved ?? 0) > 0) && <div className="metric-grid">{(!state.maintenanceMode || counts.create > 0) && <Metric label="Add" value={String(counts.create)} tone="pass" />}{counts.remove > 0 && <Metric label="Remove" value={String(counts.remove)} tone="review" />}{counts.update > 0 && <Metric label="Update" value={String(counts.update)} tone="info" />}{counts.skip > 0 && <Metric label={removing ? "Kept, you changed them" : "Your edits kept"} value={String(counts.skip)} tone="muted" />}{counts.unchanged > 0 && <Metric label={removing ? "Kept, part of your mod" : "Already up to date"} value={String(counts.unchanged)} tone="muted" />}{(unresolved ?? 0) > 0 && <Metric label="Conflicts" value={String(unresolved)} tone="block" />}</div>}{!upToDate && <div className="two-column"><section className="panel"><PanelTitle title="Plan summary" />{state.maintenanceMode ? <>{counts.create > 0 && <ChangeRow title="Add files" detail="New files from the selected source" value={String(counts.create)} />}{counts.update > 0 && <ChangeRow title="Update files" detail="Replaced or merged. Files you changed are shown to you first" value={String(counts.update)} />}{counts.skip > 0 && <ChangeRow title={removing ? "Keep files you changed" : "Keep your versions"} detail="Left as they are because you changed them" value={String(counts.skip)} />}{counts.unchanged > 0 && <ChangeRow title={removing ? "Keep files that belong to your mod" : "Unchanged"} detail={removing ? "They are part of your mod, so they stay" : "Already up to date"} value={String(counts.unchanged)} />}{counts.remove > 0 && <ChangeRow title="Remove files" detail="Only unchanged files this app installed" value={String(counts.remove)} />}{plan && plan.operations.length === 0 && <ChangeRow title="Nothing to change" detail="The installed setup already matches the selected source" />}{!plan && <ChangeRow title="Changes" detail="Prepared when you choose Check for updates" value="Pending" />}</> : <><ChangeRow title="Add development tools" detail="Skills, instructions, configuration, and offline wiki" value={planStatus} /><ChangeRow title={state.mode === "new" ? "Project instructions" : "Update project instructions"} detail={state.mode === "new" ? "Adapted to this mod" : "Keeps your existing edits"} status={plan ? state.mode === "new" ? "Ready" : "Review if modified" : "Pending"} /><ChangeRow title="Configure integrations" detail="Selected tools only" status={plan ? "Ready" : "Pending"} /><ChangeRow title="Image generation" detail={imageGenerationSummary(state)} status={imageGenerationOn(state) ? plan ? "Ready" : "Pending" : undefined} /><ChangeRow title="Git setup" detail={`${state.gitBranch} · local changes`} status={plan ? "Ready" : "Pending"} /><ChangeRow title="Online Git" detail="Runs only after setup" value={plan ? onlineActionLabel : "Pending"} /></>}{plan && <details open={showFilePlan} onToggle={(event) => setShowFilePlan(event.currentTarget.open)}><summary>{removing ? "All files" : state.maintenanceMode ? "Files to change" : "Files and folders to install"} · {plan.operations.length + profileDirectories.length}</summary>{showFilePlan && <div className="manifest-details file-plan-list"><ShowMore items={[...profileDirectories.map((directory) => <div key={`directory-${directory}`}><strong>{directory}/</strong><small>Create folder</small></div>), ...plan.operations.map((operation) => <div key={operation.id}><strong><PathText path={operation.destination} /></strong><small>{operation.action === "create" || operation.action === "generate" ? "Add" : operation.action === "replace" || operation.action === "merge" ? "Update" : operation.action === "rename" ? "Keep both" : operation.action === "skip" ? removing ? removalKeepReason(operation) === "changed" ? "Keep, you changed it" : removalKeepReason(operation) === "mod" ? "Keep, part of your mod" : "Already gone" : operation.local_state === "modified" ? "Keep your version" : "Already up to date" : operation.action === "delete_managed" ? "Remove" : "Check"}</small></div>)]} /></div>}</details>}{setupChecks.length > 0 && <details><summary>Setup checks</summary><div className="manifest-details">{setupChecks.map((action, index) => <details key={`${action.id}-${index}`}><summary>{setupCheckLabel(action.component_id)}</summary><small>Runs automatically after the files are installed.</small><small className="check-line">Command: {inModFolder(action.display_command ?? action.command_source)}</small><small className="check-line">Folder: {inModFolder(action.working_directory ?? "Project folder")}</small>{action.environment_names?.length ? <small className="check-line">Environment: {action.environment_names.join(", ")}</small> : null}<small className="check-line">Expected changes: {inModFolder(action.expected_writes?.join(", ") || "None")}</small></details>)}</div></details>}{!plan && <p className="muted">Prepare the changes before installation.</p>}</section><section className="panel"><PanelTitle title={state.maintenanceMode ? "Before the changes" : "Before setup"} /><CheckRow label="Existing files saved" status={plan ? "Ready" : "Pending"} tone={plan ? "pass" : "info"} /><CheckRow label="Setup checks" status={!plan ? "Pending" : missingTools.length ? "Waiting for a tool" : setupChecks.length ? `${setupChecks.length} included` : "None needed"} tone={!plan ? "info" : missingTools.length ? "review" : "pass"} />{(state.setupRequirements?.planId === plan?.plan_id ? state.setupRequirements?.items ?? [] : []).map((requirement) => <div key={requirement.id} className="requirement-row"><CheckRow label={requirement.label} status={requirement.status === "ready" ? "Found" : requirement.status === "installs" ? "Setup installs it" : "Missing"} tone={requirement.status === "missing" ? "review" : "pass"} />{(requirement.status === "installs" || requirement.status === "ready") && <p className="muted">{requirement.detail}</p>}</div>)}<CheckRow label="Unresolved conflicts" status={plan ? unresolved ? String(unresolved) : "None" : "Pending"} tone={plan ? unresolved ? "block" : "pass" : "info"} /></section></div>}</div>;
}

/** The four steps the person sees, and the recorded stages behind each. */
const INSTALL_STEPS = [
  { id: "download", label: "Download", stages: ["preflight", "repository source resolution", "selective download"] },
  { id: "check", label: "Check", stages: ["checksum verification", "dry-run review", "backup", "staging", "validation"] },
  { id: "apply", label: "Install", stages: ["apply"] },
  { id: "test", label: "Test", stages: ["post-install checks", "readiness report", "rollback record"] },
];

function Install({ state }: { state: WizardState }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!state.transaction || ["completed", "rolled_back", "staging_discarded"].includes(state.transaction.state)) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state.transaction?.transaction_id, state.transaction?.state]);
  const stages = state.transaction?.stages ?? ["preflight", "repository source resolution", "selective download", "checksum verification", "dry-run review", "backup", "staging", "validation", "apply", "post-install checks", "readiness report", "rollback record"].map((id) => ({ id, status: "pending" }));
  const isDone = (status: string) => status === "complete" || status === "completed";
  const completed = stages.filter((stage) => isDone(stage.status)).length;
  const activeStage = stages.find((stage) => stage.status === "active");
  const steps = INSTALL_STEPS.map((step) => ({ ...step, done: stages.filter((stage) => step.stages.includes(stage.id)).every((stage) => isDone(stage.status)) }));
  // One step runs: the first unfinished one. The tools set up after the last record still count as testing.
  const running = !state.transaction ? undefined : steps.find((step) => !step.done) ?? (state.installProgress < 100 ? steps[steps.length - 1] : undefined);
  const operations = state.transaction?.operations ?? [];
  const stagingOperations = operations.filter((operation) => !operation.external && !["skip", "external", "delete_managed"].includes(operation.action ?? ""));
  const applyingOperations = operations.filter((operation) => !operation.external && operation.action !== "external");
  const stageMeasurement = (stageId: string) => {
    if (stageId === "staging" && stagingOperations.length > 0) {
      const complete = stagingOperations.filter((operation) => ["staged", "applying", "applied", "verified"].includes(operation.status)).length;
      const current = stagingOperations.find((operation) => !["staged", "applying", "applied", "verified"].includes(operation.status));
      return { complete, total: stagingOperations.length, current: current?.destination };
    }
    if (stageId === "apply" && applyingOperations.length > 0) {
      const complete = applyingOperations.filter((operation) => ["applied", "verified"].includes(operation.status)).length;
      const current = applyingOperations.find((operation) => !["applied", "verified"].includes(operation.status));
      return { complete, total: applyingOperations.length, current: current?.destination };
    }
    return undefined;
  };
  const activeMeasurement = activeStage ? stageMeasurement(activeStage.id) : undefined;
  const operationFraction = activeMeasurement ? activeMeasurement.complete / activeMeasurement.total : 0;
  const progress = state.transaction
    ? Math.min(100, Math.round(((completed + operationFraction) / stages.length) * 100))
    : state.installProgress;
  const progressLabel = activeMeasurement && activeStage?.id === "staging"
    ? `Preparing file ${activeMeasurement.complete} of ${activeMeasurement.total}`
    : activeMeasurement && activeStage?.id === "apply"
      ? `Installing file ${activeMeasurement.complete} of ${activeMeasurement.total}`
      : state.transaction
        ? `${progress}% complete`
        : !state.installStage || ["Preflight", "Starting setup"].includes(state.installStage) ? "Starting setup…" : `${state.installStage}…`;
  const remainingTime = estimateRemainingTime(progress, state.transaction?.created_at, now);
  // The time left shows only once it can be estimated; until then nothing stands in for it.
  const remainingKnown = remainingTime !== "Calculating time remaining";
  const activeCheckLabel = activeStage && !activeMeasurement ? INSTALL_CHECK_PROGRESS[activeStage.id] : undefined;
  const fileProgressLabel = activeCheckLabel
    ? activeCheckLabel
    : activeMeasurement
    ? `${activeMeasurement.complete.toLocaleString()} of ${activeMeasurement.total.toLocaleString()} files`
    : applyingOperations.length
      ? `${applyingOperations.filter((operation) => ["applied", "verified"].includes(operation.status)).length.toLocaleString()} of ${applyingOperations.length.toLocaleString()} files`
      : progressLabel;
  return <div className="center-column"><section className="panel install-panel"><div className="install-progress"><div className="install-progress-track"><Progress value={progress} label="Installation progress" valueText={`${fileProgressLabel}. ${progress}% complete.${remainingKnown ? ` ${remainingTime}` : ""}`} /><div className="install-progress-meta"><span className="install-progress-label">{fileProgressLabel}</span>{remainingKnown && <span className="install-eta">{remainingTime}</span>}</div></div><span className="install-percent" aria-hidden="true">{progress}%</span></div><div className="timeline" aria-live="polite">{steps.map((step) => { const active = step.id === running?.id; const done = step.done && !active; const measurement = active && activeStage ? stageMeasurement(activeStage.id) : undefined; const stepPercent = measurement ? Math.round((measurement.complete / measurement.total) * 100) : 0; const doing = activeStage && step.stages.includes(activeStage.id) ? installStageLabel(activeStage.id) : undefined; return <div key={step.id} className={`timeline-row ${done ? "done" : active ? "active" : ""}`}><span className="timeline-icon" aria-hidden="true">{done ? <Icon name="check" /> : active ? <Icon name="loader" /> : null}</span><div className="timeline-copy"><strong>{step.label}</strong>{active && doing && <small>{doing}</small>}{active && measurement?.current && <small><PathText path={measurement.current} /></small>}</div>{active && <span className="timeline-percent">{measurement ? `${measurement.complete.toLocaleString()} of ${measurement.total.toLocaleString()}` : "Working…"}</span>}{active && <div className="stage-progress"><Progress value={measurement ? stepPercent : undefined} label={`${step.label} progress`} valueText={measurement ? `${step.label} ${stepPercent}% complete` : `${step.label} in progress`} /></div>}</div>; })}</div>{progress < 100 && <p className="install-note">You can leave this window open and do something else. The install cannot be stopped once it has started. If the computer turns off, the next start offers to continue or undo it.</p>}<details><summary>Show setup details</summary><p className="muted">The app keeps a protected record of each step so an interrupted setup can continue safely.</p></details></section></div>;
}

export function estimateRemainingTime(progress: number, startedAt?: string, now = Date.now()): string {
  if (progress >= 100) return "Complete";
  const started = startedAt ? Date.parse(startedAt) : Number.NaN;
  if (!Number.isFinite(started) || progress < 2 || now <= started) return "Calculating time remaining";
  const elapsedSeconds = (now - started) / 1000;
  const remainingSeconds = elapsedSeconds * ((100 - progress) / progress);
  if (!Number.isFinite(remainingSeconds) || remainingSeconds <= 0 || elapsedSeconds > 6 * 60 * 60) return "Calculating time remaining";
  if (remainingSeconds < 60) return "Less than a minute remaining";
  const minutes = Math.max(1, Math.round(remainingSeconds / 60));
  if (minutes < 60) return `About ${minutes} ${minutes === 1 ? "minute" : "minutes"} remaining`;
  const hours = Math.max(1, Math.round(minutes / 60));
  return `About ${hours} ${hours === 1 ? "hour" : "hours"} remaining`;
}

function OnlineGitAction({ state, update }: { state: WizardState; update: (patch: Partial<WizardState>) => void }) {
  const action = state.gitOnlineAction ?? "none";
  const [approvalRequested, setApprovalRequested] = useState(false);
  const [review, setReview] = useState<GitOnlinePlan | null>(null);
  const [result, setResult] = useState<GitOnlineResult | null>(null);
  const [error, setError] = useState<string>();
  const [pushAfterCreation, setPushAfterCreation] = useState(false);
  if (action === "none") return null;
  const repository = state.gitHubRepository || state.identity?.projectId || "my-mod";
  const remoteName = state.gitRemoteName || "origin";
  const isCreating = action === "create_public_github" && !pushAfterCreation;
  const reviewAction: Exclude<GitOnlineAction, "none"> = pushAfterCreation ? "push_remote" : action;
  const prepareReview = async () => {
    setError(undefined);
    const response = await prepareGitOnlineAction({
      projectRoot: state.identity.projectRoot,
      action: reviewAction,
      remoteName,
      repository,
      branch: state.gitBranch || "main",
    });
    if (response.value) {
      setReview(response.value);
      setApprovalRequested(true);
    } else {
      setError(response.error ?? "The online Git review could not be prepared.");
    }
  };
  const approveAndRun = async () => {
    if (!review) return;
    setError(undefined);
    const response = await runGitOnlineAction({
      projectRoot: state.identity.projectRoot,
      planId: review.plan_id,
      confirmed: true,
      transactionId: null,
    });
    if (response.value) {
      setResult(response.value);
      setReview(null);
      setApprovalRequested(false);
      if (response.value.action === "create_public_github") setPushAfterCreation(true);
      else setPushAfterCreation(false);
      update({ transactionError: undefined });
    } else {
      const message = response.error ?? "The online Git action could not be completed.";
      setError(message);
      update({ transactionError: message });
    }
  };
  return <section className="panel online-git-panel"><PanelTitle title={isCreating ? "Publish on GitHub" : "Push changes online"} /><p className="muted">{isCreating ? "Create " + repository + " as a public GitHub repository." : "Push the " + (state.gitBranch || "main") + " branch to " + remoteName + "."}</p>{result && <div className="callout pass" role="status"><strong>{result.message}</strong>{result.repository_url && <a href={result.repository_url} target="_blank" rel="noreferrer">Open GitHub repository<Icon name="external" /></a>}</div>}{result?.action === "create_public_github" && pushAfterCreation && !approvalRequested && <button type="button" className="button secondary" disabled={!state.readiness?.coreReady} onClick={() => void prepareReview()}>Review push</button>}{!result && !approvalRequested && <button type="button" className="button secondary" disabled={!state.readiness?.coreReady} onClick={() => void prepareReview()}>{isCreating ? "Review publication" : "Review push"}</button>}{approvalRequested && review && <div className="callout review"><strong>{reviewAction === "create_public_github" ? "Make this project public on GitHub?" : "Push this reviewed commit now?"}</strong><p>Commit {review.head_sha.slice(0, 12)} on {review.branch} is ready for your separate approval.</p><div className="button-row"><button type="button" className="button primary" onClick={() => void approveAndRun()}>{reviewAction === "create_public_github" ? "Approve and create" : "Approve and push"}</button><button type="button" className="button secondary" onClick={() => { setApprovalRequested(false); setReview(null); }}>Cancel</button></div></div>}{error && <p className="callout block" role="alert">{error}</p>}</section>;
}

/** Finds the clients on this computer once, when the desktop app has not looked yet. */
function useClientsOnComputer(state: WizardState, update: (patch: Partial<WizardState>) => void) {
  useEffect(() => {
    if (state.clientsOnComputer !== undefined || !isTauriRuntime()) return;
    let active = true;
    void detectCodingEnvironments().then((found) => {
      if (active && found) update({ clientsOnComputer: found as CodingEnvironmentId[] });
    });
    return () => { active = false; };
    // Once per visit. "Check again" looks again on request.
  }, []);
}

/**
 * What the user sees beside an agent start button: whether the client was found, the one sentence about
 * command permissions, the per-mod switch and, on request, the features that are on.
 */
/**
 * The desktop side of the shared AgentLaunch: it finds the client, reads and
 * sets the command permissions, starts the client and passes the result in.
 */
export function AgentStart({ state, update, onRepair, disabledReason, showFeatures = false, announce = "opened", onManualChange, lead }: { state: WizardState; update: (patch: Partial<WizardState>) => void; onRepair: () => void; disabledReason?: string; showFeatures?: boolean; announce?: "opened" | "message"; onManualChange?: (manual: boolean) => void; lead?: ReactNode }) {
  useClientsOnComputer(state, update);
  const options = codingEnvironmentOptions(state.manifestPreview);
  const environment = normalizeCodingEnvironmentSelection(state.primaryCodingEnvironment, state.additionalCodingEnvironments, options).primary;
  const label = codingEnvironmentLabel(environment, state.manifestPreview);
  const root = state.identity.projectRoot;
  const account = useAccountDefaults();
  const [permissions, setPermissions] = useState(true);
  const [features, setFeatures] = useState<string[]>([]);
  const [rechecking, setRechecking] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<AgentStartResult>();
  const [message, setMessage] = useState<string>();
  useEffect(() => {
    if (!isTauriRuntime() || !root || !environment) return;
    let active = true;
    void commandPermissionsStatus(root).then(async (value) => {
      if (!active || value === null) return;
      // A new mod starts from the account's command permissions, once. A mod that already has its own setting is not asked again.
      const wanted = account && state.mode === "new" && !state.maintenanceMode && !state.accountDefaultKeys?.includes("agent_permissions")
        ? readChoice(account.preferences, "agent_permissions", PERMISSION_CHOICES.map((choice) => choice.id)) : null;
      if (!wanted) { setPermissions(value); return; }
      update({ accountDefaultKeys: [...(state.accountDefaultKeys ?? []), "agent_permissions"] });
      const enabled = wanted === "run_without_asking";
      if (enabled === value) { setPermissions(value); return; }
      const saved = await setCommandPermissions(root, enabled);
      if (active) setPermissions(saved ?? value);
    });
    if (showFeatures) void agentFeatures(root, environment).then((list) => { if (active && list) setFeatures(list); });
    return () => { active = false; };
  }, [root, environment, showFeatures]);
  const known = state.clientsOnComputer !== undefined;
  const found = state.clientsOnComputer?.includes(environment) === true;
  const getItUrl = environment ? clientInstallPage(environment, state.manifestPreview) : undefined;
  const checkAgain = async () => {
    setRechecking(true);
    try {
      const list = await detectCodingEnvironments();
      if (list) update({ clientsOnComputer: list as CodingEnvironmentId[] });
    } finally {
      setRechecking(false);
    }
  };
  // The switch follows the click at once and then shows what was saved, so it never flips back while the
  // setting is written. A failed save shows the earlier state again.
  const toggle = async (enabled: boolean) => {
    setPermissions(enabled);
    if (!isTauriRuntime() || !root) return;
    const value = await setCommandPermissions(root, enabled);
    setPermissions(value ?? !enabled);
  };
  const attempt = useRef(0);
  const open = async () => {
    if (pending || !environment) return;
    const mine = ++attempt.current;
    setPending(true);
    setMessage(undefined);
    // Before a start, Setup repeats the final check, which takes a minute on a slow computer. The line says so while
    // the button stays busy. A start that never answers gives the button back with the reason. A later answer replaces it.
    const checkingLine = window.setTimeout(() => setMessage(`Setup is checking the mod before it opens ${label}. This can take a minute.`), AGENT_START_NOTICE_MS);
    const slow = window.setTimeout(() => {
      setPending(false);
      setMessage(`${label} did not start within ${AGENT_START_TIMEOUT_MS / 60_000} minutes. Check that it is installed, or open the mod folder in ${label} yourself.`);
    }, AGENT_START_TIMEOUT_MS);
    try {
      const started = await openInCodingEnvironment(root, environment);
      if (mine !== attempt.current) return;
      setResult(started ?? undefined);
      if (!started) {
        setMessage(`${label} could not be started. Check its installation, or open the mod folder in ${label} yourself.`);
        return;
      }
      setMessage(announce === "opened" && started.opened && !started.problem ? `${label} opened successfully.` : started.message);
    } finally {
      window.clearTimeout(checkingLine);
      window.clearTimeout(slow);
      if (mine === attempt.current) setPending(false);
    }
  };
  // On the last screen the mod folder has its own card; on Manage the command block names the folder too.
  // A client Setup cannot verify: what happened and what to do, in plain words, and one command that goes
  // to the mod folder first, so a beginner can paste it into any new terminal.
  const unverified = result?.problem === "not_verified";
  const reason = unverified ? `${label} is on this computer, but Setup cannot confirm it came from ${environment === "claude_code" ? "Anthropic" : "the official installer"}, so it will not start it for you.` : message || undefined;
  // Where to paste the command, said once. On Windows the command needs PowerShell, which the line names and finds.
  const line = unverified ? /Windows/i.test(navigator.userAgent) ? "Open PowerShell (press Start, type PowerShell, press Enter), then paste this command and press Enter:" : "Open a terminal, then paste this command and press Enter:" : undefined;
  const command = result?.command && unverified && result.folder ? folderCommand(displayPath(result.folder), result.command) : result?.command;
  const manual = result?.fix === "manual" && command ? { command, folder: announce === "message" && result?.folder ? displayPath(result.folder) : undefined, reason, line } : undefined;
  const isManual = Boolean(manual);
  useEffect(() => { onManualChange?.(isManual); }, [isManual, onManualChange]);
  return <AgentLaunch
    clientLabel={label}
    // On the last screen the title block shares the row with Open; the hero line already says what Open does.
    lead={lead}
    onOpen={() => void open()}
    pending={pending}
    opened={Boolean(result?.opened && !result.problem)}
    disabledReason={disabledReason}
    // With a manual command, the reason sits above it, since it tells the person to run the command.
    statusMessage={manual ? undefined : message}
    manual={manual}
    followUp={result?.problem && !manual ? <AgentStartFollowUp result={result} onRepair={onRepair} /> : undefined}
    found={known ? found : undefined}
    getIt={!found && getItUrl ? <ExternalLink className="button primary agent-launch-button" href={getItUrl}>{`Get ${label}`}<span className="visually-hidden"> (opens the official install page)</span></ExternalLink> : undefined}
    onCheckAgain={known ? () => void checkAgain() : undefined}
    checking={rechecking}
    permissions={permissions}
    onPermissionsChange={(enabled) => void toggle(enabled)}
    permissionsNote={<FromAccount settingKey="agent_permissions" value={permissions ? "run_without_asking" : "ask_each_time"} />}
    features={showFeatures ? features : undefined}
  />;
}

const AGENT_START_NOTICE_MS = 4_000;
export const AGENT_START_TIMEOUT_MS = 180_000;

/** A command that enters the mod folder first: PowerShell on Windows, a POSIX shell elsewhere. */
export function folderCommand(folder: string, command: string): string {
  // Windows forbids a double quote in a folder name, and on other systems it is escaped.
  const quoted = folder.replace(/"/g, '\\"');
  return /Windows/i.test(navigator.userAgent) ? `cd "${quoted}"; ${command}` : `cd "${quoted}" && ${command}`;
}

/** The fix that goes with a start problem: the official install page, a command to run by hand, or the repair. */
function AgentStartFollowUp({ result, onRepair }: { result?: AgentStartResult; onRepair: () => void }) {
  if (!result?.problem) return null;
  return <div className="agent-start-followup">
    {result.fix === "install" && result.install_url && <ExternalLink href={result.install_url}>Open the official install page<Icon name="external" /></ExternalLink>}
    {result.fix === "repair" && <button type="button" className="button secondary" onClick={onRepair}>Repair</button>}
  </div>;
}

/** The start button on the start screen of a managed mod. */
function AgentStartPanel({ state, update, onRepair }: { state: WizardState; update: (patch: Partial<WizardState>) => void; onRepair: () => void }) {
  if (!isTauriRuntime() || !state.identity.projectRoot || !state.primaryCodingEnvironment) return null;
  return <section className="panel agent-start-panel" aria-label="Start the agent">
    <PanelTitle title="Start the agent" />
    <AgentStart state={state} update={update} onRepair={onRepair} announce="message" />
  </section>;
}





/** The setups that already had their confetti in this run of the app, so coming back to Ready does not replay it. */
const celebratedSetups = new Set<string>();

/** True once, for the first render where `eligible` holds for this setup; false on every later visit. */
export function useCelebrateOnce(key: string, eligible: boolean): boolean {
  const [play, setPlay] = useState(false);
  useEffect(() => {
    if (!eligible || play || celebratedSetups.has(key)) return;
    celebratedSetups.add(key);
    setPlay(true);
  }, [key, eligible, play]);
  return play;
}

/** Test hook: forget which setups celebrated. */
export function resetCelebrations() { celebratedSetups.clear(); }

/** What a readiness check's status reads as in the list. */
function readinessCheckWord(check: ReadinessReport["checks"][number]): { status: string; tone: StatusTone } {
  if (check.status === "configured" || check.status === "pass") return { status: "Ready", tone: "pass" };
  if (check.status === "unsupported_platform") return { status: "Not available on this computer", tone: "muted" };
  if (check.status === "planned_unavailable") return { status: "Optional tool not installed", tone: "muted" };
  if (check.status === "not_selected") return { status: "Not selected", tone: "muted" };
  return check.blocking ? { status: "Action needed", tone: "block" } : { status: "Optional setup incomplete", tone: "review" };
}

/**
 * Every readiness check as one row each (label left, status right, on one
 * line), the ones that need something first. It opens on five rows with
 * "Show all N checks", and says in one line when they all passed.
 */
export function ReadinessCheckList({ checks, title, titleId }: { checks: ReadinessReport["checks"]; title: string; titleId: string }) {
  const rows = checks.map((check) => ({ check, ...readinessCheckWord(check) }));
  const rank = (tone: StatusTone) => tone === "block" ? 0 : tone === "review" ? 1 : 2;
  const sorted = [...rows].sort((left, right) => rank(left.tone) - rank(right.tone));
  const ready = rows.filter((row) => row.tone === "pass").length;
  const problems = rows.filter((row) => row.tone === "block" || row.tone === "review").length;
  const other = rows.length - ready - problems;
  const summary = problems > 0
    ? `${problems} of ${rows.length} ${rows.length === 1 ? "check needs" : "checks need"} attention`
    : other === 0 ? `All ${rows.length} ${rows.length === 1 ? "check" : "checks"} passed` : `${ready} ${ready === 1 ? "check" : "checks"} passed, ${other} optional not set up`;
  const head = (status?: ReactNode) => <div className="ready-column-head"><h3 className="ready-column-title" id={titleId}>{title}</h3>{status}</div>;
  if (!rows.length) return <>{head()}<p className="muted ready-panel-note">No checks reported.</p></>;
  return <div className="ready-all-checks">
    {head(<span className="ready-checks-summary"><Status label={summary} tone={problems ? "review" : "pass"} /></span>)}
    <ExpandableList className="ready-check-list" noun="checks" label="Readiness checks" items={sorted.map(({ check, status, tone }) => ({
      key: check.id,
      node: <div className="check-row ready-check-row" data-check-id={check.id} data-check-label={check.label} data-check-status={status}>
        <strong>{check.label}</strong>
        <Status label={status} tone={tone} />
        {check.status === "block" && check.message && <small className="muted ready-check-message">{check.message}</small>}
      </div>,
    }))} />
  </div>;
}

/** The chosen parts that Setup downloads and installs itself, so they can fail while the setup around them works. */
const INSTALLED_PARTS: Record<string, { name: string; guide?: string }> = {
  "workflow.3d": { name: "3D models workflow" },
  "workflow.live_testing": { name: "Live testing", guide: LIVE_TOOLS_INSTALL_PAGE },
  "imagegen.hoi4_imagegen": { name: "Image generation" },
};

export function partsNotInstalled(report: WizardState["readiness"]): Array<{ name: string; guide?: string; reason: string }> {
  return (report?.checks ?? []).filter((check) => check.status === "warn" && INSTALLED_PARTS[check.id])
    .map((check) => ({ ...INSTALLED_PARTS[check.id], reason: check.message }));
}

function PartsNotInstalledBanner({ parts, onRetry }: { parts: ReturnType<typeof partsNotInstalled>; onRetry?: () => void }) {
  const names = parts.map((part) => part.name).join(" and ");
  const guide = parts.find((part) => part.guide)?.guide;
  return <Banner tone="warning" heading={`${names} could not be installed`} actions={onRetry ? [{ label: "Try again", primary: true, onClick: onRetry }] : []}
    details={<>{parts.map((part) => <span className="check-line" key={part.name}>{part.reason}</span>)}</>}>
    <p>The rest of your setup works. If trying again does not help, choose Manage installation, then Update everything, to get the newest version.</p>
    {guide && <p><ExternalLink href={guide}>Install HOI4 Live Tools by hand</ExternalLink></p>}
  </Banner>;
}

export function Ready({ state, update, onMaintenance, onRetryInstall }: { state: WizardState; update: (patch: Partial<WizardState>) => void; onMaintenance: (screen: "update" | "conflict" | "recovery") => void; onRetryInstall?: () => void }) {
  const [mcpCheck, setMcpCheck] = useState<WorkflowHealthResult>();
  const [tripoSignedIn, setTripoSignedIn] = useState(false);
  if (state.removalSummary) {
    const { removed, changed, modFiles } = state.removalSummary;
    return <section className="panel completion-panel" role="status">
      <span className="ready-icon" aria-hidden="true"><Icon name="check" /></span>
      <div><h2>What changed</h2><p>{`Removed ${removed.toLocaleString()} unchanged setup ${removed === 1 ? "file" : "files"} and the folders they emptied.`}</p>{changed.length > 0 && <p className="muted">{`${keptChangedLine(changed.length)}. Review ${changed.length === 1 ? "it" : "them"} before deleting.`}</p>}{modFiles.length > 0 && <p className="muted">{`${keptModLine(modFiles.length)}.`}</p>}<p className="muted">Your own mod files were not touched.</p>{changed.length + modFiles.length > 0 && <details><summary>Show files</summary><ul className="kept-files">{[...changed, ...modFiles].map((path) => <li key={path}><PathText path={path} /></li>)}</ul></details>}</div>
    </section>;
  }
  const report = state.readiness;
  const coreReady = report?.coreReady === true;
  const primaryEnvironment = normalizeCodingEnvironmentSelection(state.primaryCodingEnvironment, state.additionalCodingEnvironments, codingEnvironmentOptions(state.manifestPreview)).primary;
  const primaryLabel = codingEnvironmentLabel(primaryEnvironment, state.manifestPreview);
  const environmentOptions = codingEnvironmentOptions(state.manifestPreview);
  const manualMcpClients = [state.primaryCodingEnvironment, ...state.additionalCodingEnvironments]
    .map((id) => environmentOptions.find((environment) => environment.id === id))
    .filter((environment): environment is CodingEnvironmentOption => environment?.mcpSupport === "manual");
  const opensCodex = primaryEnvironment === "codex";
  const open = opensCodex ? report?.openInCodex === true : report?.coreReady === true;
  const readinessPending = report === null;
  const portraitPipeline = state.portraitPipeline ?? DEFAULT_PORTRAIT_PIPELINE;
  const project = readinessRow(report, ["descriptor.project", "structure.core"]);
  const codex = readinessRow(report, ["codex.agents", "skills.core", "subagents.core", "codex.config"]);
  const mcpWiki = readinessRow(report, ["mcp.hoi4", "wiki.coverage"]);
  const mcpStatus = report?.checks.find((check) => check.id === "mcp.hoi4")?.status;
  const canCheckMcp = mcpStatus === "health_not_run";
  const gitHashes = readinessRow(report, ["git.project", "hashes.managed", "conflicts.resolved", "dependencies.core"]);
  const mesh = readinessRow(report, ["workflow.3d"]);
  const superEvents = readinessRow(report, ["workflow.super_events"]);
  const imagegenRow = state.manifestPreview?.image_generation?.providers.find((provider) => provider.route.kind === "release_binary");
  const recordedBackend = state.imageGeneration?.route_settings?.[IMAGEGEN_PROVIDER_ID]?.backend;
  const defaultBackend = imagegenRow?.route.backends?.find((backend) => backend.default)?.id;
  // The ChatGPT sign-in belongs to the default backend; another backend uses its own key.
  const imagegenSelected = [state.imageGeneration?.primary_provider, ...(state.imageGeneration?.additional_providers ?? [])].includes(IMAGEGEN_PROVIDER_ID)
    && (!recordedBackend || !defaultBackend || recordedBackend === defaultBackend);
  const liveSelected = state.liveTesting?.provider !== "none" && state.selectedComponents.some((id) => id === "workflow.live_testing" || id === "workflow.live_tools");
  const liveCheck = report?.checks.find((check) => check.id === "workflow.live_testing");
  const liveStatus = !liveSelected ? "Not selected" : !report ? "Checking" : liveCheck?.status === "pass" ? "Configured" : "To-do";

  const portraits = readinessRow(report, ["workflow.portraits"]);
  const portraitProviderLabel = portraitPipeline.provider === "local" ? "Local ComfyUI" : portraitPipeline.provider === "runpod" ? "RunPod" : "Disabled";
  const runMcpCheck = async () => {
    const result = await runMcpHealthCheck(state.identity.projectRoot);
    if (!result) {
      update({ transactionError: "The source-declared MCP health check could not be started." });
      return;
    }
    setMcpCheck(result);
    update({ readiness: null, transactionError: result.status === "ready" ? undefined : "The source-declared MCP initialize check did not pass." });
  };
  // A repair or update ends here too, as a Manage result: what changed and Open in the client, without the first-run extras.
  const manageFinish = Boolean(state.maintenanceResult);
  // Missing or changed setup files have one cure, so the banner names them and offers it.
  const blockedChecks = report?.checks.filter((check) => check.blocking && check.status === "block") ?? [];
  const damagedFiles = blockedChecks.length === 1 && blockedChecks[0].id === "hashes.managed" ? blockedChecks[0].message : undefined;
  const clientMissing = state.clientsOnComputer !== undefined && !state.clientsOnComputer.includes(primaryEnvironment) && Boolean(clientInstallPage(primaryEnvironment, state.manifestPreview));
  // When Setup cannot start the client itself, the line says how to start it by hand.
  const [manualStart, setManualStart] = useState(false);
  const projectName = state.identity.displayName || "your mod";
  // A finished first run celebrates once: not a Manage result, not while the checks run, never again for the same setup.
  const missingParts = coreReady ? partsNotInstalled(report) : [];
  const celebrate = useCelebrateOnce(state.transaction?.transaction_id ?? state.identity.projectRoot ?? projectName, !readinessPending && coreReady && !manageFinish && missingParts.length === 0);
  // The first-run hero names the next action. A Manage result keeps its own status words.
  const title = readinessPending ? "Checking readiness" : !coreReady ? `${state.identity.displayName || "Project"} needs review` : manageFinish ? `${state.identity.displayName || "Project"} is ready` : `Start building ${projectName}`;
  return (
    <CompletionLayout
      celebration={<Confetti play={celebrate} />}
      banner={!readinessPending && !coreReady ? damagedFiles ? <Banner tone="warning" heading="Some setup files need a repair" actions={[{ label: "Repair", primary: true, onClick: () => onRetryInstall?.() }, { label: "Check again", onClick: () => update({ readiness: null }) }]}><p>{damagedFiles}</p></Banner> : <Banner tone="warning" heading="Some checks need your attention" actions={[{ label: "Check again", primary: true, onClick: () => update({ readiness: null }) }]}><p>Open Readiness details below to see which check is blocked, fix it, then choose Check again. Repair under Manage installation puts back missing setup files.</p></Banner> : missingParts.length ? <PartsNotInstalledBanner parts={missingParts} onRetry={onRetryInstall} /> : undefined}
      state={readinessPending ? "checking" : coreReady ? "pass" : "block"}
      title={title}
      line={manageFinish && state.maintenanceResult ? maintenanceChangeSentence(state.maintenanceResult) : readinessPending ? "Testing the installed files and HOI4 Agent Tools." : coreReady ? manualStart ? `Start ${primaryLabel} yourself.` : clientMissing ? `Get ${primaryLabel}, then tell the agent what to build.` : `Open it in ${primaryLabel} and tell the agent what to build.` : "Some required checks did not pass yet."}
      start={(head) => <AgentStart lead={head} state={state} update={update} onRepair={() => onMaintenance("update")} showFeatures={coreReady} onManualChange={setManualStart} disabledReason={open ? undefined : readinessPending ? "Setup is still checking the installed files." : coreReady && opensCodex ? "Install the Codex configuration component to enable this action." : "Fix the checks under Readiness details first."} />}
      folder={state.identity.projectRoot ? <section className="panel completion-folder"><CopyablePath path={state.identity.projectRoot} label="Mod folder" /></section> : undefined}
      firstMessage={coreReady && !manageFinish ? <FirstMessage /> : undefined}
      followUps={<>
      <OnlineGitAction state={state} update={update} />
      {/* One card, inside the same edges as the cards above and the videos below. */}
      {coreReady && <div className="panel ready-follow-ups">
          {coreReady && (state.meshSelected || state.selectedComponents.includes("workflow.3d")) && effectiveTripoRoute(state) === "mcp" && <div className="tripo-ready-group" role="group" aria-label="Tripo sign-in">
            <div className="ready-check-list"><CheckRow label="Tripo sign-in" status={tripoSignedIn ? "Connected" : "Sign-in needed"} tone={tripoSignedIn ? "pass" : "review"} /></div>
            <div className="workflow-provider-fields"><TripoSignIn state={state} when="now" onSignedIn={setTripoSignedIn} /></div>
          </div>}
          {coreReady && imagegenSelected && <ImagegenSignIn projectRoot={state.identity.projectRoot} autoStart />}
          {coreReady && imagegenSelected && <ImagegenComfyPanel projectRoot={state.identity.projectRoot} />}
          {coreReady && portraitPipeline.enabled && <div className="portrait-workflow-note"><ExternalLink href={PORTRAIT_REPOSITORY}>Portrait production source and setup guidance<Icon name="external" /></ExternalLink></div>}
          {coreReady && portraitPipeline.enabled && portraitPipeline.provider === "runpod" && portraits.status === "Review" && <p className="ready-panel-note muted">Portraits on RunPod are set up later: start your pod when you need pictures, then open its URL once the workflow package shows there.</p>}
          {state.acceleratorMessage && <p className="ready-panel-note muted">{state.acceleratorMessage}</p>}
          {state.extenderMessage && <p className="ready-panel-note muted">{state.extenderMessage}</p>}
          {coreReady && state.selectedComponents.includes("workflow.live_tools") && !missingParts.some((part) => part.name === "Live testing") && <div className="portrait-workflow-note"><ExternalLink href={LIVE_TOOLS_GUIDE}>HOI4 Live Tools setup guide<Icon name="external" /></ExternalLink><small className="muted">Setup installs the live-game server for your user and registers it for the coding clients it finds (see Readiness details for the result); restart your coding client afterwards. The guide is also installed in .claude/skills/hoi4-live-playtest.</small></div>}
      </div>}
      </>}
      tutorial={manageFinish ? undefined : <TutorialCard url={tutorialVideoUrl()} posterSrc={appIcon} onOpen={isTauriRuntime() ? (url) => void openExternalUrlResult(url) : undefined} />}
      community={manageFinish ? undefined : <CommunityRow onOpen={isTauriRuntime() ? (url) => void openExternalUrlResult(url) : undefined} extra={<LinkDiscordCard />} />}
      details={<>
      <div className="two-column ready-columns">
        <section className="panel ready-options-panel" aria-labelledby="ready-overview-title">
          <div className="ready-column-head"><h3 className="ready-column-title" id="ready-overview-title">Overview</h3></div>
          <div className="ready-check-list">
            <CheckRow label="Project and descriptors" status={project.status} tone={project.tone} />
            <CheckRow label="Agent instructions and skills" status={codex.status} tone={codex.tone} />
            <CheckRow label="MCP and offline wiki" status={mcpWiki.status} tone={mcpWiki.tone} />
            <CheckRow label="Git and managed files" status={gitHashes.status} tone={gitHashes.tone} />
            {/* Only what this setup chose; an option never offered is not listed as missing. */}
            {(state.meshSelected || state.selectedComponents.includes("workflow.3d")) && <CheckRow label="3D models workflow" status={mesh.status} tone={mesh.tone} />}
            {(state.superEventsSelected || state.selectedComponents.includes("workflow.super_events")) && <CheckRow label="Super Events workflow" status={superEvents.status} tone={superEvents.tone} />}
            {liveSelected && <CheckRow label="Live testing" status={liveStatus} tone={liveStatus === "To-do" ? "review" : "info"} />}
            {portraitPipeline.enabled && <CheckRow label="Portrait production" status={portraitPipeline.provider === "runpod" && portraits.status === "Review" ? "RunPod: set up later" : `${portraitProviderLabel}: ${portraits.status}`} tone={portraitPipeline.provider === "runpod" && portraits.status === "Review" ? "info" : portraits.tone} />}
            {isTauriRuntime() && state.identity.projectRoot && <PreviewGalleryAction projectRoot={state.identity.projectRoot} />}
          </div>
          {mcpCheck && <p className="ready-panel-note muted" role="status">{mcpCheck.status === "ready" ? "Integration checked" : "Integration needs review"}</p>}
          {state.selectedComponents.includes("mcp.hoi4_agent_tools") && manualMcpClients.map((environment) => <p className="ready-panel-note muted" key={environment.id}>{`To-do: add HOI4 Agent Tools in ${environment.label}'s own MCP settings.`}{environment.documentationUrl && <> <ExternalLink href={environment.documentationUrl}>{`${environment.label} MCP guide`}</ExternalLink></>}</p>)}
        </section>
        <section className="panel ready-options-panel" aria-labelledby="ready-all-checks-title">
          {report ? <ReadinessCheckList title="Every check" titleId="ready-all-checks-title" checks={report.checks.filter((check) => check.id !== "codex.chat_flatten")} /> : <><div className="ready-column-head"><h3 className="ready-column-title" id="ready-all-checks-title">Every check</h3></div><p className="muted ready-panel-note">Details appear after the checks finish.</p></>}
        </section>
      </div>
      </>}
      detailsActions={<>
        <button type="button" className="button secondary" onClick={() => update({ readiness: null })}>Check again</button>
        {state.selectedComponents.includes("mcp.hoi4_agent_tools") && canCheckMcp && <button type="button" className="button secondary" onClick={() => void runMcpCheck()}>Check integration</button>}
      </>}
    />
  );
}

/**
 * The optional ChatGPT sign-in for hoi4-imagegen. Setup only launches
 * `hoi4-imagegen login` and reads `login-status`; the program opens the browser
 * and keeps its tokens in the operating-system keychain.
 */
/** hoi4-imagegen prints its sign-in notice as plain text: a first line, then "* " points whose lines are
 * wrapped for a terminal. This reads it back into a title, whole points and any plain paragraphs, so the
 * Ready page can show real list items instead of the terminal's asterisks and wrap indents. */
export function parseRiskNote(text: string): { title?: string; blocks: Array<{ kind: "points"; items: string[] } | { kind: "text"; text: string }> } {
  const blocks: Array<{ kind: "points"; items: string[] } | { kind: "text"; text: string }> = [];
  let title: string | undefined;
  let current: { kind: "points"; items: string[] } | { kind: "text"; text: string } | undefined;
  const join = (left: string, right: string) => (left ? `${left} ${right}` : right);
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) { current = undefined; continue; }
    const point = /^[*\u2022-]\s+(.*)$/.exec(line);
    if (point) {
      if (current?.kind !== "points") { current = { kind: "points", items: [] }; blocks.push(current); }
      current.items.push(point[1]);
    } else if (current?.kind === "points") {
      current.items[current.items.length - 1] = join(current.items[current.items.length - 1], line);
    } else if (current?.kind === "text") {
      current.text = join(current.text, line);
    } else if (title === undefined && !blocks.length) {
      title = line;
      current = undefined;
    } else {
      current = { kind: "text", text: line };
      blocks.push(current);
    }
  }
  return { title, blocks };
}

// Backticks in the notice mark a command, shown as code rather than as raw backticks.
const noticeInline = (text: string) => text.split(/`([^`]+)`/).map((part, index) => index % 2 ? <code key={index}>{part}</code> : part);

function RiskNote({ text }: { text: string }) {
  const { title, blocks } = parseRiskNote(text);
  return <section className="imagegen-risk" role="note" aria-label={title ?? "Sign-in notice"}>
    {title && <p className="imagegen-risk-title"><Icon name="notice" />{title}</p>}
    <div className="imagegen-risk-body" tabIndex={0}>
      {blocks.map((block, index) => block.kind === "points"
        ? <ul key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{noticeInline(item)}</li>)}</ul>
        : <p key={index}>{noticeInline(block.text)}</p>)}
    </div>
  </section>;
}

// A project's sign-in is started automatically once per app session; a later visit to the Ready
// screen only shows the status and the button.
const autoSignInAttempted = new Set<string>();

const IMAGEGEN_SIGN_IN_LABELS: Record<ImagegenStatus["sign_in"]["state"], string> = {
  signed_in: "Signed in",
  none: "Not signed in",
  expired: "Sign-in expired",
  revoked: "Signed out by ChatGPT",
  waiting: "Waiting for the browser",
};

/** A time from hoi4-imagegen as the clock time on this computer. */
export function imagegenClock(value?: string | null): string | undefined {
  if (!value) return undefined;
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? undefined : time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function ImagegenSignIn({ projectRoot, autoStart = false }: { projectRoot: string; autoStart?: boolean }) {
  const [status, setStatus] = useState<{ signed_in: boolean; detail: string }>();
  const [toolStatus, setToolStatus] = useState<ImagegenStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState<string>();
  const [riskNote, setRiskNote] = useState<string>();
  const running = useRef(false);
  const toolStatusLook = useRef(0);

  // Releases from 1.0.0 also report pacing and any slowdown. The page looks again when the
  // window gets the focus back, since a slowdown starts and ends while Setup stays open.
  useEffect(() => {
    if (!isTauriRuntime() || !projectRoot) return;
    let active = true;
    const look = () => { const seq = ++toolStatusLook.current; void imagegenStatus(projectRoot).then((result) => { if (active && seq === toolStatusLook.current) setToolStatus(result.value ?? null); }); };
    look();
    window.addEventListener("focus", look);
    return () => { active = false; window.removeEventListener("focus", look); };
  }, [projectRoot, status]);
  const endSlowdown = async () => {
    setEnding(true);
    // A status read started before the slowdown has ended must not bring it back.
    toolStatusLook.current += 1;
    try {
      const result = await imagegenEndFallback(projectRoot);
      toolStatusLook.current += 1;
      if (result.value) setToolStatus(result.value);
      else setError(result.error ?? "The slowdown could not be ended.");
    } finally {
      setEnding(false);
    }
  };

  // The program's own notice is shown as information beside the sign-in. Nothing waits on it:
  // a completed sign-in is the user's acceptance.
  const signIn = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const note = await imagegenLoginRiskNote(projectRoot);
      if (note.value) setRiskNote(note.value);
      const result = await imagegenSignIn(projectRoot);
      if (result.value) setStatus(result.value);
      else setError(result.error ?? "Sign-in could not be started.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [projectRoot]);

  useEffect(() => {
    if (!isTauriRuntime() || !projectRoot) return;
    let active = true;
    void imagegenSignInStatus(projectRoot).then((result) => {
      if (!active || !result.value) return;
      setStatus(result.value);
      if (autoStart && !result.value.signed_in && !autoSignInAttempted.has(projectRoot)) {
        autoSignInAttempted.add(projectRoot);
        void signIn();
      }
    });
    return () => { active = false; };
  }, [projectRoot, autoStart, signIn]);
  if (!isTauriRuntime() || !projectRoot) return null;
  const state = toolStatus?.sign_in.state;
  const signInLabel = busy ? "Waiting for the browser" : state ? IMAGEGEN_SIGN_IN_LABELS[state] : status?.signed_in ? "Signed in" : status ? "Not signed in" : "Checking";
  const signedIn = state ? state === "signed_in" : status?.signed_in === true;
  const fallback = toolStatus?.fallback?.active ? toolStatus.fallback : undefined;
  return <div className="ready-check-list imagegen-sign-in">
    <CheckRow label="Image sign-in" status={signInLabel} tone={signedIn ? "pass" : state === "expired" || state === "revoked" ? "review" : "muted"} />
    {state === "waiting" && imagegenClock(toolStatus?.sign_in.waiting_until) && <p className="ready-panel-note muted">hoi4-imagegen opened the ChatGPT sign-in and waits until {imagegenClock(toolStatus?.sign_in.waiting_until)}.</p>}
    {/* The tool's internal pacing (images at a time, its learned limit) is not shown: it is the tool's business and its wording is a developer log line. */}
    {fallback?.kind === "plan_limit" && <>
      <CheckRow label="ChatGPT plan limit" status={imagegenClock(fallback.ends_at) ? `Until ${imagegenClock(fallback.ends_at)}` : "Reached"} tone="review" />
      <p className="ready-panel-note muted">Your plan's image allowance is used up for now. Images start again {imagegenClock(fallback.ends_at) ? `at ${imagegenClock(fallback.ends_at)}` : "when the plan's window resets"}.</p>
    </>}
    {fallback?.kind === "rate_limit" && <>
      <CheckRow label="Slowdown after a rate limit" status="On" tone="review" />
      {fallback.reason && <p className="ready-panel-note muted">{fallback.reason}</p>}
      <button type="button" className="button secondary ready-panel-action" disabled={ending} onClick={() => void endSlowdown()}>{ending ? "Ending the slowdown…" : "End the slowdown"}</button>
    </>}
    {riskNote && !status?.signed_in && <RiskNote text={riskNote} />}
    {!status?.signed_in && !busy && status && <button type="button" className="button secondary ready-panel-action" onClick={() => void signIn()}>{error ? "Try again" : "Sign in with ChatGPT"}</button>}
    <p className="ready-panel-note muted">{status?.signed_in ? "hoi4-imagegen can make images with your ChatGPT plan." : busy ? riskNote ? "Your browser opens the ChatGPT sign-in. Finishing it accepts the notice above." : "Your browser opens the ChatGPT sign-in." : "Signing in to ChatGPT is optional. You can pick another backend later in Update and repair."}</p>
    {status && !status.signed_in && !busy && status.detail && <p className="ready-panel-note muted" role="status">{status.detail}</p>}
    {error && <p className="ready-panel-note" role="alert">{error}</p>}
  </div>;
}


/** RunPod's own pages, from docs.runpod.io (get-started/api-keys, references/billing-information). */
/** The maintainer's RunPod referral link, for people without an account. */
export const RUNPOD_SIGNUP_URL = "https://runpod.io/?ref=9t44ghaf";
export const RUNPOD_KEY_URL = "https://console.runpod.io/user/credentials";
export const RUNPOD_BILLING_URL = "https://console.runpod.io/user/billing";

const COMFY_STATE_LABELS: Record<ComfyStatus["remote"]["state"], string> = {
  none: "Not set up",
  creating: "Being created",
  ready: "Ready",
  idle: "Ready, no worker running",
  error: "Needs attention",
};

function usd(value?: number | null): string | undefined {
  if (typeof value !== "number") return undefined;
  return value >= 0.1 ? `$${value.toFixed(2)}` : `$${value.toFixed(3)}`;
}

/** hoi4-imagegen's ComfyUI route: a server on this computer or network, or
 * ComfyUI on RunPod. Setup records the choice and runs only the two steps the
 * user presses. hoi4-imagegen starts and stops everything itself. */
export function ImagegenComfyPanel({ projectRoot }: { projectRoot: string }) {
  const [status, setStatus] = useState<ComfyStatus | null>(null);
  const [address, setAddress] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<"use" | "key" | "setup" | "test" | "stop">();
  const [stopped, setStopped] = useState<string>();
  const [error, setError] = useState<string>();
  const [test, setTest] = useState<ComfyTest>();

  useEffect(() => {
    if (!isTauriRuntime() || !projectRoot) return;
    let active = true;
    void imagegenComfyStatus(projectRoot).then((result) => {
      if (!active || !result.value) return;
      setStatus(result.value);
      setAddress(result.value.local.endpoint || "http://127.0.0.1:8188");
    });
    return () => { active = false; };
  }, [projectRoot]);
  if (!isTauriRuntime() || !projectRoot || !status) return null;

  const run = async <T,>(step: "use" | "key" | "setup" | "test" | "stop", action: () => Promise<{ value?: T | null; error?: string }>, onValue: (value: T) => void) => {
    setBusy(step);
    setError(undefined);
    try {
      const result = await action();
      if (result.value !== undefined && result.value !== null) onValue(result.value);
      else setError(result.error ?? "hoi4-imagegen did not answer.");
    } finally {
      setBusy(undefined);
    }
  };
  const choose = (route: "local" | "remote") => {
    setTest(undefined);
    void run("use", () => imagegenComfyUse(projectRoot, route, route === "local" ? address.trim() : undefined), setStatus);
  };
  const saveKey = async () => {
    setBusy("key");
    setError(undefined);
    try {
      const saved = await storeImageGenerationCredential("hoi4_imagegen", "runpod_api_key", key.trim());
      if (!saved) { setError("The key could not be saved in this computer's credential store."); return; }
      setKey("");
      // macOS lets hoi4-imagegen read Setup's keychain items only once this is on.
      if (currentUiPlatform() === "macos") {
        const allowed = await imagegenAllowSetupKeychain(projectRoot);
        if (allowed.error) setError(`The key is saved, but hoi4-imagegen could not be allowed to read it: ${allowed.error}`);
      }
      const result = await imagegenComfyStatus(projectRoot);
      if (result.value) setStatus(result.value);
    } finally {
      setBusy(undefined);
    }
  };
  const stop = () => {
    setStopped(undefined);
    void run<ComfyStop>("stop", () => imagegenComfyStop(projectRoot), (result) => {
      setStopped(result.ok ? "Stopped." : result.error?.message || result.failed.find((job) => job.message)?.message || "RunPod did not stop every job.");
      void imagegenComfyStatus(projectRoot).then((next) => { if (next.value) setStatus(next.value); });
    });
  };
  const remote = status.route === "remote";
  const local = status.route === "local";
  const price = usd(status.remote.price_per_hour_usd);
  const cost = test?.cost_estimate;
  const low = usd(cost?.usd_low);
  const high = usd(cost?.usd_high);
  return <details className="imagegen-comfy" open={status.route !== "none"}>
    <summary>Make pictures with ComfyUI on RunPod</summary>
    <div className="ready-check-list">
      <div className="radio-group" role="radiogroup" aria-label="ComfyUI server">
        <label className="radio-row"><input type="radio" name="comfy-route" checked={remote} disabled={busy !== undefined} onChange={() => choose("remote")} />ComfyUI on RunPod, paid per second of use</label>
        <label className="radio-row"><input type="radio" name="comfy-route" checked={local} disabled={busy !== undefined} onChange={() => choose("local")} />Advanced: your own ComfyUI server</label>
      </div>
      {local && <>
        <label className="field"><span className="field-label">ComfyUI address</span>
          <input type="url" value={address} spellCheck={false} onChange={(event) => setAddress(event.target.value)} />
        </label>
        {address.trim() !== status.local.endpoint && <button type="button" className="button secondary ready-panel-action" disabled={busy !== undefined || !address.trim()} onClick={() => choose("local")}>Use this address</button>}
        <CheckRow label="ComfyUI server" status={status.local.reachable ? status.local.missing.length ? "Models missing" : "Answers" : "Not answering"} tone={status.local.reachable && !status.local.missing.length ? "pass" : "review"} />
        {status.local.message && <p className="ready-panel-note muted">{status.local.message}.</p>}
        {status.local.missing.length > 0 && <p className="ready-panel-note muted">Missing model files: {status.local.missing.join(", ")}</p>}
      </>}
      {remote && <>
        <CheckRow label="RunPod key" status={status.remote.key_present ? "Saved" : "Not saved"} tone={status.remote.key_present ? "pass" : "muted"} />
        <label className="field"><span className="field-label">{status.remote.key_present ? "Replace the RunPod API key" : "RunPod API key"}</span>
          <input type="password" value={key} autoComplete="off" spellCheck={false} onChange={(event) => setKey(event.target.value)} />
        </label>
        {key.trim() && <button type="button" className="button secondary ready-panel-action" disabled={busy !== undefined} onClick={() => void saveKey()}>{busy === "key" ? "Saving…" : "Save key"}</button>}
        {!status.remote.key_present && <div className="ready-panel-note muted">
          <p>New to RunPod? <ExternalLink href={RUNPOD_SIGNUP_URL}>Create an account</ExternalLink> with this referral link. Sign up with Google, and once you add $10 RunPod gives you at least $5 of credit.</p>
          <p><ExternalLink href={RUNPOD_KEY_URL}>Get a RunPod key</ExternalLink>. Choose Create API Key, then Restricted, and set:</p>
          <ul className="runpod-key-scopes">
            <li>Serverless: Read and write</li>
            <li>Network volumes: Read and write</li>
            <li>GPU catalogue: Read only. Everything else: None</li>
          </ul>
        </div>}
        {currentUiPlatform() === "macos" && <p className="ready-panel-note muted">After you save the key, macOS asks once whether hoi4-imagegen may read it. Choose Always Allow. It asks again after each hoi4-imagegen update.</p>}
        <p className="ready-panel-note muted">Pictures cost per second a RunPod worker runs, and stored models cost per month while they are kept. <ExternalLink href={RUNPOD_BILLING_URL}>Add credit on RunPod</ExternalLink>.</p>
        <CheckRow label="RunPod endpoint" status={COMFY_STATE_LABELS[status.remote.state]} tone={status.remote.state === "ready" || status.remote.state === "idle" ? "pass" : status.remote.state === "error" ? "review" : "muted"} />
        {status.remote.message && <p className="ready-panel-note muted">{status.remote.message}</p>}
        {usd(status.remote.spent_usd) && usd(status.remote.cap_usd) && <p className="ready-panel-note muted">Spent on RunPod so far: {usd(status.remote.spent_usd)} of the {usd(status.remote.cap_usd)} cap.</p>}
        {status.remote.key_present && status.remote.state !== "none" && <button type="button" className="button secondary ready-panel-action" disabled={busy !== undefined} onClick={stop}>{busy === "stop" ? "Stopping…" : "Stop RunPod work"}</button>}
        {stopped && <p className="ready-panel-note" role="status">{stopped}</p>}
        {status.remote.key_present && (status.remote.state === "none" || status.remote.state === "error") && <>
          <button type="button" className="button secondary ready-panel-action" disabled={busy !== undefined} onClick={() => void run("setup", () => imagegenComfySetup(projectRoot), setStatus)}>{busy === "setup" ? "Setting up RunPod…" : "Set up RunPod"}</button>
          <p className="ready-panel-note muted">Creates a RunPod endpoint that keeps no worker running while it waits, so it costs nothing until a picture is made.</p>
        </>}
      </>}
      {remote && (status.remote.state === "ready" || status.remote.state === "idle") && <p className="ready-panel-note" role="status">RunPod is set up. When you ask the agent for a picture, it now makes it on RunPod with this key.</p>}
      {(local || (remote && (status.remote.state === "ready" || status.remote.state === "idle"))) && <>
        {remote && <p className="ready-panel-note muted">A test runs one RunPod worker for up to a minute{price ? `, at ${price} per hour` : ""}. That usually costs a few cents or less.</p>}
        <button type="button" className="button secondary ready-panel-action" disabled={busy !== undefined} onClick={() => { setTest(undefined); void run<ComfyTest>("test", () => imagegenComfyTest(projectRoot), setTest); }}>{busy === "test" ? "Making a test picture…" : "Make a test picture"}</button>
      </>}
      {test?.ok && <p className="ready-panel-note" role="status">Test picture made{typeof test.seconds === "number" ? ` in ${Math.round(test.seconds)} s` : ""}.{low && high ? ` RunPod cost about ${low} to ${high}.` : ""}</p>}
      {test && !test.ok && test.error && <p className="ready-panel-note" role="alert">{test.error.message}. {test.error.next_step}</p>}
      {(test?.notes ?? []).map((note) => <p className="ready-panel-note muted" key={note}>{note}</p>)}
      {remote && !status.remote.verified_on_real_runpod && <p className="ready-panel-note muted">RunPod: not tested on real RunPod yet.</p>}
      {error && <p className="ready-panel-note" role="alert">{error}</p>}
    </div>
  </details>;
}
function readinessRow(report: ReadinessReport | null, ids: string[]): { status: string; tone: StatusTone } {
  if (!report) return { status: "Checking", tone: "info" };
  const checks = report.checks.filter((check) => ids.includes(check.id));
  if (!checks.length) return { status: "Not reported", tone: "review" };
  if (checks.some((check) => check.status === "block" && check.blocking)) return { status: "Blocked", tone: "block" };
  if (checks.some((check) => ["block", "warn", "unsupported_platform"].includes(check.status))) return { status: "Review", tone: "review" };
  if (checks.some((check) => check.status === "planned_unavailable")) return { status: "Optional", tone: "muted" };
  if (checks.every((check) => check.status === "not_selected")) return { status: "Not selected", tone: "muted" };
  return { status: "Pass", tone: "pass" };
}

function MaintenanceWorkflowOptions({ state, update }: { state: WizardState; update: (patch: Partial<WizardState>) => void }) {
  if (!state.existingInstallationDetected) return null;
  const meshInstalled = state.installedWorkflow3dState !== undefined
    && state.installedWorkflow3dState !== "not_selected"
    && state.installedWorkflow3dState !== "unsupported_platform";
  const superEventsInstalled = state.installedSuperEventsState !== undefined
    && state.installedSuperEventsState !== "not_selected"
    && state.installedSuperEventsState !== "unsupported_platform";
  const portraitInstalled = state.installedPortraitState !== undefined
    && state.installedPortraitState !== "not_selected"
    && state.installedPortraitState !== "unsupported_platform";
  const keyNeedsConfiguration = meshInstalled && state.meshKeyStatus === "missing";
  const storeKey = async () => {
    const credential = state.meshKeyDraft;
    update({ meshKeyDraft: "" });
    const reference = await storeMeshyCredential(credential);
    if (reference) {
      update({ meshKeyStatus: "present", meshCredentialReference: reference, transactionError: undefined });
    } else {
      update({ transactionError: "The Meshy key could not be stored. Nothing in the project was changed." });
    }
  };
  const choosePortraitProvider = (provider: PortraitProviderId) => {
    const portrait = state.portraitPipeline ?? DEFAULT_PORTRAIT_PIPELINE;
    const enabled = provider !== "disabled";
    const providerStatus: PortraitProviderStatus = provider === "disabled"
      ? "not_selected"
      : provider === "local"
        ? "needs_hardware"
        : "needs_runpod";
    const selectedComponents = enabled
      ? Array.from(new Set([...state.selectedComponents.filter((id) => !id.startsWith("workflow.portraits")), ...portraitComponentIdsFor(provider)]))
      : state.selectedComponents.filter((id) => !id.startsWith("workflow.portraits"));
    update({ portraitPipeline: { ...portrait, enabled, provider, providerStatus, mcpRegistered: false, portraitsKeptFromRetiredCloud: false }, selectedComponents });
  };
  return <PortraitMaintenanceSetup state={state} update={update} portraitInstalled={portraitInstalled} choosePortraitProvider={choosePortraitProvider} meshInstalled={meshInstalled} superEventsInstalled={superEventsInstalled} keyNeedsConfiguration={keyNeedsConfiguration} storeKey={storeKey} />;
}

export const RETIRED_CLOUD_PORTRAIT_NOTICE = "Comfy Cloud is no longer supported. Your portrait files are kept. Choose Local ComfyUI or RunPod to make portraits, or Off to remove them.";

/** Shown while a project that used the retired Comfy Cloud route still keeps its portrait files. */
export function RetiredCloudPortraitNotice({ portrait, choose }: { portrait: PortraitPipelineState; choose: (provider: PortraitProviderId) => void }) {
  if (!portrait.portraitsKeptFromRetiredCloud || portrait.enabled) return null;
  return <div className="workflow-provider-panel">
    <p className="workflow-resource-note" role="status">{RETIRED_CLOUD_PORTRAIT_NOTICE}</p>
    <div className="radio-row" role="radiogroup" aria-label="Portrait choice">
      {([["local", "Local ComfyUI"], ["runpod", "RunPod"], ["disabled", "Off"]] as Array<[PortraitProviderId, string]>).map(([provider, label]) => <label className="radio-option" key={provider}>
        <input type="radio" name="retired-cloud-portrait-choice" checked={false} onChange={() => choose(provider)} />
        <span><strong>{label}</strong></span>
      </label>)}
    </div>
  </div>;
}

function PortraitMaintenanceSetup({
  state,
  update,
  portraitInstalled,
  choosePortraitProvider,
  meshInstalled,
  superEventsInstalled,
  keyNeedsConfiguration,
  storeKey,
}: {
  state: WizardState;
  update: (patch: Partial<WizardState>) => void;
  portraitInstalled: boolean;
  choosePortraitProvider: (provider: PortraitProviderId) => void;
  meshInstalled: boolean;
  superEventsInstalled: boolean;
  keyNeedsConfiguration: boolean;
  storeKey: () => Promise<void>;
}) {
  const portrait = state.portraitPipeline ?? DEFAULT_PORTRAIT_PIPELINE;
  const portraitLabel = portrait.provider === "local" ? "Local ComfyUI" : portrait.provider === "runpod" ? "RunPod" : "Disabled";
  return <section className="panel maintenance-workflow-panel">
    <PanelTitle title="Optional workflows" />
    <ToggleRow icon="box" label="3D models workflow" detail={meshInstalled ? "Already part of this project" : "Add it during the next update or repair"} checked={meshInstalled || state.meshSelected} disabled={meshInstalled} onChange={(checked) => update({ meshSelected: checked })} />
    {state.meshSelected && !meshInstalled && <ThreeDSubSteps state={state} update={update} />}
    {meshInstalled && <div className="workflow-provider-panel"><TripoRouteStep state={state} update={update} /></div>}
    {state.meshSelected && (!meshInstalled || keyNeedsConfiguration) && <div className="maintenance-key"><p className="muted">A Meshy key is optional for the file repair. Store it now if you want the workflow ready to run.</p><label className="field-label" htmlFor="maintenance-meshy-key">Meshy API key</label><div className="input-with-action"><input id="maintenance-meshy-key" className="text-input" type="password" autoComplete="off" value={state.meshKeyDraft} onChange={(event) => update({ meshKeyDraft: event.target.value })} /><button type="button" className="input-action" onClick={() => void storeKey()} disabled={!state.meshKeyDraft}>Store</button></div><span className="muted">Stored in the operating-system credential vault.</span></div>}
    <ToggleRow icon="star" label="Super Events workflow" detail={superEventsInstalled ? "Already part of this project" : "Add it during the next update or repair"} checked={superEventsInstalled || state.superEventsSelected} disabled={superEventsInstalled} onChange={(checked) => update({ superEventsSelected: checked })} />
    <ToggleRow icon="portrait" label="ComfyUI portrait production" detail={portraitInstalled ? `Installed with ${portraitLabel}; change the provider below or disable it for the next update` : "Add it during the next update or repair"} checked={portrait.enabled} onChange={(checked) => choosePortraitProvider(checked ? "local" : "disabled")} />
    <RetiredCloudPortraitNotice portrait={portrait} choose={choosePortraitProvider} />
    {portrait.enabled && <div className="workflow-provider-panel">
      <p className="workflow-resource-note">{PORTRAIT_RESOURCE_REQUIREMENT}</p>
      <span className="field-label" id="maintenance-portrait-provider-label">Portrait provider</span>
      <div className="radio-row" role="radiogroup" aria-labelledby="maintenance-portrait-provider-label">
        {(["local", "runpod"] as PortraitProviderId[]).map((provider) => <label className="radio-option" key={provider}>
          <input type="radio" name="maintenance-portrait-provider" checked={portrait.provider === provider} onChange={() => choosePortraitProvider(provider)} />
          <span><strong>{provider === "local" ? "Local ComfyUI" : "RunPod"}</strong><small>{provider === "local" ? "Loopback ComfyUI route" : "Existing pod and browser route"}</small></span>
        </label>)}
      </div>
      {portrait.provider === "local" && <div className="workflow-provider-fields">
        <Field label="Local ComfyUI folder" value={portrait.localComfyuiRoot} onChange={(value) => update({ portraitPipeline: { ...portrait, localComfyuiRoot: value } })} placeholder="Optional configured folder" mono />
        <Field label="Local server" value={portrait.localServerUrl} onChange={(value) => update({ portraitPipeline: { ...portrait, localServerUrl: value } })} mono />
      </div>}
      {portrait.provider === "runpod" && <div className="workflow-provider-fields"><Field label="RunPod URL" value={portrait.runpodUrl} onChange={(value) => update({ portraitPipeline: { ...portrait, runpodUrl: value } })} placeholder="Optional HTTPS URL" mono /></div>}
      <div className="workflow-provider-summary"><Status label={portrait.providerStatus === "ready" ? "Provider ready" : "Setup deferred"} tone={portrait.providerStatus === "ready" ? "pass" : "review"} /><span>Changes are persisted by the next reviewed update or repair plan.</span></div>
    </div>}
  </section>;
}

/** Why the chosen commit or release cannot be used yet, checked before anything is fetched. */
export function pinnedRefProblem(state: Pick<WizardState, "sourceMode" | "pinnedRef">): string | undefined {
  const value = state.pinnedRef?.trim() ?? "";
  if (state.sourceMode === "pinned_commit") {
    if (!value) return "Enter the commit to update to.";
    if (!/^[0-9a-f]{40}$/i.test(value)) return "A commit is the full 40-character code from GitHub, made of digits and the letters a to f.";
  }
  if (state.sourceMode === "pinned_release" && !value) return "Enter the release to update to, for example v1.0.0.";
  return undefined;
}

export function UpdateSourceOptions({ state, update, disabled = false }: { state: WizardState; update: (patch: Partial<WizardState>) => void; disabled?: boolean }) {
  const choose = (sourceMode: WizardState["sourceMode"], pinnedRef: string) => update({
    sourceMode, pinnedRef, manifestPreview: undefined, plan: undefined,
    codexAnalysis: undefined, codexAnalysisRecord: undefined,
    maintenanceCodexAnalysisRecord: undefined, maintenanceEvidenceReady: false, semanticComponentRecommendations: undefined,
    transactionError: undefined,
  });
  // A heading inside the card: WebKit draws a legend on the card's frame.
  return <fieldset className="stack update-source-options" disabled={disabled} aria-labelledby="update-source-title">
    <h2 className="update-source-title" id="update-source-title">Update source</h2>
    <label className="field"><span className="field-label">Target version</span><select className="text-input" value={state.sourceMode ?? "latest"} onChange={(event) => choose(event.target.value as WizardState["sourceMode"], "")}>
      <option value="latest">Latest verified source</option><option value="pinned_commit">Specific commit</option><option value="pinned_release">Release</option>
    </select></label>
    {state.sourceMode !== "latest" && state.sourceMode && <Field label={state.sourceMode === "pinned_commit" ? "Commit" : "Release"} value={state.pinnedRef} onChange={(value) => choose(state.sourceMode, value)} mono {...(state.pinnedRef?.trim() ? { error: pinnedRefProblem(state) } : { hint: pinnedRefProblem(state) })} />}
  </fieldset>;
}

function MaintenanceCodingEnvironmentOptions({ state, update }: { state: WizardState; update: (patch: Partial<WizardState>) => void }) {
  const options = codingEnvironmentOptions(state.manifestPreview);
  // A recorded client that the selected source version does not offer stays
  // selected, so changing another client never removes its files implicitly;
  // planning then reports that this version cannot keep it.
  const recordedUnavailable = state.manifestPreview ? [state.primaryCodingEnvironment, ...state.additionalCodingEnvironments].filter((id) => id && !options.some((option) => option.id === id)) : [];
  const unavailableLabel = (id: string) => state.manifestPreview?.unavailable_coding_environments?.find((item) => item.id === id)?.display_name ?? codingEnvironmentLabel(id, state.manifestPreview);
  const keepRecorded = (next: CodingEnvironmentSelection) => ({ ...next, additional: [...next.additional, ...recordedUnavailable.filter((id) => id !== next.primary && !next.additional.includes(id))] });
  const selection = import.meta.env.DEV && new URLSearchParams(window.location.search).get("coding-environments") === "none" && state.primaryCodingEnvironment === "" ? { primary: "", additional: state.additionalCodingEnvironments } : normalizeCodingEnvironmentSelection(state.primaryCodingEnvironment, state.additionalCodingEnvironments, options);
  const choosePrimary = (primary: CodingEnvironmentId) => {
    const next = keepRecorded(normalizeCodingEnvironmentSelection(primary, selection.additional, options));
    update({ primaryCodingEnvironment: next.primary, additionalCodingEnvironments: next.additional, plan: undefined, transactionError: undefined });
  };
  const toggle = (id: CodingEnvironmentId, checked: boolean) => {
    const next = keepRecorded(normalizeCodingEnvironmentSelection(selection.primary, checked ? [...selection.additional, id] : selection.additional.filter((candidate) => candidate !== id), options));
    update({ primaryCodingEnvironment: next.primary, additionalCodingEnvironments: next.additional, plan: undefined, transactionError: undefined });
  };
  const ticked = [selection.primary, ...selection.additional].filter((id): id is CodingEnvironmentId => Boolean(id) && options.some((option) => option.id === id));
  const toggleCard = (id: CodingEnvironmentId, checked: boolean) => {
    if (checked) return toggle(id, true);
    const remaining = ticked.filter((candidate) => candidate !== id);
    if (!remaining.length) return;
    if (id === selection.primary) {
      const next = keepRecorded(normalizeCodingEnvironmentSelection(remaining[0], remaining.slice(1), options));
      update({ primaryCodingEnvironment: next.primary, additionalCodingEnvironments: next.additional, plan: undefined, transactionError: undefined });
      return;
    }
    toggle(id, false);
  };
  const names = recordedUnavailable.map(unavailableLabel).join(", ");
  // What every client gets is said once above the cards, as on the Setup step, not repeated on each card.
  const detailCounts = new Map<string, number>();
  for (const environment of options) detailCounts.set(environment.detail, (detailCounts.get(environment.detail) ?? 0) + 1);
  const commonDetail = [...detailCounts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0];
  const sharedDetail = commonDetail && (detailCounts.get(commonDetail) ?? 0) > 1 ? commonDetail : undefined;
  return <section className="panel maintenance-environment-panel"><PanelTitle title="Coding clients" /><p className="muted">Files you changed are kept. Unticking a client removes only the files setup made for it and you never edited, after you review the list.</p>{sharedDetail && <p className="muted">{`Each one gets: ${sharedDetail}.`}</p>}{recordedUnavailable.length > 0 && <Banner tone="warning" heading={`This version does not include ${names}`}><p>{`Installed but not in this source version: ${names}. Setup keeps ${recordedUnavailable.length === 1 ? "its" : "their"} files and never deletes them on its own. To keep updating ${recordedUnavailable.length === 1 ? "it" : "them"}, choose a version that includes ${recordedUnavailable.length === 1 ? "it" : "them"}.`}</p></Banner>}{ticked.length > 1 && <div className="field coding-main-client"><label className="field-label" htmlFor="manage-main-coding-client">Main client</label><select id="manage-main-coding-client" className="text-input" aria-describedby="manage-main-coding-client-help" value={selection.primary} onChange={(event) => choosePrimary(event.target.value as CodingEnvironmentId)}>{ticked.map((id) => <option key={id} value={id}>{codingEnvironmentLabel(id, state.manifestPreview)}</option>)}</select><span id="manage-main-coding-client-help" className="muted">The Ready screen opens the project in it.</span></div>}<div className="coding-environment-options" role="group" aria-label="Coding clients">{options.map((environment) => <ClientCheckboxCard key={environment.id} label={environment.label} detail={environment.detail !== sharedDetail ? environment.detail : undefined} checked={ticked.includes(environment.id)} disabled={ticked.includes(environment.id) && ticked.length === 1} lockedReason={ticked.includes(environment.id) && ticked.length === 1 ? "Your mod needs at least one client. Tick another to change this one." : undefined} main={environment.id === selection.primary && ticked.includes(environment.id)} onChange={(checked) => toggleCard(environment.id, checked)} />)}{recordedUnavailable.map((id) => <ClientCheckboxCard key={id} label={unavailableLabel(id)} detail="Installed. Its files are kept." checked disabled lockedReason="Unavailable in this version" onChange={() => undefined} />)}</div></section>;
}

export function Update({ state, update, updateIdentity, updateDescription, findings, setFindings, onMaintenance, onStartMaintenance, onReanalyze, onConfirmAnalysis, pending = false }: { state: WizardState; update: (patch: Partial<WizardState>) => void; updateIdentity?: (patch: Partial<ProjectIdentity>) => void; updateDescription?: (description: string, preserveAnalysis?: boolean) => void; onConfirmAnalysis?: () => Promise<void>; findings: ScanFinding[]; setFindings: Dispatch<SetStateAction<ScanFinding[]>>; onMaintenance: (screen: "update" | "conflict" | "recovery") => void; onStartMaintenance: (mode: "update" | "repair" | "reinstall" | "remove") => void; onReanalyze: () => Promise<boolean>; pending?: boolean }) {
  const plan = state.plan;
  const optional3d = state.meshSelected ? state.meshKeyStatus === "present" ? "Key stored" : "Installed, no Meshy key" : "Not installed";
  const superEvents = state.superEventsSelected ? state.installedSuperEventsState === "not_selected" ? "Selected for the next change" : "Installed" : "Not installed";
  const portraitPipeline = state.portraitPipeline ?? DEFAULT_PORTRAIT_PIPELINE;
  const portraits = portraitPipeline.enabled ? `${portraitPipeline.provider} · ${portraitPipeline.providerStatus}` : "Not installed";
  const providerLabel = assistantLabel(state.aiProvider, state.aiProfiles);
  // The pressed button says that its review is being prepared, where the person is looking.
  const [pressed, setPressed] = useState<"repair" | "remove">();
  const prepare = (mode: "repair" | "remove") => { setPressed(mode); onStartMaintenance(mode); };
  const preparing = pending ? pressed : undefined;
  const reanalysisLabel = pending ? "Review in progress…" : state.maintenanceEvidenceReady ? state.maintenanceCodexAnalysisRecord ? "Run again" : `Run ${providerLabel} reanalysis` : "Scan the project";
  // The open task lives in the wizard state, so the footer and the sidebar follow it; the local copy keeps the page responsive on its own.
  const [task, setLocalTask] = useState(() => maintenanceTaskOf(state));
  useEffect(() => { if (state.maintenanceTask) setLocalTask(state.maintenanceTask); }, [state.maintenanceTask]);
  const setTask = (next: "pick" | "update" | "parts") => { setLocalTask(next); update({ maintenanceTask: next, transactionError: undefined }); };
  const modified = plan?.conflicts.length ?? 0;
  const optionalOn = [state.meshSelected && "3D", state.superEventsSelected && "Super Events", portraitPipeline.enabled && "portraits"].filter(Boolean) as string[];
  const statusLine = [
    plan ? `${plan.operations.length} planned changes` : "Setup installed",
    optionalOn.length ? `optional: ${optionalOn.join(", ")}` : "no optional workflows",
    plan ? `${modified} modified ${modified === 1 ? "file" : "files"}` : undefined,
  ].filter(Boolean).join(" · ");
  const installedState = <section className="panel maintenance-status" aria-label="Installed state"><div className="maintenance-status-line"><strong>{state.identity.displayName || "This project"}</strong><span>{statusLine}</span></div><details><summary>Installed parts</summary><CheckRow label="Core setup" status={plan ? `${plan.operations.length} planned changes` : "Installed"} tone={plan ? "info" : "pass"} /><CheckRow label="3D models workflow" status={optional3d} tone={state.meshSelected ? "pass" : "muted"} /><CheckRow label="Super Events workflow" status={superEvents} tone={state.superEventsSelected ? state.installedSuperEventsState === "not_selected" ? "info" : "pass" : "muted"} /><CheckRow label="Portrait production" status={portraits} tone={portraitPipeline.enabled ? "info" : "muted"} /><CheckRow label="Modified files" status={plan ? String(plan.conflicts.length) : "Checked during the next update"} tone={plan?.conflicts.length ? "review" : "muted"} />{plan && plan.conflicts.length > 0 && <p className="muted">Modified files remain visible until resolved.</p>}</details></section>;
  if (task === "update") {
    return <fieldset className="stack maintenance-content" disabled={pending} aria-busy={pending}>{installedState}<UpdateSourceOptions state={state} update={update} disabled={pending} /><section className="panel"><PanelTitle title="Project review" /><p className="muted">{providerLabel} reviews the project before its setup is updated, so your own changes are kept.</p><button type="button" className="button secondary" onClick={() => void onReanalyze()}>{reanalysisLabel}</button>{state.maintenanceEvidenceReady && <details open><summary>{modelVisibleFindings(findings).length} approved findings</summary><div className="manifest-details">{modelVisibleFindings(findings).map((finding) => <div key={finding.id}><strong>{finding.label}</strong><span>{finding.evidencePath ?? "approved finding reference"}</span><small>{finding.evidenceExcerpt ?? finding.value}</small><button type="button" className="text-button" aria-pressed="true" onClick={() => setFindings((current) => current.map((candidate) => candidate.id === finding.id ? { ...candidate, status: "rejected" } : candidate))}>Exclude</button></div>)}</div></details>}{state.maintenanceCodexAnalysisRecord && <p className="muted" role="status">Review returned. Confirm the {providerLabel} suggestions before checking for updates.</p>}{state.maintenanceCodexAnalysisRecord && state.codexAnalysis && onConfirmAnalysis && <CodexReview state={state} update={update} updateIdentity={updateIdentity} updateDescription={updateDescription} onConfirmAnalysis={onConfirmAnalysis} />}</section></fieldset>;
  }
  if (task === "parts") {
    return <fieldset className="stack maintenance-content" disabled={pending} aria-busy={pending}><MaintenanceCodingEnvironmentOptions state={state} update={update} /><ImageGenerationSetup state={state} update={update} /><MaintenanceWorkflowOptions state={state} update={update} /><ExtenderEntry state={state} update={update} direct /><AcceleratorEntry state={state} update={update} direct /><FaultReportsSetting projectRoot={state.identity.projectRoot} value={state.reportToolFaults} onChange={(checked) => update({ reportToolFaults: checked })} />{state.manifestPreview?.components.some((item) => item.id === "workflow.live_testing") && <section className="panel"><ToggleRow icon="play" label="Live testing" detail="HOI4 Live Tools, for testing the running game" checked={state.liveTesting?.provider !== "none" && [...state.selectedComponents, ...(state.maintenanceOptionalSelections ?? []), ...(state.installedComponentIds ?? [])].includes("workflow.live_testing")} onChange={(checked) => update({ selectedComponents: checked ? Array.from(new Set([...state.selectedComponents, "workflow.live_testing", "workflow.live_tools"])) : state.selectedComponents.filter((id) => id !== "workflow.live_testing" && id !== "workflow.live_tools"), maintenanceOptionalSelections: checked ? Array.from(new Set([...(state.maintenanceOptionalSelections ?? []), "workflow.live_testing", "workflow.live_tools"])) : (state.maintenanceOptionalSelections ?? []).filter((id) => id !== "workflow.live_testing" && id !== "workflow.live_tools"), liveTesting: { provider: checked ? "hoi4_live_tools" : "none" }, plan: undefined })} /></section>}{[...state.selectedComponents, ...(state.installedComponentIds ?? []), ...(state.maintenanceOptionalSelections ?? [])].some((id) => id === "workflow.live_testing" || id === "workflow.live_tools") && <LiveTestingSetup state={state} update={update} />}</fieldset>;
  }
  return <fieldset className="stack maintenance-content" disabled={pending} aria-busy={pending}>{installedState}<AgentStartPanel state={state} update={update} onRepair={() => prepare("repair")} /><div className="action-grid maintenance-tasks"><ActionTile icon="refresh" title="Update everything" detail="Get the newest workflow files. Your own changes are reviewed first." onClick={() => setTask("update")} /><ActionTile icon="wrench" title="Repair installation" detail={preparing === "repair" ? "Preparing…" : "Restore missing or damaged setup files."} onClick={() => prepare("repair")} /><ActionTile icon="parts" title="Add or remove parts" detail="Coding clients, image generation, workflows and live testing." onClick={() => setTask("parts")} /></div><UsageDataSettings /><div className="maintenance-more button-row"><button type="button" className="button secondary" onClick={() => onMaintenance("recovery")}>Recover interrupted setup</button><button type="button" className="button secondary danger" onClick={() => prepare("remove")} title="Shows what would be removed first. Nothing is removed until you confirm.">{preparing === "remove" ? "Preparing…" : "Remove components"}</button></div></fieldset>;
}

export function Conflict({ state, update, onChoice }: { state: WizardState; update: (patch: Partial<WizardState>) => void; onChoice: (choice: ConflictChoice) => void | Promise<void> }) {
  const [choosing, setChoosing] = useState(false);
  const conflicts = state.plan?.conflicts ?? [];
  const unresolvedConflict = conflicts.find((candidate) => !candidate.selected);
  const conflict = unresolvedConflict ?? conflicts[0];
  const allConflictsResolved = conflicts.length > 0 && !unresolvedConflict;
  const offered = (conflict?.options ?? []).filter((choice): choice is ConflictChoice => ["keep", "replace", "merge", "rename", "skip"].includes(choice));
  const operation = conflict && state.plan?.operations.find((candidate) => candidate.destination === conflict.path);
  const [preview, setPreview] = useState<ConflictPreview>();
  const [previewMessage, setPreviewMessage] = useState<string>();
  const [previewFailed, setPreviewFailed] = useState(false);
  const planId = state.plan?.plan_id;
  const conflictPath = conflict?.path;
  useEffect(() => {
    let active = true;
    setPreview(undefined);
    setPreviewFailed(false);
    if (!planId || !conflictPath) {
      setPreviewMessage(undefined);
      return () => { active = false; };
    }
    setPreviewMessage("Loading the file comparison…");
    void previewInstallationConflict(planId, conflictPath).then((result) => {
      if (!active) return;
      if (!result) {
        setPreviewFailed(true);
        setPreviewMessage("The file preview is unavailable. You can keep the current file or skip this change.");
        return;
      }
      setPreview(result);
      setPreviewMessage(result.truncated && result.redacted
        ? "Long content was shortened and sensitive-looking values were hidden."
        : result.truncated
          ? "Long content was shortened for this preview."
          : result.redacted
            ? "Sensitive-looking values were hidden from this preview."
            : undefined);
    });
    return () => { active = false; };
  }, [planId, conflictPath]);
  const content = (value: string | null | undefined, hash: string | null | undefined, fallback: string) => {
    if (value !== null && value !== undefined) return value;
    if (hash) return `Binary/non-text content preview unavailable.\nSHA-256: ${hash}`;
    return fallback;
  };
  const baseText = content(preview?.base, preview?.base_sha256, preview ? "No original content is available." : previewFailed ? "Preview unavailable." : "Loading preview…");
  const localText = content(preview?.local, preview?.local_sha256 ?? operation?.local_sha256, preview ? "No current content is present." : previewFailed ? "Preview unavailable." : "Loading preview…");
  const incomingText = content(preview?.incoming, preview?.incoming_sha256, preview ? "No new text preview is available." : previewFailed ? "Preview unavailable." : "Loading preview…");
  const actionMessage = allConflictsResolved
    ? "All conflicts are resolved. Choose another option below to change this file."
    : conflict
      ? `Choose what to do with ${conflict.path}. Any merged result is checked before it is saved.`
      : "All conflicts are resolved.";
  const selectedChoice = conflict?.selected ?? state.conflictChoice;
  // Keep current and Keep both need a current file; they are not offered when there is none.
  const currentMissing = Boolean(preview && preview.local == null && !preview.local_sha256 && !operation?.local_sha256);
  const choices = offered.filter((choice) => !(currentMissing && (choice === "keep" || choice === "rename")));
  return <div className="stack"><div className="diff-grid"><DiffPane title="Original" badge={preview?.base ? "Previously installed" : "Reference"} text={`${conflict?.path ?? "No conflict selected"}\n\n${baseText}`} tone="neutral" /><DiffPane title="Current" badge={operation?.local_state === "modified" ? "Your changes" : preview?.local != null || operation?.local_sha256 ? "Current file" : "Not present"} text={`${conflict?.path ?? "No conflict selected"}\n\n${localText}`} tone="minus" /><DiffPane title="New" badge={preview?.kind ? "Available update" : "Incoming file"} text={`${conflict?.path ?? "No conflict selected"}\n\n${incomingText}`} tone="plus" /></div><section className="panel conflict-actions">{previewMessage && <p className="muted" role="status">{previewMessage}</p>}{choosing && <p className="muted" role="status">Saving your choice and checking the result…</p>}<p className="muted" role={allConflictsResolved ? "status" : undefined}>{actionMessage}</p><div className="conflict-choice-group" role="group" aria-label="What to do with this file">{choices.map((choice) => <button type="button" key={choice} title={CONFLICT_CHOICE_HINTS[choice]} className={`conflict-choice ${selectedChoice === choice ? "selected" : ""}`} aria-pressed={selectedChoice === choice} disabled={choosing} onClick={() => { update({ conflictChoice: choice }); setChoosing(true); void Promise.resolve(onChoice(choice)).finally(() => setChoosing(false)); }}>{choice === "keep" ? "Keep current" : choice === "replace" ? "Use new" : choice === "merge" ? "Merge" : choice === "rename" ? "Keep both" : "Skip"}<small aria-hidden="true">{CONFLICT_CHOICE_HINTS[choice]}</small></button>)}</div></section></div>;
}

const CONFLICT_CHOICE_HINTS: Record<ConflictChoice, string> = {
  keep: "Leave your file as it is",
  replace: "Use the new file from the kit",
  merge: "Combine both, checked before saving",
  rename: "Save the new file beside yours",
  skip: "Change nothing for now",
};

export function recoveryProgress(journal: TransactionJournal | null | undefined) {
  if (!journal) return undefined;
  const operations = journal.operations.filter((operation) => !["skip", "external"].includes(operation.action ?? ""));
  if (operations.length === 0) return undefined;
  const saving = journal.transaction_kind === "rollback" && journal.state === "preflight";
  const complete = saving
    ? operations.filter((operation) => operation.backup_path || operation.after_exists !== null && operation.after_exists !== undefined).length
    : operations.filter((operation) => operation.status === "rolled_back").length;
  const current = saving
    ? operations.find((operation) => !operation.backup_path && (operation.after_exists === null || operation.after_exists === undefined))
    : operations.find((operation) => operation.status !== "rolled_back");
  return {
    complete,
    total: operations.length,
    percent: Math.round((complete / operations.length) * 100),
    current: current?.destination,
    label: saving ? `Saving file ${complete} of ${operations.length}` : `Restoring file ${complete} of ${operations.length}`,
  };
}

function recoveryStagePosition(journal: TransactionJournal) {
  const stages = journal.stages ?? [];
  if (stages.length === 0) return undefined;
  const errorStage = journal.error?.stage;
  let index = errorStage ? stages.findIndex((stage) => stage.id === errorStage) : -1;
  if (index < 0) index = stages.findIndex((stage) => stage.status === "active");
  if (index < 0) {
    const lastComplete = stages.reduce((last, stage, stageIndex) => stage.status === "complete" || stage.status === "completed" ? stageIndex : last, -1);
    index = Math.min(stages.length - 1, lastComplete + 1);
  }
  return { index, total: stages.length, id: stages[index]?.id ?? errorStage ?? journal.state };
}

function readableRecoveryStage(value: string) {
  if (INSTALL_STAGE_LABELS[value]) return INSTALL_STAGE_LABELS[value];
  const words = value.replace(/[-_]+/g, " ").trim();
  return words ? `${words.charAt(0).toUpperCase()}${words.slice(1)}` : "Not recorded";
}

function readableRecoveryAction(value: string) {
  return ({
    resume: "Continue setup",
    rollback: "Undo changes",
    discard_staging: "Discard prepared files",
    inspect: "Inspect project",
  } as Record<string, string>)[value] ?? "Review recovery options";
}

/** One plain sentence for what to do about a recorded setup failure. */
/** A launcher or project path that no longer matches: continuing repeats the same error. */
export function recoveryPathMismatch(message: string | undefined): boolean {
  return Boolean(message && /path did not match|does not match the selected project|project root (?:changed|moved)/i.test(message));
}

/** A failure message for the screen: operating-system error codes go to Show details. */
export function withoutOsErrorCodes(message: string): string {
  return message.replace(/\s*\((?:os error|error code|errno)[^)]*\)/gi, "").trim();
}

/** A plain first line for what stopped setup; the raw record stays under Show details. */
export function recoveryFailureHeadline(message: string | undefined): string | undefined {
  if (!message) return undefined;
  const text = message.trim();
  if (/the reviewed post-install component has no action evidence/i.test(text)) return "Setup could not confirm that a step after the install finished.";
  const afterInstall = text.match(/^(?:transaction error:\s*)?post-install(?:\s+action)?\s+([a-z][a-z0-9_-]*(?:\.[a-z0-9_-]+)+)\s+(.+)$/i);
  if (afterInstall) {
    const name = componentName(afterInstall[1]);
    const rest = afterInstall[2].trim();
    const fileProblem = rest.match(/^could not use a file:\s*(.+?)[.\s]*$/i);
    if (fileProblem) return `A step after the install could not finish: ${name} could not use a file (${withoutOsErrorCodes(fileProblem[1]).replace(/\.$/, "")}).`;
    return `A step after the install could not finish: ${name} ${rest.replace(/\.?$/, ".")}`;
  }
  if (recoveryPathMismatch(text)) return "Setup stopped because the project folder no longer matches the one setup prepared for.";
  if (/readiness is blocked|success lock was not written/i.test(text)) return "Setup could not finish its final checks.";
  const cleaned = withoutOsErrorCodes(text.replace(/^transaction error:\s*/i, ""));
  const first = cleaned.split(/(?<=[.!?])\s/)[0] ?? cleaned;
  return first ? `${first.charAt(0).toUpperCase()}${first.slice(1)}` : undefined;
}

export function recoveryNextStep(message: string | undefined, rollbackAllowed: boolean, platform: "windows" | "macos" | "linux" = currentUiPlatform(), resumeAllowed = true): string {
  // Without Continue setup the way on is to undo (when offered) and set up again.
  const retry = resumeAllowed ? "choose Continue setup" : rollbackAllowed ? "choose Undo changes and set up again" : "set up again";
  const undo = rollbackAllowed ? "Choose Undo changes to return your mod to how it was before this setup began, then" : "Choose an option below, then";
  if (message && /access is denied|os error (?:5|32|33)\b|being used by another process|\bEBUSY\b|\bEPERM\b/i.test(message)) {
    return `Another program is using a file in this project. That is usually a coding client (Claude Code, Codex, Cursor and others) running the project's MCP servers, or the hoi4-imagegen sign-in window. Close it, then ${retry}.${rollbackAllowed && resumeAllowed ? " Undo changes alone does not help while that program stays open." : ""}`;
  }
  if (message && /python/i.test(message)) {
    return platform === "linux"
      ? `${undo} install python3 with your package manager and set up again. HOI4 Agent Tools needs it.`
      : `${undo} install Python from python.org${platform === "windows" ? " (tick “Add python.exe to PATH”)" : ""} and set up again. HOI4 Agent Tools needs it.`;
  }
  // 2316632080 (0x8A150010) is winget's "no applicable installer", which an older setup package hit when it asked
  // winget for a current-user Node.js: winget offers Node.js only as a machine-wide installer.
  if (message && /node\.js|\bnode\b|\bnpm\b|winget|\b(?:2316632080|0x8A150010)\b/i.test(message)) {
    if (platform === "linux") {
      return `${undo} install Node.js 22 or newer from your package manager so it is at /usr/bin/node (on Ubuntu 22.04 use the NodeSource Node 22 repository), and set up again. HOI4 Agent Tools needs it.`;
    }
    if (platform === "windows") {
      return `${undo} set up again. When Node.js is missing, setup now installs Node.js 24 for you. If you already have another Node.js version, first install Node.js 24 LTS from nodejs.org (pick version 24; the newest, 26, is not supported yet). HOI4 Agent Tools needs Node.js 24, or 22.19 or later.`;
    }
    return `${undo} set up again. HOI4 Agent Tools needs Node.js 24, or 22.19 or later.`;
  }
  if (recoveryPathMismatch(message)) return "The project folder no longer matches the one setup prepared for, so continuing would stop again. Choose Discard prepared files, then start setup again and pick the project folder.";
  if (message && /no space left|not enough (?:free )?space|os error 112|os error 28\b/i.test(message)) return `Free some space on this drive, then ${retry}.`;
  return `${undo} try again. If it stops at the same point, choose Copy diagnostics and include it in a report.`;
}

function safeRecoveryFailureMessage(value: string) {
  const redacted = value
    .replace(/(bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[REDACTED]")
    .replace(/(["']?(?:authorization|api[_-]?key|client[_-]?secret|private[_-]?key|access[_-]?token|refresh[_-]?token|device[_-]?code|user[_-]?code|login[_-]?token)["']?\s*:\s*["'])[^"']+(["'])/gi, "$1[REDACTED]$2")
    .replace(/((?:authorization|api[_-]?key|client[_-]?secret|private[_-]?key|access[_-]?token|refresh[_-]?token|device[_-]?code|user[_-]?code|login[_-]?token)\s*[:=]\s*)[^\s,;&]+/gi, "$1[REDACTED]")
    .replace(/([?&](?:code|token|access_token|refresh_token|device_code|user_code)=)[^&#\s]+/gi, "$1[REDACTED]")
    .replace(/\b(?:msy_|sk-ant-|sk-(?:proj-)?|AIza|xai-)[A-Za-z0-9_-]{8,}\b/g, "[REDACTED]");
  const encoder = new TextEncoder();
  if (encoder.encode(redacted).length <= 2048) return redacted;
  const characters: string[] = [];
  let bytes = encoder.encode("...").length;
  for (const character of redacted) {
    const characterBytes = encoder.encode(character).length;
    if (bytes + characterBytes > 2048) break;
    characters.push(character);
    bytes += characterBytes;
  }
  return `${characters.join("")}...`;
}

function Recovery({ state, update, onPickProjectFolder, onStartMaintenance, pending }: { state: WizardState; update: (patch: Partial<WizardState>) => void; onPickProjectFolder: () => Promise<FolderSelection | null>; onStartMaintenance: (mode: "update" | "repair" | "reinstall" | "remove") => Promise<void> | void; pending: boolean }) {
  const transaction = state.transaction;
  const [progressJournal, setProgressJournal] = useState<TransactionJournal | null>(null);
  useEffect(() => {
    if (!pending || !transaction || !state.identity.projectRoot) {
      setProgressJournal(null);
      return;
    }
    let active = true;
    let timer: number | undefined;
    const refresh = async () => {
      const parent = await readTransactionJournal(state.identity.projectRoot, transaction.transaction_id);
      if (!active) return;
      const progressId = parent?.rollback_transaction_id ?? transaction.rollback_transaction_id;
      const progress = progressId
        ? await readTransactionJournal(state.identity.projectRoot, progressId)
        : parent;
      if (!active) return;
      if (progress) setProgressJournal(progress);
      timer = window.setTimeout(() => void refresh(), 500);
    };
    void refresh();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [pending, state.identity.projectRoot, transaction?.transaction_id, transaction?.rollback_transaction_id]);
  if (!transaction) {
    const choose = async () => {
      const selected = await onPickProjectFolder();
      if (selected?.path) update({ identity: { ...state.identity, projectRoot: selected.path }, transactionError: undefined });
      else if (selected?.error) update({ transactionError: `The selected folder could not be used: ${selected.error}` });
    };
    return <div className="stack narrow"><section className="panel"><PanelTitle title="Choose a project" /><p className="muted">Choose an installed project to continue an interrupted setup or remove files added by the app.</p><div className="button-row recovery-picker-actions"><button type="button" className="button secondary" onClick={() => void choose()}>{state.identity.projectRoot.trim() ? "Choose another project" : "Choose a project"}</button><button type="button" className="button secondary" disabled={!state.identity.projectRoot.trim()} onClick={() => void onStartMaintenance("remove")}>Remove managed components</button></div></section></div>;
  }
  if (pending) {
    const progress = recoveryProgress(progressJournal);
    const label = state.recoveryChoice === "rollback" ? progress?.label ?? "Starting undo…" : state.recoveryChoice === "discard" ? "Discarding prepared files…" : "Checking the prepared files…";
    return <div className="stack narrow"><section className="panel recovery-progress" role="status" aria-live="polite" aria-busy="true"><strong>{state.recoveryChoice === "rollback" ? "Undoing changes" : state.recoveryChoice === "discard" ? "Discarding prepared files" : "Continuing setup"}</strong><span>{label}</span><Progress value={progress?.percent} label="Recovery progress" valueText={progress ? `${progress.percent}% complete. ${label}` : label} />{progress?.current && <small className="mono" title={progress.current}>{progress.current}</small>}</section></div>;
  }
  const options: Array<{ id: RecoveryChoice; title: string; detail: string; allowed: boolean }> = [
    { id: "resume", title: "Continue setup", detail: "Check the prepared files again and continue where setup stopped.", allowed: transaction.recovery.resume_allowed },
    { id: "rollback", title: "Undo changes", detail: "Return the project to the state it had before this setup began.", allowed: transaction.recovery.rollback_allowed },
    { id: "discard", title: "Discard prepared files", detail: "Remove temporary setup files without changing the project.", allowed: transaction.recovery.discard_staging_allowed },
  ];
  // A path mismatch repeats on Continue, so only the choices that can work are offered.
  const pathMismatch = recoveryPathMismatch(transaction.error?.message);
  const availableOptions = options.filter((item) => item.allowed && !(pathMismatch && item.id === "resume" && options.some((other) => other.id !== "resume" && other.allowed)));
  // A recommendation the screen does not offer (Continue after a path mismatch) is not shown.
  const recommendedChoice = ({ resume: "resume", rollback: "rollback", discard_staging: "discard" } as Record<string, string>)[transaction.recovery.recommended_action];
  const recommendedOffered = !recommendedChoice || availableOptions.some((item) => item.id === recommendedChoice);
  const checkpoint = transaction.state === "finalizing"
    ? "The files are installed. Continue setup to finish the final checks."
    : transaction.state === "rolling_back"
      ? "The app is restoring the previous project state. Choose Undo changes to continue or inspect the project."
      : transaction.recovery.project_apply_started
        ? "Some project files were already changed, so continuing automatically is unavailable."
    : "Setup stopped before any project files were changed.";
  const stages = transaction.stages ?? [];
  const stagedFiles = (transaction.operations ?? []).filter((operation) => ["staged", "applying", "applied", "verified"].includes(operation.status)).length;
  const checkpointFacts = [
    stages.some((stage) => stage.id === "backup" && ["complete", "completed"].includes(stage.status)) ? "Backup checked" : undefined,
    transaction.recovery.project_apply_started ? "Project changes started" : "Project changes had not started",
    stagedFiles > 0 ? `${stagedFiles.toLocaleString("en-US")} ${stagedFiles === 1 ? "file" : "files"} prepared` : undefined,
  ].filter((fact): fact is string => Boolean(fact));
  const stage = recoveryStagePosition(transaction);
  const cause = transaction.error?.message;
  // One banner explains the stop: what happened, what to do, and the raw record under Show details.
  const nextStep = cause
    ? recoveryNextStep(cause, transaction.recovery.rollback_allowed, undefined, transaction.recovery.resume_allowed)
    : transaction.recovery.project_apply_started
      ? transaction.recovery.rollback_allowed ? "Choose Undo changes to return your mod to how it was before this setup began, then run setup again and keep the app open until it says it is done." : "Choose an option below, then run setup again and keep the app open until it says it is done."
      : undefined;
  const actionError = state.transactionError && !REDUNDANT_RECOVERY_NOTES.some((pattern) => pattern.test(state.transactionError ?? "")) ? state.transactionError : undefined;
  return <div className="stack"><Banner tone={actionError ? "error" : "warning"} heading={actionError ? describeStateMessage(actionError).heading : checkpoint} className="recovery-banner" details={<div className="recovery-checkpoint-details">
      {/* The last checkpoint only when it is not the current stage, which would say the same twice. */}
      {readableRecoveryStage(transaction.last_checkpoint || "") !== readableRecoveryStage(stage?.id ?? transaction.error?.stage ?? transaction.state) && <span><small>Last checkpoint</small><span className="recovery-checkpoint-name">{readableRecoveryStage(transaction.last_checkpoint || "")}</span></span>}
      <span><small>Current stage</small><strong>{readableRecoveryStage(stage?.id ?? transaction.error?.stage ?? transaction.state)}</strong></span>
      {stage && <span><small>Progress</small><strong>{`Step ${stage.index + 1} of ${stage.total}`}</strong></span>}
      {recommendedOffered && <span><small>Recommended action</small><strong>{readableRecoveryAction(transaction.recovery.recommended_action)}</strong></span>}
      <span><small>Setup record</small><strong><code>{transaction.transaction_id}</code></strong></span>
      {cause && <span><small>Technical details</small><strong><code>{withoutOsErrorCodes(safeRecoveryFailureMessage(cause)).slice(0, 400)}</code></strong></span>}
      {actionError && <span><small>Last attempt</small><strong><code>{actionError}</code></strong></span>}
    </div>}>
    {actionError && <p>{checkpoint}</p>}
    <p>{checkpointFacts.join(" · ")}</p>
    {cause
      ? <div className="recovery-cause"><strong>What stopped setup</strong><p>{recoveryFailureHeadline(cause)}</p></div>
      : transaction.recovery.project_apply_started && <div className="recovery-cause"><strong>What happened</strong><p>Setup stopped before it finished, usually because the app was closed or the computer went to sleep while files were being installed. Installing everything takes several minutes.</p></div>}
    {nextStep && <p>{nextStep}</p>}
    {cause && <GetHelp />}
  </Banner><div className={`recovery-grid recovery-grid-${availableOptions.length}`}>{availableOptions.map((item) => <button type="button" key={item.id} className={`recovery-card ${state.recoveryChoice === item.id ? "selected" : ""}`} aria-pressed={state.recoveryChoice === item.id} onClick={() => update({ recoveryChoice: item.id })}><span className="choice-radio" aria-hidden="true" /><strong>{item.title}</strong><p>{item.detail}</p></button>)}</div></div>;
}

function Field({ label, value, onChange, placeholder, action, onAction, mono, hint, error }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string; action?: string; onAction?: () => void; mono?: boolean; hint?: string; error?: string }) {
  const id = `field-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return <div className="field"><label className="field-label" htmlFor={id}>{label}</label><span className="input-with-action"><input id={id} className={`text-input ${mono ? "mono" : ""}`} value={value} placeholder={placeholder} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined} onChange={(event) => onChange(event.target.value)} />{action && onAction && <button type="button" className="input-action" aria-label={`${action} ${label.toLowerCase()}`} onClick={onAction}>{action}</button>}</span>{hint && <small className="field-hint" id={`${id}-hint`}>{hint}</small>}{error && <small className="field-error" id={`${id}-error`} aria-live="polite">{error}</small>}</div>;
}
/** A key field that stays hidden until the user asks to see it, so a pasted key can be checked. */
function SecretInput({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (value: string) => void; placeholder?: string }) {
  const [shown, setShown] = useState(false);
  return <span className="secret-input"><input id={id} className="text-input has-reveal" type={shown ? "text" : "password"} autoComplete="off" spellCheck={false} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} /><RevealToggle shown={shown} controls={id} label={shown ? "Hide key" : "Show key"} onToggle={() => setShown(!shown)} /></span>;
}
function PanelTitle({ title }: { title: string }) { return <h2 className="panel-title">{title}</h2>; }
function Status({ label, tone }: { label: string; tone: StatusTone }) { const symbol = tone === "pass" ? "check" : tone === "block" || tone === "review" ? "notice" : null; return <span className={`status status-${tone}`}>{symbol && <Icon name={symbol} />}{label}</span>; }
function ToggleRow({ icon, label, detail, checked, disabled = false, onChange }: { icon?: IconName; label: string; detail: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) { return <button type="button" className="toggle-row" role="switch" aria-checked={checked} aria-disabled={disabled || undefined} disabled={disabled} onClick={() => onChange(!checked)}>{icon && <Icon name={icon} size={32} className="row-icon" />}<span className="toggle-copy"><strong>{label}</strong><small>{detail}</small></span><span className={`toggle ${checked ? "on" : ""}`} aria-hidden="true"><i /></span></button>; }
/** The icon of an installed part, by what it is. */
function componentIcon(id: string): IconName {
  if (/subagent/.test(id)) return "users";
  if (/skill/.test(id)) return "skills";
  if (/guide|contract|integration/.test(id)) return "guide";
  if (/instructions|core\.agents|docs|readme/.test(id)) return "file";
  if (/wiki/.test(id)) return "book";
  if (/live/.test(id)) return "play";
  if (/mcp|agent_tools/.test(id)) return "plug";
  if (/sync|runtime|checks/.test(id)) return "refresh";
  if (/image|portrait|gfx/.test(id)) return "image";
  if (/chatgpt|package/.test(id)) return "archive";
  return "box";
}
function ChangeRow({ title, detail, value, status }: { title: string; detail: string; value?: string; status?: string }) { return <div className="change-row"><span className="change-icon"><Icon name="file" /></span><span><strong>{title}</strong><small>{detail}</small></span>{value && <span className="size">{value}</span>}{status && <Status label={status} tone={status === "Ready" ? "pass" : status === "Pending" ? "muted" : "review"} />}</div>; }
function CheckRow({ label, status, tone }: { label: string; status: string; tone: StatusTone }) { return <div className="check-row"><strong>{label}</strong><Status label={status} tone={tone} /></div>; }
function ActionTile({ title, detail, onClick, icon = "sparkle" }: { title: string; detail: string; onClick: () => void; icon?: "sparkle" | "refresh" | "wrench" | "parts" }) { return <button type="button" className="action-tile" onClick={onClick}><ChoiceIcon kind={icon} /><strong>{title}</strong><p>{detail}</p></button>; }
function DiffPane({ title, badge, text, tone }: { title: string; badge: string; text: string; tone: "plus" | "minus" | "neutral" }) {
  const titleId = `diff-${tone}-${title.toLowerCase()}`;
  return <section className="diff-pane" aria-labelledby={titleId}><h2 className="diff-title"><strong id={titleId}>{title}</strong><span>{badge}</span></h2><pre className={`diff-code ${tone}`} aria-label={`${title} code preview, ${badge}`}>{text}</pre></section>;
}
