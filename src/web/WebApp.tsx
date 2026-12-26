// The HOI4 Agentic Setup web edition. A dropped folder stays in this browser
// tab; the setup core runs as WebAssembly in a worker, downloads only the
// selected files from GitHub at one exact commit, verifies each against the
// manifest, and returns a ZIP for the user to unpack.

import { RevealToggle } from "../ui/RevealToggle";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { ChangeEvent, DragEvent, ReactNode, RefObject } from "react";
import { deriveGeneratedIdentity, HOI4_DESCRIPTOR_TAGS } from "../identity";
import { renderCoverPng, renderReferenceJpeg } from "../lib/images";
import { startCoreWorker } from "./core-client";
import type { CoreClient } from "./core-client";
import { answeredByName, BEST_FREE_LABEL, BEST_FREE_MODEL, freeModelHint, freeModelLabel, readFreeModels, readOpenRouterFreeModels, type FreeModelList } from "../freeModels";
import { BROWSER_PROVIDERS, draftDescription, isLoopbackEndpoint, MODEL_PATTERN, modelChoices, proposal, provenanceFor, routeFor, runAssistant, spokenName } from "./assistant";
import { estimateSemanticPlanningProgress, PlanningProgressCard } from "../ui/progress";
import { signInWithOpenRouter } from "./openrouter";
import DescriptionWand from "../DescriptionWand";
import { DISCORD, FREE_MODEL_NOTE, SCREEN_COPY, WELCOME_CHOICES } from "../ui/copy";
import { StartCards, TutorialCard, HomeCard } from "../ui/home";
import { ClientCheckboxCard, StepRail, stepSummary } from "../ui/layout";
import { clientInstallPage, mcpSupportNote } from "../ui/clients";
import type { CodingEnvironmentId } from "../types";
import { webForwardReach, webRail, webRailPages, webRailTargets, webStepPhase, sameInputs } from "./rail";
import { showStepStart, useWizardKeys } from "../ui/wizard-keys";
import type { WebStep } from "./rail";
import { Banner } from "../ui/Banner";
import { AccountEntry, GetHelp, useAccountSync, useMaybeAccountServices, useSupportState } from "../ui/accounts";
import { finishSocialReturn, setSocialNotice, takeSocialReturn } from "../accounts/social";
import { appendHistory } from "../accounts/continueProject";
import type { HistoryEvent } from "../accounts/continueProject";
import { EARLY_SETUP_ID, buildSupportState, earlySetupDraft, recordError } from "../accounts/supportState";
import type { SupportError } from "../accounts/supportState";
import { assistantPreferences, assistantToApply } from "../accounts/preferences";
import { CODING_CLIENT_CHOICES, COMPONENT_CHOICES, IMAGEGEN_BACKEND_CHOICES, PORTRAIT_CHOICES, WORKFLOW_CHOICES, accountListFor, tickedWithAccountList } from "../accounts/flowDefaults";
import { readChoice, readList } from "../accounts/setupDefaults";
import { AccountDefaultsProvider, FromAccount } from "../ui/accounts/FromAccount";
import { takeMailLink } from "./mail-links";
import type { ProjectDraft } from "../accounts/client";
import type { BannerAction } from "../ui/Banner";
import { describeStateMessage } from "../state-messages";
import type { StateMessage } from "../state-messages";
import { DESKTOP_ONLY_COMPONENTS } from "../ui/parity";
import { COMMUNITY_LINKS, CommunityIcon, CommunityRow, THIRD_PARTY_LICENSES_URL, tutorialVideoUrl } from "../ui/community";
import { ChaosXChatEmbed } from "../ui/chaosx/ChaosXChatEmbed";
import { HelpPage } from "../ui/HelpPage";
import { CopyDiagnosticsButton } from "../ui/CopyDiagnostics";
import packageInfo from "../../package.json";
import { DesktopAppLink, DesktopOnlyNote, DESKTOP_APP_URL } from "./parts/DesktopOnly";
import { SiteBar, webEmbedded } from "./parts/SiteBar";
import { SiteFooter } from "./parts/SiteFooter";

/** The HOI4 Factory website, which serves this page at app.hoi4factory.app. */
export const FACTORY_SITE_URL = "https://hoi4factory.app";
import { folderFromDrop, folderFromInput, readFileBytes } from "./folder";
import type { FolderSelection } from "./folder";
import { fetchRaw, MANIFEST_PATH, networkLog, onNetworkLog, recordRequest, resolveSource, SOURCE_NAME, SOURCE_OWNER } from "./github";
import type { NetworkRecord, ResolvedSource, SourceMode } from "./github";
import { availableImageProviders, defaultImageChoice, isLoopbackUrl, imageChoiceProblem, NO_LIVE_TESTING, NO_PORTRAITS, normalizeImageChoice, portraitProblem } from "./integrations";
import ContextPanel from "./parts/ContextPanel";
import type { ContextDocumentEntry, ContextImageEntry } from "./parts/ContextPanel";
import { nextSteps, nextStepsMarkdown } from "./next-steps";
import FindingsPanel from "./parts/FindingsPanel";
import MaintenancePanel from "./parts/MaintenancePanel";
import type { MaintenanceChoice } from "./parts/MaintenancePanel";
import DoneStep from "./steps/DoneStep";
import IntegrationsStep from "./steps/IntegrationsStep";
import { AGENT_SETTINGS_PATH, FaultReportsChoice, UsageNote } from "./parts/ProjectChoices";
import ReviewStep, { splitConflicts } from "./steps/ReviewStep";
import type { Analysis, AnalysisRequest, ApprovedEvidence, AssistantProvenance, Comparison, Decision, ExportEntry, ExportRequest, ImageChoice, LiveTestingChoice, Platform, PortraitChoice, ReadinessCheck, ScanSummary, SourcePreview } from "./protocol";
import { seededOptionalIds } from "./platform-defaults";
import { Icon } from "../ui/Icon";

type Step = WebStep;
/** Need a desktop installer or launcher: the 3D workflow runs Meshy through
 * the app, and Live Tools installs its MCP server. */
const DESKTOP_ONLY_IDS = new Set(Object.keys(DESKTOP_ONLY_COMPONENTS));
/** Chosen on the Integrations step, not as separate components. */
const HIDDEN_COMPONENT_PREFIXES = ["workflow.portraits", "imagegen.", "workflow.live_testing"];
/** Shown although another optional component depends on it. */
const ALWAYS_LISTED = new Set(["workflow.super_events"]);
const READ_BATCH_BYTES = 32 * 1024 * 1024;
const READ_CONCURRENCY = 24;
/** Bytes read at once, so a few large files never fill memory twice. */
const READ_GROUP_BYTES = 64 * 1024 * 1024;
const PROJECT_ID = /^[a-z][a-z0-9_]{1,63}$/;
/** The lock's rule for a script prefix or namespace. */
const IDENTIFIER = /^[a-z_][a-z0-9_]{0,63}$/;
const MAX_ATTACHMENTS = 12;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const EXISTING_PROJECT_BRIEF = "Review this existing HOI4 mod using only the approved scan evidence. Keep detected facts unchanged, infer conventions only from that evidence, and do not invent the mod's theme or content.";

interface Identity {
  displayName: string;
  projectId: string;
  description: string;
  author: string;
  primaryNamespace: string;
  scriptPrefix: string;
  descriptorTags: string[];
}

interface Progress {
  label: string;
  done: number;
  total: number;
}

function guessPlatform(): Platform {
  const agent = `${navigator.userAgent} ${(navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? ""}`.toLowerCase();
  // The user agent string names the system first; the platform hint only fills in.
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("windows")) return "windows";
  if (ua.includes("mac")) return "macos";
  if (ua.includes("linux") || ua.includes("x11")) return "linux";
  if (agent.includes("mac")) return "macos";
  if (agent.includes("linux") || agent.includes("x11")) return "linux";
  return "windows";
}

function detectedString(scan: ScanSummary | null, key: string): string | undefined {
  const value = scan?.detected.find((item) => item.key === key)?.value;
  return typeof value === "string" ? value : undefined;
}

function detectedList(scan: ScanSummary | null, key: string): string[] | undefined {
  const value = scan?.detected.find((item) => item.key === key)?.value;
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : undefined;
}

function saveBlob(bytes: ArrayBuffer | string, name: string, type = "application/zip"): void {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function toBase64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let text = "";
  for (let index = 0; index < view.length; index += 0x8000) {
    text += String.fromCharCode(...view.subarray(index, index + 0x8000));
  }
  return btoa(text);
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("The image could not be read."));
    reader.readAsDataURL(file);
  });
}

/** The Setup defaults this page's flow reads (src/accounts/flowDefaults.ts). Parts that only the desktop app can build are left out. */
function webSetupDefaults(preview: SourcePreview | null) {
  // The clients the loaded setup package offers, or every client Setup knows before one is loaded.
  const clients = preview ? preview.coding_environments.map((environment) => ({ id: environment.id, label: environment.display_name })) : CODING_CLIENT_CHOICES;
  return WEB_SETUP_DEFAULTS.map((field) => field.key === "coding_client" || field.key === "extra_clients" ? { ...field, options: clients } : field);
}
const WEB_SETUP_DEFAULTS = [
  { key: "coding_client" as const, options: CODING_CLIENT_CHOICES },
  { key: "extra_clients" as const, options: CODING_CLIENT_CHOICES, multiple: true },
  { key: "components" as const, options: COMPONENT_CHOICES, multiple: true },
  { key: "workflows" as const, options: WORKFLOW_CHOICES.filter((choice) => !DESKTOP_ONLY_IDS.has(choice.id)), multiple: true },
  { key: "imagegen_route" as const, options: IMAGEGEN_BACKEND_CHOICES },
  { key: "portraits_route" as const, options: PORTRAIT_CHOICES },
];

/** What the web edition can report: its version, the browser and the page address without any query. */
async function webDiagnostics(): Promise<string> {
  return [`HOI4 Agentic Setup web edition ${packageInfo.version}`, `Browser: ${navigator.userAgent}`, `Language: ${navigator.language}`, `Page: ${window.location.origin}${window.location.pathname}`].join("\n");
}

/** How many coding clients the list shows before 'Show more'. */
const CLIENTS_SHOWN_FIRST = 5;

export default function WebApp({ client: providedClient }: { client?: CoreClient }) {
  const clientRef = useRef<CoreClient | null>(providedClient ?? null);
  const client = useCallback((): CoreClient => {
    clientRef.current ??= startCoreWorker();
    return clientRef.current;
  }, []);
  useEffect(() => () => {
    if (!providedClient) clientRef.current?.terminate();
  }, [providedClient]);

  const [step, setStep] = useState<Step>("start");
  // The steps reached so far, each with the inputs it was reached with, so Back never strands the user (see webForwardReach).
  const [visited, setVisited] = useState<Partial<Record<Step, readonly unknown[]>>>({});
  const embedded = webEmbedded();
  const [accountOpenRequest, setAccountOpenRequest] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const [allClientsShown, setAllClientsShown] = useState(false);
  // A link from an account mail (?reset_token= or ?verify_token=), read once on load.
  const [mailLink] = useState(() => takeMailLink());
  const [mailNotice, setMailNotice] = useState<{ tone: "success" | "error"; heading: string; body?: string } | null>(null);
  const accountServices = useMaybeAccountServices();
  const verifying = useRef(false);
  useEffect(() => {
    if (mailLink?.kind !== "verify" || !accountServices || verifying.current) return;
    verifying.current = true;
    void accountServices.controller.client.verifyEmail(mailLink.token).then((result) => setMailNotice(result.ok
      ? { tone: "success", heading: "Email confirmed", body: "Your account's email address is confirmed." }
      : { tone: "error", heading: "The email could not be confirmed", body: result.error.message }));
  }, [mailLink, accountServices]);
  // The return of a Discord, Google or GitHub sign-in (?account_signin=…&handoff=…), read once on load and
  // removed from the address. It is redeemed once the account services are ready, then the account dialog opens.
  const [socialReturn] = useState(() => takeSocialReturn());
  const finishingSocial = useRef(false);
  useEffect(() => {
    if (!socialReturn || !accountServices || finishingSocial.current) return;
    finishingSocial.current = true;
    void finishSocialReturn(accountServices.controller, socialReturn).then((result) => {
      if (result.ok) void accountServices.sync.sync();
      else if (!result.cancelled) setSocialNotice(result.message);
      setAccountOpenRequest((count) => count + 1);
    });
  }, [socialReturn, accountServices]);
  const [kind, setKind] = useState<"new" | "existing" | null>(null);
  const [folder, setFolder] = useState<FolderSelection | null>(null);
  const [scan, setScan] = useState<ScanSummary | null>(null);
  const [busy, setBusy] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The error came from the step's main button, so Try again can repeat it.
  const [retryable, setRetryable] = useState(false);
  const mainButton = useRef(false);
  const [sourceMode, setSourceMode] = useState<SourceMode>("latest");
  const [sourceRef, setSourceRef] = useState("");
  const [source, setSource] = useState<ResolvedSource | null>(null);
  // The revision the worker opened, read synchronously when downloading.
  const resolvedSource = useRef<ResolvedSource | null>(null);
  const [preview, setPreview] = useState<SourcePreview | null>(null);
  const [platform, setPlatform] = useState<Platform>(guessPlatform);
  const [identity, setIdentity] = useState<Identity>({ displayName: "", projectId: "", description: "", author: "", primaryNamespace: "", scriptPrefix: "", descriptorTags: [] });
  const [edited, setEdited] = useState<Set<keyof Identity>>(new Set());
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  // The added image the thumbnail was made from, so its row can say so.
  const [thumbnailId, setThumbnailId] = useState<string | null>(null);
  const [assistantId, setAssistantId] = useState(BROWSER_PROVIDERS[0].id);
  // These choices are read by the account draft below, so they are declared first.
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [optional, setOptional] = useState<Set<string>>(new Set());
  const [primary, setPrimary] = useState("");
  const [additional, setAdditional] = useState<Set<string>>(new Set());
  const [imageChoice, setImageChoice] = useState<ImageChoice | null>(null);
  const [portrait, setPortrait] = useState<PortraitChoice>(NO_PORTRAITS);
  const [maintenance, setMaintenance] = useState<MaintenanceChoice | null>(null);
  // Accounts (D-403): only while signed in, the project being set up and the assistant choice follow the account.
  const accountDraft: ProjectDraft | null = PROJECT_ID.test(identity.projectId) && folder
    ? { id: identity.projectId, name: identity.displayName.trim() || identity.projectId, mod_folder: folder.name, git_remote: null, config: webAccountConfig(), preferences: {} }
    : null;
  // The choices the account remembers (no folder path, no key), the step reached and a short history of runs.
  function webAccountConfig(): Record<string, unknown> {
    return {
      primaryCodingEnvironment: primary,
      additionalCodingEnvironments: Array.from(additional),
      selectedComponents: Array.from(optional),
      workflows: { portraits: portrait.provider === "disabled" ? null : portrait.provider },
      integrations: { imageGeneration: imageChoice ? { primary: imageChoice.primary_provider, additional: imageChoice.additional_providers } : null },
      step,
      completed: step === "done" && !(kind === "existing" && maintenance === "remove"),
      history,
    };
  }
  const historyRecorded = useRef(false);
  useEffect(() => {
    if (step !== "done") { historyRecorded.current = false; return; }
    if (historyRecorded.current) return;
    historyRecorded.current = true;
    const event: HistoryEvent["event"] = maintenance === "update" ? "updated" : maintenance === "repair" ? "repaired" : "set_up";
    setHistory((current) => appendHistory(current, { event, at: new Date().toISOString(), app_version: packageInfo.version }));
  }, [step]);
  // The support state of the open project, scrubbed, for ChaosX Bot when the person allowed it. Same builder as the desktop app.
  const supportErrors = useRef<SupportError[]>([]);
  useEffect(() => { if (error) supportErrors.current = recordError(supportErrors.current, step, error); }, [error, step]);
  const STEP_ORDER: Step[] = ["start", "describe", "details", "components", "integrations", "review", "done"];
  useSupportState({
    projectId: accountDraft?.id ?? (error ? EARLY_SETUP_ID : undefined),
    key: JSON.stringify([step, error ?? "", Array.from(optional), primary, Array.from(additional)]),
    build: () => buildSupportState({
      edition: "web", appVersion: packageInfo.version, os: { family: "web" },
      goal: identity.description || brief,
      step, stepsDone: STEP_ORDER.slice(0, Math.max(0, STEP_ORDER.indexOf(step))),
      status: step === "done" ? "installed" : error ? "failed" : "in_progress",
      components: Array.from(optional).map((id) => ({ id, chosen: true })),
      clients: [primary, ...Array.from(additional)].filter(Boolean).map((id) => ({ id })),
      errors: supportErrors.current,
    }),
  });
  // The account's Setup defaults, and which of them this mod took. They apply once per new mod, and every screen stays changeable.
  const [accountPrefs, setAccountPrefs] = useState<Record<string, unknown>>({});
  const [accountKeys, setAccountKeys] = useState<string[]>([]);
  const noteApplied = (keys: string[]) => setAccountKeys((current) => Array.from(new Set([...current, ...keys])));
  const accountSync = useAccountSync({
    onRemote: (_projects, preferences) => setAccountPrefs((current) => JSON.stringify(current) === JSON.stringify(preferences) ? current : preferences),
    draft: accountDraft ?? (error ? earlySetupDraft() : null),
    removedProjectId: accountDraft ? EARLY_SETUP_ID : undefined,
    preferences: assistantPreferences(assistantId),
    // The account's assistant applies when this page offers it and the switch loses nothing typed or found.
    onRemotePreferences: (preferences) => {
      const safe = !apiKey.trim() && !signedIn && !signInAbort && !busy && !analysis && !provenance
        && assistantModel === assistantProvider.defaultModel && assistantEndpoint === assistantProvider.endpoint;
      const next = assistantToApply(preferences, assistantId, (id) => BROWSER_PROVIDERS.some((item) => item.id === id), safe);
      if (next) chooseAssistant(next);
    },
  });
  const assistantProvider = BROWSER_PROVIDERS.find((item) => item.id === assistantId) ?? BROWSER_PROVIDERS[0];
  const [assistantModel, setAssistantModel] = useState(BROWSER_PROVIDERS[0].defaultModel);
  const [assistantEffort, setAssistantEffort] = useState(BROWSER_PROVIDERS[0].defaultEffort);
  const [assistantEndpoint, setAssistantEndpoint] = useState(BROWSER_PROVIDERS[0].endpoint);
  // The key lives only in this component's memory and is never stored.
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  // The assistant's settings fold away while the free assistant is chosen, as on the desktop Home.
  const [assistantOpen, setAssistantOpen] = useState(false);
  // The relay's own list and OpenRouter's free models are read live, so no model name is fixed in the page.
  const [freeModels, setFreeModels] = useState<FreeModelList | null>(null);
  const [openRouterModels, setOpenRouterModels] = useState<string[]>([]);
  const { free: usesRelay, endpoint: relayEndpoint, id: providerId } = assistantProvider;
  useEffect(() => {
    // Nothing is contacted before the settings are opened.
    if (step !== "start" || !assistantOpen) return undefined;
    let active = true;
    if (usesRelay) void readFreeModels(relayEndpoint, recordRequest).then((list) => { if (active) setFreeModels(list); });
    if (providerId === "openrouter") void readOpenRouterFreeModels(recordRequest).then((models) => { if (active && models.length > 0) setOpenRouterModels(models); });
    return () => { active = false; };
  }, [step, assistantOpen, usesRelay, relayEndpoint, providerId]);
  // OpenRouter sign-in: a pending popup can be cancelled; the returned key is
  // kept like a typed one.
  const [signInAbort, setSignInAbort] = useState<AbortController | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  // The user typed the details after the assistant failed.
  const [byHand, setByHand] = useState(false);
  // The error on screen came from asking the setup assistant.
  const [assistantFailed, setAssistantFailed] = useState(false);
  // While the assistant is asked: since when, and the switch that drops the request.
  const [asking, setAsking] = useState<{ startedAt: number; abort: AbortController } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!asking) return undefined;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [asking]);
  // A cancelled task must not clear or fail the one started after it.
  const runSequence = useRef(0);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [provenance, setProvenance] = useState<AssistantProvenance | null>(null);
  const [suggested, setSuggested] = useState<Set<keyof Identity>>(new Set());
  const [evidencePreview, setEvidencePreview] = useState<ApprovedEvidence[] | null>(null);
  // Suggestions arrive after a long request; apply them against what the user
  // has typed by then, not when the request started.
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const editedRef = useRef(edited);
  editedRef.current = edited;
  const suggestedRef = useRef(suggested);
  suggestedRef.current = suggested;
  // A new mod's brief, kept apart from the description the assistant writes.
  const [brief, setBrief] = useState("");
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [documents, setDocuments] = useState<ContextDocumentEntry[]>([]);
  const [images, setImages] = useState<ContextImageEntry[]>([]);
  const [refused, setRefused] = useState<string[]>([]);
  const attachmentCounter = useRef(0);
  const [profileId, setProfileId] = useState<string>("");
  const [entries, setEntries] = useState<ExportEntry[] | null>(null);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [merged, setMerged] = useState<Record<string, string>>({});
  const [mergeErrors, setMergeErrors] = useState<Record<string, string>>({});
  const [basesReady, setBasesReady] = useState(false);
  const [readiness, setReadiness] = useState<ReadinessCheck[]>([]);
  const [savedZip, setSavedZip] = useState<{ name: string; size: number } | null>(null);
  const [layout, setLayout] = useState<"overlay" | "full_copy">("overlay");
  // "Report tool faults": ticked by default. Maintenance sends it only once the user changed it.
  const [reportToolFaults, setReportToolFaults] = useState(true);
  const [reportToolFaultsChanged, setReportToolFaultsChanged] = useState(false);
  const [network, setNetwork] = useState<NetworkRecord[]>(networkLog);
  const [dragging, setDragging] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const railRef = useRef<HTMLDivElement>(null);

  // On narrow screens the steps are one scrolling row; keep the current one in it.
  useEffect(() => {
    const list = railRef.current?.parentElement?.querySelector<HTMLElement>(".phase-list");
    const current = list?.querySelector<HTMLElement>("[aria-current=step]");
    if (list && current) list.scrollLeft = current.offsetLeft - list.offsetLeft - 8;
  }, [step]);
  const seededAnalysis = useRef<string | null>(null);

  useEffect(() => onNetworkLog(setNetwork), []);
  // Nothing is saved between visits (the key and the folder live in memory), so
  // a reload or a closed tab would silently discard work in progress.
  const workInProgress = step !== "done" && (scan !== null || analysis !== null || byHand || entries !== null || brief.trim() !== "");
  useEffect(() => {
    if (!workInProgress) return undefined;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [workInProgress]);
  // A new step starts at its top, with focus on its heading.
  useEffect(() => showStepStart(headingRef.current), [step]);
  // An error belongs to the step it happened on.
  useEffect(() => {
    setError(null);
    setAssistantFailed(false);
  }, [step]);

  const existingSetup = scan?.existing_setup?.valid ? scan.existing_setup : null;

  const run = useCallback(async (label: string, task: () => Promise<void>) => {
    // Read before the first await: the footer sets it only while its handler runs.
    const fromMainButton = mainButton.current;
    const mine = ++runSequence.current;
    setError(null);
    setAssistantFailed(false);
    setBusy({ label, done: 0, total: 0 });
    try {
      await task();
    } catch (cause) {
      if (mine !== runSequence.current) return;
      setError(cause instanceof Error ? cause.message : String(cause));
      setRetryable(fromMainButton);
    } finally {
      if (mine === runSequence.current) {
        setBusy(null);
        setAsking(null);
      }
    }
  }, []);

  /** Show an error that did not come from the setup assistant. */
  const showError = useCallback((cause: unknown) => {
    setAssistantFailed(false);
    setError(cause instanceof Error ? cause.message : String(cause));
  }, []);

  /** Resolve the source to an exact commit and read its manifest. */
  const loadSource = useCallback(async (mode: SourceMode = sourceMode, reference: string = sourceRef): Promise<SourcePreview> => {
    const resolved = await resolveSource(mode, reference);
    const manifest = await fetchRaw(resolved.revision, MANIFEST_PATH);
    const buffer = manifest.buffer.slice(manifest.byteOffset, manifest.byteOffset + manifest.byteLength) as ArrayBuffer;
    await client().call("openSource", { manifest: buffer, revision: resolved.revision, mode: resolved.mode, requestedRef: resolved.requestedRef }, [buffer]);
    const next = await client().call("preview", { platform });
    resolvedSource.current = resolved;
    setSource(resolved);
    setPreview(next);
    const defaultProfile = next.profiles.find((profile) => profile.default) ?? next.profiles[0];
    setProfileId((current) => current || defaultProfile?.id || "");
    const defaultClient = next.coding_environments.find((environment) => environment.default_primary) ?? next.coding_environments[0];
    setPrimary((current) => (current && next.coding_environments.some((environment) => environment.id === current) ? current : defaultClient?.id ?? ""));
    setImageChoice((current) => current ?? defaultImageChoice(next));
    return next;
  }, [client, platform, sourceMode, sourceRef]);

  const resetAnalysis = () => {
    setAnalysis(null);
    setProvenance(null);
    setSuggested(new Set());
  };

  const importFolder = useCallback((selection: FolderSelection) => run("Reading the folder", async () => {
    if (selection.files.length === 0) throw new Error("The folder is empty.");
    await client().call("reset", {});
    let batch: Array<{ path: string; buffer: ArrayBuffer }> = [];
    let batchBytes = 0;
    let read = 0;
    const flush = async () => {
      if (batch.length === 0) return;
      await client().call("addFiles", { files: batch }, batch.map((file) => file.buffer));
      batch = [];
      batchBytes = 0;
    };
    // Files are read several at a time: one by one, a folder of tens of
    // thousands of small files spent minutes waiting on the browser.
    const readOne = async (entry: FolderSelection["files"][number]): Promise<ArrayBuffer> => {
      try {
        return await readFileBytes(entry.file);
      } catch (cause) {
        // The browser's own message names no file; a locked, protected, or
        // too-long Windows path is the usual reason.
        const reason = cause instanceof Error ? cause.message : String(cause);
        throw new Error(`${entry.path} could not be read (${reason}) Close any program that uses it, check its permissions, and on Windows move the mod closer to the drive root if its path is very long. Then choose the folder again.`);
      }
    };
    for (let index = 0; index < selection.files.length;) {
      const group: FolderSelection["files"] = [];
      let groupBytes = 0;
      while (index < selection.files.length && group.length < READ_CONCURRENCY && (group.length === 0 || groupBytes + selection.files[index].size <= READ_GROUP_BYTES)) {
        groupBytes += selection.files[index].size;
        group.push(selection.files[index]);
        index += 1;
      }
      const buffers = await Promise.all(group.map(readOne));
      buffers.forEach((buffer, position) => {
        batch.push({ path: group[position].path, buffer });
        batchBytes += buffer.byteLength;
      });
      read += group.length;
      if (batchBytes >= READ_BATCH_BYTES) await flush();
      setBusy({ label: "Reading the folder", done: read, total: selection.files.length });
    }    await flush();
    setBusy({ label: "Scanning", done: 0, total: 0 });
    const result = await client().call("scan", {});
    setFolder(selection);
    setScan(result);
    setKind("existing");
    const name = detectedString(result, "display_name") ?? result.descriptor?.name ?? selection.name;
    const defaults = deriveGeneratedIdentity(name, "");
    const namespace = detectedString(result, "primary_namespace") ?? defaults.primaryNamespace;
    setIdentity({
      displayName: name,
      projectId: PROJECT_ID.test(selection.name) ? selection.name : defaults.projectId,
      description: "",
      author: "",
      primaryNamespace: namespace,
      scriptPrefix: detectedString(result, "script_prefix") ?? namespace,
      descriptorTags: detectedList(result, "descriptor_tags") ?? defaults.descriptorTags,
    });
    setEdited(new Set());
    setByHand(false);
    setExcluded(new Set());
    setMaintenance(result.existing_setup?.valid ? (result.existing_setup.desktop_only ? "remove" : "update") : null);
    resetAnalysis();
    // Continue on this computer: the folder was scanned like any imported mod. The synced choices are pre-selections only, and a setup the folder already records wins.
    const continuing = continueRef.current;
    if (continuing) {
      continueRef.current = null;
      setMailNotice(null);
      if (!result.existing_setup?.valid) {
        const config = continuing.config;
        const names = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
        setIdentity((current) => ({ ...current, displayName: continuing.name || current.displayName, projectId: PROJECT_ID.test(continuing.id) ? continuing.id : current.projectId }));
        if (typeof config.primaryCodingEnvironment === "string") setPrimary(config.primaryCodingEnvironment);
        setAdditional(new Set(names(config.additionalCodingEnvironments)));
        setOptional(new Set(names(config.selectedComponents)));
        const image = (config.integrations as { imageGeneration?: { primary?: string; additional?: string[] } | null } | undefined)?.imageGeneration;
        if (image?.primary) setImageChoice({ primary_provider: image.primary, additional_providers: image.additional ?? [], route_settings: {} });
      }
    }
  }), [client, run]);

  const onDrop = useCallback(async (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragging(false);
    try {
      importFolder(await folderFromDrop(event.dataTransfer.items));
    } catch (cause) {
      showError(cause);
    }
  }, [importFolder, showError]);

  const onPick = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    try {
      importFolder(folderFromInput(files));
    } catch (cause) {
      showError(cause);
    }
    event.target.value = "";
  }, [importFolder, showError]);

  // Continue on this computer: asks for this computer's folder, which then goes through the same scan as Import existing mod.
  const continueRef = useRef<ProjectDraft | null>(null);
  const continueOnThisComputer = (project: ProjectDraft) => {
    continueRef.current = project;
    setStep("start");
    setError(null);
    setMailNotice({ tone: "success", heading: `Continuing ${project.name || project.id}`, body: `Choose or drop this computer's folder for the mod${project.git_remote ? ` (clone it from its remote first if it is not here yet)` : ""}. Setup reads the files and shows every change before anything is written. Your earlier choices are only suggestions.` });
  };
  const chooseKind = (mode: "new" | "existing") => {
    if (kind === mode) return;
    setVisited({});
    setKind(mode);
    setFolder(null);
    setScan(null);
    setMaintenance(null);
    setIdentity({ displayName: "", projectId: "", description: "", author: "", primaryNamespace: "", scriptPrefix: "", descriptorTags: [] });
    setEdited(new Set());
    setBrief("");
    setByHand(false);
    setAssistantFailed(false);
    resetAnalysis();
  };

  /** Begin another mod: everything about the last one is cleared; the
   * assistant choice, key, and source stay so they need not be entered again. */
  const startOver = () => {
    setVisited({});
    setStep("start");
    setError(null);
    setKind(null);
    setFolder(null);
    setScan(null);
    setMaintenance(null);
    setIdentity({ displayName: "", projectId: "", description: "", author: "", primaryNamespace: "", scriptPrefix: "", descriptorTags: [] });
    setEdited(new Set());
    setBrief("");
    setByHand(false);
    setAssistantFailed(false);
    resetAnalysis();
    setEvidencePreview(null);
    setExcluded(new Set());
    setDocuments([]);
    setImages([]);
    setRefused([]);
    setThumbnail(null);
    setThumbnailId(null);
    setOptional(new Set());
    setAdditional(new Set());
    setImageChoice(null);
    setPortrait(NO_PORTRAITS);
    setAccountKeys([]);
    setEntries(null);
    setDecisions({});
    setComparison(null);
    setMerged({});
    setMergeErrors({});
    setBasesReady(false);
    setReadiness([]);
    seededAnalysis.current = null;
  };

  const updateIdentity = (key: keyof Identity, value: string | string[]) => {
    setEdited((current) => new Set(current).add(key));
    setSuggested((current) => {
      const next = new Set(current);
      next.delete(key);
      return next;
    });
    setIdentity((current) => {
      const next = { ...current, [key]: value } as Identity;
      if (kind === "new" && key === "displayName") {
        const defaults = deriveGeneratedIdentity(value as string, current.description);
        if (!edited.has("projectId")) next.projectId = defaults.projectId;
        if (!edited.has("primaryNamespace")) next.primaryNamespace = defaults.primaryNamespace;
        if (!edited.has("scriptPrefix")) next.scriptPrefix = defaults.scriptPrefix;
        if (!edited.has("descriptorTags")) next.descriptorTags = defaults.descriptorTags;
      }
      return next;
    });
  };

  const chooseThumbnail = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      setThumbnail(await renderCoverPng(await readDataUrl(file), 512));
      setThumbnailId(null);
    } catch (cause) {
      showError(cause);
    }
  };

  const addDocuments = (files: File[]) => run("Reading documents", async () => {
    const added: ContextDocumentEntry[] = [];
    const problems: string[] = [];
    for (const file of files) {
      if (documents.length + added.length >= MAX_ATTACHMENTS) {
        problems.push(`${file.name}: at most ${MAX_ATTACHMENTS} documents can be added`);
        continue;
      }
      try {
        const buffer = await readFileBytes(file);
        attachmentCounter.current += 1;
        const document = await client().call("contextDocument", { number: attachmentCounter.current, name: file.name, buffer: buffer.slice(0) }, []);
        added.push({ document, data: toBase64(buffer), include: true, keepCopy: false });
      } catch (cause) {
        problems.push(`${file.name}: ${cause instanceof Error ? cause.message : String(cause)}`);
      }
    }
    setDocuments((current) => [...current, ...added]);
    setRefused(problems);
    resetAnalysis();
  });

  const addImages = (files: File[]) => run("Reading images", async () => {
    const added: ContextImageEntry[] = [];
    const problems: string[] = [];
    for (const file of files) {
      if (images.length + added.length >= MAX_ATTACHMENTS) {
        problems.push(`${file.name}: at most ${MAX_ATTACHMENTS} images can be added`);
        continue;
      }
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > MAX_IMAGE_BYTES) {
        problems.push(`${file.name}: only PNG, JPEG, or WebP images up to 12 MB can be added`);
        continue;
      }
      try {
        const dataUrl = await readDataUrl(file);
        let reference: string | null = null;
        try {
          reference = await renderReferenceJpeg(dataUrl, 1600, 1024 * 1024);
        } catch {
          reference = null;
        }
        attachmentCounter.current += 1;
        added.push({ id: `img-${attachmentCounter.current}`, name: file.name, dataUrl, reference, keep: false });
      } catch (cause) {
        problems.push(`${file.name}: ${cause instanceof Error ? cause.message : String(cause)}`);
      }
    }
    setImages((current) => [...current, ...added]);
    setRefused(problems);
  });

  const takeThumbnail = (image: ContextImageEntry) => run("Making the thumbnail", async () => {
    setThumbnail(await renderCoverPng(image.dataUrl, 512));
    setThumbnailId(image.id);
  });

  // The assistant that filled in the details, as a sentence names it.
  const provenanceProvider = provenance ? BROWSER_PROVIDERS.find((item) => item.id === provenance.provider) : undefined;
  const assistantName = provenance ? provenanceProvider ? spokenName(provenanceProvider) : provenance.provider : "";
  const answeredBy = provenance?.answeredBy ? ` (${answeredByName(provenance.answeredBy)})` : "";
  // An existing mod's folder name is its ID when it is a valid one.
  const folderDecidesId = kind === "existing" && folder !== null && PROJECT_ID.test(folder.name);
  const badge = (key: keyof Identity, detectedKey?: string): string | undefined => {
    if (key === "projectId" && folderDecidesId && !edited.has(key)) return "Detected";
    if (kind === "existing" && detectedKey && !edited.has(key) && detectedString(scan, detectedKey) !== undefined) return "Detected";
    if (suggested.has(key)) return "Suggested";
    return undefined;
  };

  const identityProblem = useMemo(() => {
    if (!identity.displayName.trim()) return "Enter the mod name.";
    if (!PROJECT_ID.test(identity.projectId)) return "The mod ID must start with a lowercase letter and use only lowercase letters, digits, and underscores.";
    if (identity.scriptPrefix.trim() && !IDENTIFIER.test(identity.scriptPrefix.trim())) return "The script prefix must use lowercase letters, digits, and underscores, starting with a letter or underscore.";
    if (identity.primaryNamespace.trim() && !IDENTIFIER.test(identity.primaryNamespace.trim())) return "The event namespace must use lowercase letters, digits, and underscores, starting with a letter or underscore.";
    return null;
  }, [identity]);

  const chooseAssistant = (id: string) => {
    const next = BROWSER_PROVIDERS.find((item) => item.id === id) ?? BROWSER_PROVIDERS[0];
    setAssistantId(next.id);
    setAssistantModel(next.defaultModel);
    setAssistantEffort(next.defaultEffort);
    setAssistantEndpoint(next.endpoint);
    setApiKey("");
    signInAbort?.abort();
    setSignedIn(false);
    setSignInError(null);
    resetAnalysis();
  };
  const signIn = async () => {
    const controller = new AbortController();
    setSignInAbort(controller);
    setSignInError(null);
    try {
      const key = await signInWithOpenRouter(client(), controller.signal);
      if (controller.signal.aborted) return;
      setApiKey(key);
      setSignedIn(true);
      resetAnalysis();
    } catch (error) {
      if (!controller.signal.aborted) setSignInError(error instanceof Error ? error.message : String(error));
    } finally {
      setSignInAbort((current) => current === controller ? null : current);
    }
  };
  // The long name is for the choice itself. Sentences use the short one.
  const assistantLabel = assistantProvider.label.replace(/ API key$/, "");
  const assistantSpoken = spokenName(assistantProvider);
  const assistantProblem = assistantProvider.free
    ? null
    : assistantProvider.local
    ? !isLoopbackEndpoint(assistantEndpoint.trim()) ? "Enter the local model's address on this computer." : !MODEL_PATTERN.test(assistantModel.trim()) ? "Enter the local model's ID." : null
    : !apiKey.trim() ? (assistantProvider.signIn ? `Sign in with ${assistantLabel} or enter an API key.` : `Enter your ${assistantLabel} API key.`) : !MODEL_PATTERN.test(assistantModel.trim()) ? "Enter a model ID without spaces." : null;
  /** The magic wand on the describe step. */
  const draftBrief = async (note: string): Promise<{ value: string | null; error?: string }> => {
    if (assistantProblem) return { value: null, error: assistantProblem };
    try {
      const route = routeFor(assistantProvider, assistantModel.trim(), assistantEffort, assistantProvider.local ? assistantEndpoint.trim() : assistantProvider.endpoint);
      return { value: await draftDescription(client(), route, apiKey, note) };
    } catch (error) {
      return { value: null, error: error instanceof Error ? error.message : String(error) };
    }
  };
  const usesAssistant = !(kind === "existing" && existingSetup && maintenance);
  // A source version other than the latest needs its commit or release named.
  const sourceProblem = sourceMode !== "latest" && !sourceRef.trim() && (usesAssistant || maintenance === "update")
    ? sourceMode === "pinned_commit" ? "Enter the commit ID under Setup source, or choose the latest version." : "Enter the release tag under Setup source, or choose the latest version."
    : null;
  const startProblem = kind === null ? "Choose a new mod or an existing mod folder." : kind === "existing" && !scan ? "Choose the mod folder." : usesAssistant ? assistantProblem ?? sourceProblem : sourceProblem;
  const briefProblem = !identity.displayName.trim() ? "Enter the mod name." : !brief.trim() ? "Describe the mod in a sentence or two." : null;

  const contextEvidence = (): ApprovedEvidence[] => documents.filter((entry) => entry.include).map(({ document }) => ({
    reference: document.reference,
    path: document.evidence_path,
    excerpt: document.excerpt,
    excerpt_sha256: document.excerpt_sha256,
    confidence: null,
  }));

  /** Ask the assistant for every value, then show them for review. */
  const analyze = () => run(`Asking ${assistantSpoken}`, async () => {
    const abort = new AbortController();
    setAsking({ startedAt: Date.now(), abort });
    if (!preview) await loadSource();
    const registry = await client().call("registry", {});
    const scanEvidence = kind === "existing" ? await client().call("evidence", { excluded: [...excluded] }) : [];
    if (kind === "existing") setEvidencePreview(scanEvidence);
    const name = identity.displayName.trim();
    const request: AnalysisRequest = {
      mode: kind === "existing" ? "existing_project_semantics" : "new_project_identity",
      brief: kind === "existing" ? EXISTING_PROJECT_BRIEF : brief.trim(),
      evidence: [...scanEvidence, ...contextEvidence()],
      constraints: {
        project_id_pattern: "^[a-z][a-z0-9_]{1,63}$",
        source: { mode: sourceMode, selected_ref: sourceMode === "latest" ? undefined : sourceRef.trim() },
        component_registry: registry,
        ...(kind === "new" && name ? { requested_mod_name: name } : {}),
      },
    };
    if (kind === "existing" && request.evidence.length === 0) throw new Error(`Include at least one scan finding or document for ${assistantSpoken} to read.`);
    const route = routeFor(assistantProvider, assistantModel.trim(), assistantEffort, assistantProvider.local ? assistantEndpoint.trim() : assistantProvider.endpoint);
    if (abort.signal.aborted) return;
    let answeredBy: string | null = null;
    const result = await runAssistant(client(), route, apiKey, request, abort.signal, (model) => { answeredBy = model; }).catch((cause: unknown) => {
      if (!abort.signal.aborted) setAssistantFailed(true);
      throw cause;
    });
    if (abort.signal.aborted) return;
    const text = (key: string) => {
      const value = proposal(result, key);
      return typeof value === "string" ? value : undefined;
    };
    const tags = proposal(result, "descriptor_tags");
    const values: Partial<Record<keyof Identity, string | string[]>> = {
      displayName: text("display_name"),
      projectId: text("project_id"),
      primaryNamespace: text("primary_namespace"),
      scriptPrefix: text("script_prefix"),
      description: text("project_description"),
      descriptorTags: Array.isArray(tags) ? tags.filter((tag): tag is string => typeof tag === "string" && (HOI4_DESCRIPTOR_TAGS as readonly string[]).includes(tag)) : undefined,
    };
    // A value the user typed, or one the project files decide, always wins
    // over a suggestion; an earlier suggestion is refreshed.
    const detectedKeys = new Set<keyof Identity>(kind === "existing" ? ([
      ["displayName", "display_name"],
      ["primaryNamespace", "primary_namespace"],
      ["scriptPrefix", "script_prefix"],
      ["descriptorTags", "descriptor_tags"],
    ] as Array<[keyof Identity, string]>).filter(([, key]) => scan?.detected.some((item) => item.key === key)).map(([field]) => field) : []);
    if (folderDecidesId) detectedKeys.add("projectId");
    const applied = new Set<keyof Identity>();
    const next = { ...identityRef.current };
    for (const [key, value] of Object.entries(values) as Array<[keyof Identity, string | string[] | undefined]>) {
      const userEdited = editedRef.current.has(key) && !suggestedRef.current.has(key);
      if (value === undefined || userEdited || detectedKeys.has(key)) continue;
      (next as Record<keyof Identity, string | string[]>)[key] = value;
      applied.add(key);
    }
    setIdentity(next);
    setSuggested(applied);
    setEdited((current) => new Set([...current, ...applied]));
    setAnalysis(result);
    setProvenance(provenanceFor(route, answeredBy));
    setByHand(false);
    setStep("details");
  });

  /** After the assistant failed: the user types the details on the next step. Details
   * an assistant already filled in stay, with their provenance. */
  const fillInMyself = () => {
    setError(null);
    setAssistantFailed(false);
    if (!(analysis && provenance)) {
      setByHand(true);
      if (kind === "new" && !identity.description.trim() && brief.trim()) updateIdentity("description", brief.trim());
    }
    setStep("details");
  };
  const canFillInMyself = usesAssistant && (kind === "new" || (kind === "existing" && scan !== null));

  /** Stop waiting for the assistant. Everything typed stays as it is. */
  const cancelAsking = () => {
    asking?.abort.abort();
    runSequence.current += 1;
    setAsking(null);
    setBusy(null);
  };
  const askedSeconds = asking ? Math.max(0, Math.floor((now - asking.startedAt) / 1_000)) : 0;
  const askingLine = askedSeconds >= 60
    ? assistantProvider.free ? "Still working, the free model is busy." : `Still working. ${capitalize(assistantSpoken)} has not answered yet.`
    : `${askedSeconds >= 20 ? "Still working." : `Asking ${assistantSpoken}.`} ${assistantProvider.free ? "This usually takes less than a minute." : "This can take a minute or two."}`;

  /** The route the setup records when the user filled in the details. */
  const chosenRouteProvenance = (): AssistantProvenance => {
    try {
      return provenanceFor(routeFor(assistantProvider, assistantModel.trim(), assistantEffort, assistantProvider.local ? assistantEndpoint.trim() : assistantProvider.endpoint));
    } catch {
      // An unfinished choice, such as a local server with no model yet.
      const fallback = BROWSER_PROVIDERS[0];
      return provenanceFor(routeFor(fallback, fallback.defaultModel, fallback.defaultEffort, fallback.endpoint));
    }
  };

  const profileFor = (current: SourcePreview, components: string[]) =>
    // The richest profile whose components the setup has, else the default.
    [...current.profiles].sort((left, right) => right.components.length - left.components.length).find((profile) => profile.components.every((id) => components.includes(id)))
    ?? current.profiles.find((profile) => profile.default) ?? current.profiles[0];

  /** Start a maintenance run with the setup's recorded choices. */
  const startMaintenance = (choice: MaintenanceChoice) => run(choice === "remove" ? "Listing the setup files" : "Reading the setup source", async () => {
    if (!existingSetup) throw new Error("This folder has no setup to maintain.");
    if (choice === "remove") {
      const result = await client().call("exportRemoval", { layout });
      setEntries(result);
      setDecisions({});
      setReadiness(await client().call("readiness", {}));
      setStep("review");
      return;
    }
    const revision = existingSetup.source?.revision ?? "";
    // Update follows the chosen source; repair and change keep the installed revision.
    const current = choice === "update" ? await loadSource() : await loadSource("pinned_commit", revision);
    const installed = existingSetup.components ?? [];
    const profile = profileFor(current, installed);
    setProfileId(profile?.id ?? "");
    setOptional(new Set(optionalComponentsFor(current, profile).map((component) => component.id).filter((id) => installed.includes(id))));
    const clients = current.coding_environments.map((environment) => environment.id);
    const recordedPrimary = existingSetup.primary_coding_environment ?? "";
    const primaryId = clients.includes(recordedPrimary) ? recordedPrimary : current.coding_environments.find((environment) => environment.default_primary)?.id ?? clients[0] ?? "";
    const additionalIds = (existingSetup.additional_coding_environments ?? []).filter((id) => clients.includes(id) && id !== primaryId);
    setPrimary(primaryId);
    setAdditional(new Set(additionalIds));
    setImageChoice(existingSetup.image_generation ? { primary_provider: existingSetup.image_generation.primary_provider, additional_providers: existingSetup.image_generation.additional_providers ?? [], route_settings: existingSetup.image_generation.route_settings ?? {} } : defaultImageChoice(current));
    const recordedPortrait = existingSetup.portrait_pipeline;
    const retiredPortrait = recordedPortrait?.provider === "cloud" || recordedPortrait?.portraits_kept_from_retired_cloud === true;
    const portraitChoice: PortraitChoice = retiredPortrait ? { provider: "disabled", portraitsKeptFromRetiredCloud: true } : recordedPortrait?.enabled ? { provider: recordedPortrait.provider as PortraitChoice["provider"], preferredWorkflow: recordedPortrait.preferred_workflow, localComfyuiRoot: recordedPortrait.local_comfyui_root, localServerUrl: recordedPortrait.local_server_url, runpodUrl: recordedPortrait.runpod_url, runpodWorkspace: recordedPortrait.runpod_workspace } : NO_PORTRAITS;
    setPortrait(portraitChoice);
    // HOI4 Live Tools installs a server, which only the desktop app does, so
    // no live testing choice is carried into a web plan. That also covers a
    // project written by an earlier release that recorded an option which no
    // longer exists.
    if (choice === "repair") {
      await prepareWith(current, {
        profileComponents: profile?.components ?? [],
        optionalIds: optionalComponentsFor(current, profile).map((component) => component.id).filter((id) => installed.includes(id)),
        primaryId,
        additionalIds,
        image: existingSetup.image_generation ? { primary_provider: existingSetup.image_generation.primary_provider, additional_providers: existingSetup.image_generation.additional_providers ?? [], route_settings: existingSetup.image_generation.route_settings ?? {} } : defaultImageChoice(current),
        portraitChoice,
        liveChoice: NO_LIVE_TESTING,
        mode: "repair",
      });
      return;
    }
    setStep("components");
  });

  const goToComponents = () => run("Reading the setup source", async () => {
    if (!byHand && (!analysis || !provenance)) throw new Error(`Ask ${assistantSpoken} for the project details first.`);
    const current = preview ?? await loadSource();
    // The assistant's recommendations are preselected once per analysis;
    // later changes are the user's.
    const seedKey = analysis?.analysis_id ?? "by-hand";
    if (seededAnalysis.current !== seedKey) {
      seededAnalysis.current = seedKey;
      const recommendedIds = new Set((analysis?.component_recommendations ?? []).filter((item) => item.recommendation !== "not_recommended").map((item) => item.component_id));
      const currentProfile = current.profiles.find((item) => item.id === profileId) ?? current.profiles.find((item) => item.default) ?? current.profiles[0];
      const listed = optionalComponentsFor(current, currentProfile);
      let ticked = [...seededOptionalIds(listed, recommendedIds, DESKTOP_ONLY_IDS, platform)];
      // A new mod starts from the account's components and workflows, for the parts this page can build.
      if (kind === "new") {
        const usable = listed.map((component) => component.id).filter((id) => !DESKTOP_ONLY_IDS.has(id));
        const parts: Array<["components" | "workflows", string[]]> = [["components", usable.filter((id) => !id.startsWith("workflow."))], ["workflows", usable.filter((id) => id.startsWith("workflow."))]];
        const used: string[] = [];
        for (const [key, universe] of parts) {
          const wanted = accountListFor(accountPrefs, key, universe);
          if (wanted) { ticked = tickedWithAccountList(ticked, universe, wanted) ?? ticked; used.push(key); }
        }
        noteApplied(used);
      }
      setOptional(new Set(ticked));
    }
    setStep("components");
  });

  /** Tick or untick a coding client. One always stays ticked; the main one moves to the next ticked client. */
  const toggleClient = (id: string, checked: boolean) => {
    const ticked = [primary, ...additional].filter(Boolean);
    if (checked) {
      if (!primary) setPrimary(id);
      else setAdditional((current) => new Set(current).add(id));
      return;
    }
    const remaining = ticked.filter((candidate) => candidate !== id);
    if (remaining.length === 0) return;
    const nextPrimary = id === primary ? remaining[0] : primary;
    setPrimary(nextPrimary);
    setAdditional(new Set(remaining.filter((candidate) => candidate !== nextPrimary)));
  };
  const chooseMain = (id: string) => {
    const ticked = [primary, ...additional].filter(Boolean);
    setPrimary(id);
    setAdditional(new Set(ticked.filter((candidate) => candidate !== id)));
  };

  const changePlatform = (next: Platform) => run("Checking clients for this computer", async () => {
    setPlatform(next);
    const updated = await client().call("preview", { platform: next });
    setPreview(updated);
    const available = new Set(updated.coding_environments.map((environment) => environment.id));
    if (!available.has(primary)) setPrimary(updated.coding_environments.find((environment) => environment.default_primary)?.id ?? updated.coding_environments[0]?.id ?? "");
    setAdditional((current) => new Set([...current].filter((id) => available.has(id))));
  });

  const profile = preview?.profiles.find((item) => item.id === profileId);
  const optionalComponents = useMemo(() => optionalComponentsFor(preview, profile), [preview, profile]);
  const clients = useMemo(() => [primary, ...additional].filter(Boolean), [primary, additional]);
  const imageProviders = useMemo(() => availableImageProviders(preview, clients, primary), [preview, clients, primary]);
  const effectiveImage = useMemo(() => normalizeImageChoice(imageChoice ?? defaultImageChoice(preview), imageProviders), [imageChoice, imageProviders, preview]);
  const portraitsAvailable = Boolean(preview?.components.some((component) => component.id === "workflow.portraits.core"));
  const liveProviders = preview?.live_testing?.providers ?? [];
  // Until the source is read the step list assumes the Integrations step, so the
  // list does not grow by one while the user moves through it.
  // A new mod starts from the account's coding clients, picture service and portrait route, once each.
  useEffect(() => {
    if (!preview || kind !== "new") return;
    const offered = preview.coding_environments.map((environment) => environment.id);
    const main = accountKeys.includes("coding_client") ? null : readChoice(accountPrefs, "coding_client", offered);
    const extra = accountKeys.includes("extra_clients") ? null : readList(accountPrefs, "extra_clients", offered);
    if (!main && !extra) return;
    const nextPrimary = main ?? primary;
    setPrimary(nextPrimary);
    setAdditional(new Set((extra ?? [...additional]).filter((id) => id !== nextPrimary)));
    noteApplied([...(main ? ["coding_client"] : []), ...(extra ? ["extra_clients"] : [])]);
  }, [preview, kind, accountPrefs, accountKeys]);
  useEffect(() => {
    if (!preview || kind !== "new" || accountKeys.includes("imagegen_route")) return;
    const row = preview.image_generation?.providers.find((provider) => provider.route_kind === "release_binary");
    const wanted = row ? readChoice(accountPrefs, "imagegen_route", (row.backends ?? []).map((backend) => backend.id)) : null;
    if (!row || !wanted) return;
    const base = imageChoice ?? defaultImageChoice(preview);
    setImageChoice({ ...base, route_settings: { ...base.route_settings, [row.id]: { ...base.route_settings[row.id], backend: wanted } } });
    noteApplied(["imagegen_route"]);
  }, [preview, kind, accountPrefs, accountKeys]);
  useEffect(() => {
    if (!preview || kind !== "new" || accountKeys.includes("portraits_route") || !portraitsAvailable) return;
    const wanted = readChoice(accountPrefs, "portraits_route", ["disabled", "local", "runpod"]) as PortraitChoice["provider"] | null;
    if (!wanted) return;
    setPortrait((current) => ({ ...current, provider: wanted, portraitsKeptFromRetiredCloud: false }));
    noteApplied(["portraits_route"]);
  }, [preview, kind, accountPrefs, accountKeys, portraitsAvailable]);
  const imageRow = imageProviders.find((provider) => provider.route_kind === "release_binary");
  const imageBackend = imageRow && effectiveImage.primary_provider === imageRow.id ? effectiveImage.route_settings[imageRow.id]?.backend ?? imageRow.backends?.find((backend) => backend.default)?.id : undefined;
  const hasIntegrations = preview ? imageProviders.length > 0 || portraitsAvailable || liveProviders.some((provider) => provider.id === "hoi4_live_tools") : true;
  const integrationsProblem = portraitProblem(portrait) ?? imageChoiceProblem(effectiveImage, imageProviders);

  const conventionSuggestions = useMemo(() => {
    if (!analysis) return [] as Array<[string, string]>;
    const labels: Array<[string, string]> = [["agents_profile", "Project instructions"], ["localisation_convention", "Localisation"], ["documentation_convention", "Documentation"], ["folder_profile", "Starter folders"]];
    return labels.flatMap(([key, label]) => {
      const value = proposal(analysis, key);
      const text = Array.isArray(value) ? value.join(", ") : typeof value === "string" ? value : "";
      return text ? [[label, text] as [string, string]] : [];
    });
  }, [analysis]);

  const recommended = useMemo(() => new Set((analysis?.component_recommendations ?? []).filter((item) => item.recommendation !== "not_recommended").map((item) => item.component_id)), [analysis]);

  interface Plan {
    profileComponents: string[];
    optionalIds: string[];
    primaryId: string;
    additionalIds: string[];
    image: ImageChoice;
    portraitChoice: PortraitChoice;
    liveChoice: LiveTestingChoice;
    mode: "setup" | MaintenanceChoice;
  }

  /** Select, download and verify, adapt, and compare: the reviewed result. */
  const prepareWith = async (current: SourcePreview, plan: Plan) => {
    const selected = [...plan.profileComponents, ...plan.optionalIds].filter((id) => !DESKTOP_ONLY_IDS.has(id));
    const hasImageCatalog = Boolean(current.image_generation);
    const selection = await client().call("select", {
      request: {
        selectedComponents: selected,
        primaryCodingEnvironment: plan.primaryId,
        additionalCodingEnvironments: plan.additionalIds,
        platform,
        ...(hasImageCatalog ? { imageGeneration: plan.image } : {}),
        liveTesting: plan.liveChoice,
        portrait: plan.portraitChoice,
      },
    });
    const stop = client().onProgress((done, total) => setBusy({ label: "Downloading verified files", done, total }));
    try {
      setBusy({ label: "Downloading verified files", done: 0, total: new Set(selection.files.map((file) => file.source_path)).size });
      const expected = Object.fromEntries(selection.files.filter((file) => file.expected_sha256).map((file) => [file.source_path, file.expected_sha256 as string]));
      const resolved = resolvedSource.current;
      if (!resolved) throw new Error("Choose the setup source first.");
      await client().call("download", { revision: resolved.revision, expected });
    } finally {
      stop();
    }
    setBusy({ label: "Comparing", done: 0, total: 0 });
    const maintaining = plan.mode !== "setup";
    const request: ExportRequest = maintaining
      ? { maintenance: plan.mode as "update" | "repair" | "change", layout, installedAt: new Date().toISOString(), ...(reportToolFaultsChanged ? { reportToolFaults } : {}) }
      : {
        identity: {
          displayName: identity.displayName.trim(),
          projectId: identity.projectId,
          author: identity.author.trim(),
          scriptPrefix: identity.scriptPrefix.trim() || null,
          primaryNamespace: identity.primaryNamespace.trim() || null,
          descriptorTags: identity.descriptorTags,
          // An existing mod keeps its own version and game version in the
          // descriptor the setup offers, so choosing it changes less.
          ...(kind === "existing" && scan?.descriptor?.version ? { version: scan.descriptor.version } : {}),
          ...(kind === "existing" && scan?.descriptor?.supported_version ? { supportedGameVersion: scan.descriptor.supported_version } : {}),
        },
        description: identity.description.trim(),
        conventions: {
          agentsProfile: (analysis && typeof proposal(analysis, "agents_profile") === "string" ? proposal(analysis, "agents_profile") as string : profile?.display_name) ?? "",
          localisationConvention: detectedString(scan, "localisation_convention") ?? (analysis && typeof proposal(analysis, "localisation_convention") === "string" ? proposal(analysis, "localisation_convention") as string : ""),
          documentationConvention: detectedString(scan, "documentation_convention") ?? (analysis && typeof proposal(analysis, "documentation_convention") === "string" ? proposal(analysis, "documentation_convention") as string : ""),
        },
        layout,
        installedAt: new Date().toISOString(),
        thumbnailPng: thumbnail,
        assistant: byHand ? chosenRouteProvenance() : provenance,
        ...(byHand ? { filledByHand: true } : {}),
        contextDocuments: documents.filter((entry) => entry.keepCopy).map((entry) => ({ name: entry.document.name, data: entry.data })),
        contextImages: images.filter((image) => image.keep && image.reference).map((image) => ({ name: image.name, data: image.reference as string })),
        reportToolFaults,
      };
    const result = await client().call("export", { existing: kind === "existing", request });
    setEntries(result);
    // The agent settings file is a merge that keeps every key the folder's file has, so it replaces by default.
    setDecisions(Object.fromEntries(result.filter((entry) => entry.action === "conflict").map((entry) => [entry.path, (entry.path === AGENT_SETTINGS_PATH ? "replace" : "keep") as Decision])));
    setComparison(null);
    setMerged({});
    setMergeErrors({});
    setBasesReady(false);
    setReadiness(await client().call("readiness", {}));
    if (result.some((entry) => entry.mergeable)) {
      setBusy({ label: "Fetching the installed versions for merging", done: 0, total: 0 });
      const bases = await client().call("fetchBases", {});
      setMergeErrors(Object.fromEntries(bases.failed.map((item) => [item.path, `Merging is unavailable: ${item.reason}`])));
      setBasesReady(true);
    }
    setStep("review");
  };

  const prepare = () => run("Downloading verified files", async () => {
    const current = preview ?? await loadSource();
    await prepareWith(current, {
      profileComponents: profile?.components ?? [],
      optionalIds: [...optional],
      primaryId: primary,
      additionalIds: [...additional],
      image: effectiveImage,
      portraitChoice: portrait,
      liveChoice: NO_LIVE_TESTING,
      mode: kind === "existing" && existingSetup && maintenance ? maintenance : "setup",
    });
  });

  const compare = (path: string) => run("Opening the comparison", async () => {
    setComparison(await client().call("compare", { path }));
  });

  const previewMerge = (path: string) => run("Merging", async () => {
    try {
      const text = await client().call("merge", { path });
      setMerged((current) => ({ ...current, [path]: text }));
      setMergeErrors((current) => {
        const next = { ...current };
        delete next[path];
        return next;
      });
      setComparison(await client().call("compare", { path }));
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      setMergeErrors((current) => ({ ...current, [path]: /could not be proven safe|overlap|conflict/i.test(reason) ? "Your edit and the setup's change are too close together to combine safely. Choose Keep mine or Use the setup's version, or compare the files and edit by hand." : `The files cannot be merged automatically: ${reason}` }));
    }
  });

  const download = () => run("Building the ZIP", async () => {
    const steps = maintenance === "remove" ? undefined : nextStepsMarkdown(nextSteps(platform, readiness));
    const bytes = await client().call("zip", { decisions, layout, nextSteps: steps });
    setReadiness(await client().call("readiness", { decisions }));
    const name = identity.projectId || existingSetup?.project_id || folder?.name || "mod";
    const suffix = kind === "existing" ? (maintenance === "remove" ? "-without-setup" : layout === "overlay" ? "-setup" : "-with-setup") : "";
    saveBlob(bytes, `${name}${suffix}.zip`);
    setSavedZip({ name: `${name}${suffix}.zip`, size: bytes.byteLength });
    setStep("done");
  });

  const downloadLauncher = () => run("Writing the launcher file", async () => {
    if (!folder) return;
    const text = await client().call("launcher", { folder: folder.name });
    saveBlob(text, `${existingSetup?.project_id ?? identity.projectId}.mod`, "text/plain");
  });

  const removal = kind === "existing" && maintenance === "remove";
  const maintaining = kind === "existing" && Boolean(existingSetup) && maintenance !== null;
  // The first setup of an existing mod keeps the mod's own descriptor and README.
  const keepOwnFiles = kind === "existing" && !maintaining;
  const descriptorValid = Boolean(scan?.descriptor?.name?.trim());
  const steps: Step[] = maintaining
    ? maintenance === "update" || maintenance === "change"
      ? ["start", "components", ...(hasIntegrations ? ["integrations" as Step] : []), "review", "done"]
      : ["start", "review", "done"]
    : kind === "existing"
      ? ["start", "details", "components", ...(hasIntegrations ? ["integrations" as Step] : []), "review", "done"]
      : ["start", ...(byHand ? [] : ["describe" as Step]), "details", "components", ...(hasIntegrations ? ["integrations" as Step] : []), "review", "done"];
  const stepIndex = steps.indexOf(step);
  const rail = webRail({ step, kind, maintenance: maintaining ? maintenance : null, hasIntegrations });
  const eyebrow = rail.items[rail.active]?.label ?? "";
  const previous = stepIndex > 0 ? steps[stepIndex - 1] : null;

  // Forward navigation. What each step is built from: a later step reopens
  // only while these are the very same values it was reached with.
  const needs = (target: Step): readonly unknown[] => {
    const project = [kind, folder, scan];
    switch (target) {
      case "start": return [];
      case "describe": return [kind];
      case "details": return [...project, excluded, analysis, byHand];
      case "components":
      case "integrations": return [...project, preview, analysis, byHand];
      default: return [...project, preview, analysis, byHand, identity, thumbnail, documents, images, profileId, optional, primary, additional, effectiveImage, portrait, platform, reportToolFaults, maintenance];
    }
  };
  const passable = (from: Step): boolean => from === "start" ? startProblem === null && !maintaining
    : from === "describe" ? briefProblem === null
    : from === "details" ? identityProblem === null && Boolean(analysis || byHand)
    : from === "components" ? Boolean(primary)
    : from === "integrations" ? integrationsProblem === null
    : false;
  const reach = busy !== null || maintaining ? [] : webForwardReach({ steps, step, visited, needs, passable });
  const railTargets = busy !== null ? rail.items.map(() => null) : webRailTargets({ rail, steps, step, kind, reach });
  // Why a rail step cannot be opened: locked while something runs, not reached yet, or changed since.
  const railReason = (index: number): string | undefined => {
    if (busy !== null) return `Locked while this runs: ${busy.label}.`;
    if (index <= rail.active) return undefined;
    const id = rail.items[index]?.id;
    const recorded = (Object.keys(visited) as Step[]).some((candidate) => candidate !== step && webStepPhase(candidate, kind) === id);
    return recorded ? "Something this step depends on changed. Use Continue to reach it again." : "Not reached yet. Use Continue to get here.";
  };
  useEffect(() => {
    // The open step is recorded with what it is built from, while the user is on it.
    if (maintaining || step === "done") return;
    const current = needs(step);
    setVisited((recorded) => sameInputs(recorded[step], current) ? recorded : { ...recorded, [step]: current });
  });
  const furthest = reach[reach.length - 1];
  // Continue already goes one step on; Return to is offered when the furthest step is further than that, in another rail step.
  const returnTarget = furthest && furthest !== steps[stepIndex + 1] && webStepPhase(furthest, kind) !== webStepPhase(step, kind) ? furthest : undefined;
  const returnLabel = returnTarget ? rail.items.find((item) => item.id === webStepPhase(returnTarget, kind))?.label : undefined;
  /** Back to a step already reached: nothing is asked or downloaded again. Never while something runs. */
  const goTo = (target: Step) => {
    if (busy !== null) return;
    setError(null);
    setStep(target);
  };
  // Enter continues, Alt+Left/Right (Cmd+[ and Cmd+] on a Mac) go back and forward to a step already visited.
  useWizardKeys(!helpOpen, () => {
    const target = reach[0];
    if (!target || busy !== null) return false;
    goTo(target);
    return true;
  });

  const problem = step === "start" ? startProblem : step === "describe" ? briefProblem : step === "details" ? identityProblem : step === "integrations" ? integrationsProblem : null;

  // A page can open a folder only where the browser supports it, and dragging
  // a folder needs a pointer that can drag.
  const touch = window.matchMedia?.("(pointer: coarse)").matches === true;
  const canPickFolder = "webkitdirectory" in HTMLInputElement.prototype;
  const canDropFolder = !touch && typeof DataTransferItem !== "undefined" && "webkitGetAsEntry" in DataTransferItem.prototype;

  /** Run a footer action as the step's main button, so a failure can be retried. */
  const asMain = (action: () => void) => () => {
    mainButton.current = true;
    try {
      action();
    } finally {
      mainButton.current = false;
    }
  };

  /** Continue to a step already reached with these inputs without asking or downloading again; otherwise run the step's action. */
  const forwardOr = (target: Step, action: () => void) => () => {
    if (reach.includes(target)) goTo(target);
    else action();
  };
  const startContinue = () => {
    if (maintaining && maintenance) startMaintenance(maintenance);
    else if (kind === "existing") forwardOr("details", analyze)();
    else {
      setByHand(false);
      setStep("describe");
    }
  };

  const mainAction: (() => void) | null = step === "start" ? (startProblem === null ? startContinue : null)
    : step === "describe" ? (briefProblem === null ? analyze : null)
    : step === "details" ? (identityProblem === null ? goToComponents : null)
    : step === "components" ? (hasIntegrations ? null : prepare)
    : step === "integrations" ? (integrationsProblem === null ? prepare : null)
    : step === "review" ? download : null;

  const usableOptional = optionalComponents.map((component) => component.id).filter((id) => !DESKTOP_ONLY_IDS.has(id));
  const optionalOffered = usableOptional.filter((id) => !id.startsWith("workflow."));
  const workflowOffered = usableOptional.filter((id) => id.startsWith("workflow."));
  return (
    <AccountDefaultsProvider value={{ preferences: accountPrefs, keys: accountKeys, open: () => setAccountOpenRequest((n) => n + 1) }}>
    <div className={`app-shell web-shell${embedded ? " web-embedded" : ""}`}>
      {/* On hoi4factory.app/setup/ the website's top bar replaces Setup's title bar, so the page has one header. */}
      {embedded ? <SiteBar onSignIn={() => setAccountOpenRequest((n) => n + 1)} /> : (
        <header className="titlebar">
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}icon.png`} alt="" />
          <span className="brand-name">HOI4 Agentic Setup</span>
          <span className="brand-short" aria-hidden="true">Setup</span>
          <span className="web-badge-short" aria-hidden="true">Web</span>
          <span className="web-badge">{`Web edition ${packageInfo.version}`}</span>
          <button type="button" className="titlebar-help" onClick={() => setHelpOpen(true)}><CommunityIcon id="help" /><span>Help</span></button>
          <a className="web-header-link web-site-link external-link" href={FACTORY_SITE_URL} target="_blank" rel="noreferrer noopener">hoi4factory.app<span className="visually-hidden"> (the HOI4 Factory website, opens in a new tab)</span></a>
          <a className="web-header-link external-link" href={DESKTOP_APP_URL} target="_blank" rel="noreferrer noopener">Desktop app<span className="visually-hidden"> (opens the download page)</span></a>
        </header>
      )}
      {helpOpen && <HelpPage onBack={() => setHelpOpen(false)} diagnostics={<CopyDiagnosticsButton read={webDiagnostics} />} />}
      <ChaosXChatEmbed onSignIn={() => setAccountOpenRequest((n) => n + 1)} getContext={() => ({ page: `step:${step}`, project_id: accountDraft?.id, app_version: packageInfo.version, os: "web", last_error: supportErrors.current[supportErrors.current.length - 1]?.signature })} />
      <div className="workspace">
        <StepRail heading={rail.manage ? "MANAGE" : "SETUP"} label={rail.manage ? "Maintenance steps" : "Setup steps"} items={rail.items} active={rail.active} pages={webRailPages({ rail, steps, step, kind, reach, locked: busy !== null })} onPage={(target) => goTo(target as WebStep)}
          reachable={(index) => Boolean(railTargets[index])} reason={railReason} onSelect={rail.manage ? undefined : (index) => { const target = railTargets[index]; if (target) goTo(target); }}
          summary={<p className="web-step-summary" aria-hidden="true">{stepSummary(rail.items, rail.active)}</p>}
          footer={<div className="web-rail-footer" ref={railRef}>
          {embedded && <button type="button" className="rail-link rail-help" onClick={() => setHelpOpen(true)}><CommunityIcon id="help" />Help</button>}
          {embedded && <DesktopOnlyNote className="rail-desktop">Setup is also a desktop app.</DesktopOnlyNote>}
          {/* The community links stay in the rail on every step, as on the desktop. */}
          <a className="rail-link rail-discord external-link" href={DISCORD.url} target="_blank" rel="noreferrer noopener"><CommunityIcon id="discord" />{DISCORD.label}<span className="visually-hidden"> (opens in a new tab)</span></a>
          <a className="rail-link rail-repo external-link" href={COMMUNITY_LINKS.github} target="_blank" rel="noreferrer noopener"><CommunityIcon id="github" />Project on GitHub<span className="visually-hidden"> (opens in a new tab)</span></a>
          <AccountEntry onContinueProject={continueOnThisComputer} openRequest={accountOpenRequest} startOpen={mailLink?.kind === "reset" || mailLink?.kind === "signin"} initialView={mailLink?.kind === "reset" ? "reset" : undefined} resetToken={mailLink?.kind === "reset" ? mailLink.token : undefined} localData={() => ({ drafts: accountDraft ? [accountDraft] : [], preferences: accountSync.localPreferences() })} assistantOptions={BROWSER_PROVIDERS.map((item) => ({ id: item.id, label: item.label }))} setupDefaults={webSetupDefaults(preview)} />
          {/* The same last rail link as the desktop: the licence texts of the software Setup ships. */}
          <a className="rail-link rail-licences external-link" href={THIRD_PARTY_LICENSES_URL} target="_blank" rel="noreferrer noopener"><Icon name="file" />Third-party licences<span className="visually-hidden"> (opens in a new tab)</span></a>
        </div>} />
        <main className="main-viewport">
          <div className="content-scroll">
            {mailNotice && <Banner tone={mailNotice.tone} announce={mailNotice.tone === "error" ? "alert" : "status"} className="web-mail-banner" heading={mailNotice.heading} actions={[{ label: "Dismiss", onClick: () => setMailNotice(null) }]}>
              {mailNotice.body && <p>{mailNotice.body}</p>}
            </Banner>}
            {step === "start" && (
              <Screen hero phase="HOI4 Agentic Setup" title={SCREEN_COPY.welcome.title} sentence={`${SCREEN_COPY.welcome.supporting} Your mod files stay on this computer. Only what you type about the mod is sent: to the setup assistant you choose, and to your account if you sign in.`} headingRef={headingRef}>
                <div className="home-grid web-home">
                {/* A folder dropped on the start cards imports it, as on the folder card below. */}
                <div className="web-start-drop" onDragOver={canDropFolder ? (event) => { event.preventDefault(); setDragging(true); } : undefined} onDragLeave={() => setDragging(false)} onDrop={canDropFolder ? onDrop : undefined}>
                  <StartCards mode={kind ?? undefined} choices={WELCOME_CHOICES} onChoose={(mode) => { if (busy === null) chooseKind(mode); }} />
                </div>
                {kind === "existing" && (
                  <section className={`panel form-panel web-dropzone${dragging ? " dragging" : ""}`} aria-labelledby="web-folder-title"
                    onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={onDrop}
                  >
                    <h2 id="web-folder-title" className="panel-title">Choose the mod folder</h2>
                    <p className="muted">The folder is read in this tab. Its files are never uploaded. An existing setup is found automatically, so you can update, repair or remove it.</p>
                    {canPickFolder ? (
                      <div className="web-pick-row">
                        <label className="button primary web-pick">
                          {folder ? "Choose another folder" : "Choose folder"}
                          <input type="file" className="visually-hidden" onChange={onPick} disabled={busy !== null} {...{ webkitdirectory: "", directory: "" }} />
                        </label>
                        {canDropFolder && <span className="muted">or drop the mod folder here</span>}
                      </div>
                    ) : (
                      <Banner tone="warning" announce="status" heading={canDropFolder ? "Drop the mod folder here" : "This browser cannot open a folder"}><p>{canDropFolder ? "This browser cannot open a folder chooser." : <>Use a computer's browser, or <DesktopAppLink>get the desktop app</DesktopAppLink>.</>}</p></Banner>
                    )}
                    {canPickFolder && touch && <p className="muted">Phones and tablets often cannot choose a whole folder. A computer works best.</p>}
                  </section>
                )}
                {/* An existing setup is decided first, above the scan details, so Continue is never pressed past it. */}
                {scan?.existing_setup && <MaintenancePanel setup={scan.existing_setup} choice={existingSetup ? maintenance : null} onChoose={(choice) => { setMaintenance(choice); resetAnalysis(); }} />}
                {maintaining && maintenance === "update" && <UpdateSource mode={sourceMode} reference={sourceRef} onMode={(mode) => { setSourceMode(mode); setPreview(null); }} onReference={(value) => { setSourceRef(value); setPreview(null); }} />}
                {folder && scan && (
                  <section className="panel web-scan" aria-label="Scan result">
                    <h2 className="panel-title">{folder.name}</h2>
                    <p className="web-panel-text muted">
                      {scan.stats ? `${countOf(scan.stats.files_indexed, "file")} indexed, ${scan.stats.samples_read} read for detection.` : `${countOf(folder.files.length, "file")}.`}
                      {folder.skipped.length > 0 && ` Skipped ${folder.skipped.join(", ")}.`}
                    </p>
                    {scan.detected.length > 0 && (
                      <ul className="web-detected">
                        {scan.detected.map((item) => (
                          <li key={item.key}><span className="status status-pass"><Icon name="check" />Detected</span> <strong>{item.key.replace(/_/g, " ")}</strong>: <span className="mono">{Array.isArray(item.value) ? item.value.join(", ") : String(item.value)}</span></li>
                        ))}
                      </ul>
                    )}
                    {scan.issues.length > 0 && <div className="web-panel-text"><Banner tone="warning" announce="status" heading="Some files need a look"><p>{scan.issues.join(" ")}</p></Banner></div>}
                    {!scan.descriptor && (
                      <div className="web-panel-text">{folder.files.some((file) => file.path.toLowerCase() === "descriptor.mod")
                        ? <Banner tone="warning" announce="status" heading="descriptor.mod could not be read"><p>The setup offers a new one. Check the file first.</p></Banner>
                        : <Banner tone="warning" announce="status" heading="This folder has no descriptor.mod at its top level"><p>If it is a folder of mods, drop one mod's own folder instead. If it is the right folder, the setup adds a descriptor.</p></Banner>}</div>
                    )}
                    {usesAssistant && <div className="web-panel-text"><FindingsPanel findings={scan.findings} excluded={excluded} onToggle={(id, include) => { setExcluded((current) => { const next = new Set(current); if (include) next.delete(id); else next.add(id); return next; }); resetAnalysis(); }} assistantName={assistantSpoken} /></div>}
                  </section>
                )}
                {usesAssistant && (
                  <>
                  <HomeCard icon="assistant" className="home-assistant web-assistant" labelId="home-assistant-label" label="Setup assistant" title={assistantLabel} line="Reads your description and fills in the mod's details for you.">
                    {/* On a phone the footer has room only for Continue, so the free model's privacy note sits here, where it is chosen. */}
                    {usesAssistant && assistantProvider.free && <p className="web-card-privacy">{FREE_MODEL_NOTE} The free model is shared and may keep what you send.</p>}
                    {assistantProvider.free && kind === "existing" && <p className="muted">After Continue, the free model reads the findings. This usually takes less than a minute.</p>}
                    <details className="home-card-more"><summary>How this works</summary><p>{assistantProvider.free
                      ? "It fills in the mod's details and recommends components, and you review everything before the ZIP is made. No account or key is needed: HOI4 Agentic Setup's relay sends the request to a free model at Cloudflare or OpenRouter. Free models may keep what you send, and everyone shares one daily limit. It is not the AI you build the mod with."
                      : assistantProvider.local
                      ? "It fills in the mod's details and recommends components, and you review everything before the ZIP is made. Requests go only to the model server on this computer."
                      : `It fills in the mod's details and recommends components, and you review everything before the ZIP is made. Your API key stays in this tab's memory, is sent only to ${new URL(assistantProvider.endpoint).host}, and is forgotten when you close or reload the page.`}</p></details>
                    <details className="provider-choice web-provider-choice" open={assistantOpen} onToggle={(event) => setAssistantOpen(event.currentTarget.open)}>
                    <summary className="button secondary">{assistantProvider.free ? "Use my own AI" : "Change"}</summary>
                    <div className="provider-panel web-provider-panel">
                    <div className="form-grid">
                      <label className="field">
                        <span className="field-label">AI provider</span>
                        <select className="text-input" value={assistantId} onChange={(event) => chooseAssistant(event.target.value)}>
                          {BROWSER_PROVIDERS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                        </select>
                      </label>
                      {assistantProvider.free ? null : assistantProvider.local ? (
                        <label className="field">
                          <span className="field-label">Server address</span>
                          <input className="text-input mono" value={assistantEndpoint} onChange={(event) => { setAssistantEndpoint(event.target.value); resetAnalysis(); }} />
                        </label>
                      ) : (
                        <div className="field">
                          <label className="field-label" htmlFor="web-api-key">API key</label>
                          {/* The same eye as every key and password field, inside the input. */}
                          <div className="input-with-action web-key-row">
                            <span className="secret-input"><input id="web-api-key" className="text-input mono has-reveal" type={showKey ? "text" : "password"} autoComplete="off" spellCheck={false} value={apiKey} onChange={(event) => { setApiKey(event.target.value); setSignedIn(false); resetAnalysis(); }} />
                            <RevealToggle shown={showKey} controls="web-api-key" label={showKey ? "Hide API key" : "Show API key"} onToggle={() => setShowKey((shown) => !shown)} /></span>
                          </div>
                        </div>
                      )}
                      {assistantProvider.free ? (
                        freeModels ? (
                          <label className="field">
                            <span className="field-label">Model</span>
                            <select aria-label="Model" className="text-input" value={freeModels.models.some(({ id }) => id === assistantModel) ? assistantModel : BEST_FREE_MODEL} onChange={(event) => { setAssistantModel(event.target.value); resetAnalysis(); }}>
                              <option value={BEST_FREE_MODEL}>{BEST_FREE_LABEL}</option>
                              {freeModels.models.map((model) => <option key={model.id} value={model.id} disabled={model.state === "used_up"}>{freeModelLabel(model)}</option>)}
                            </select>
                            <span className="muted">{freeModelHint(freeModels, freeModels.models.some(({ id }) => id === assistantModel) ? assistantModel : BEST_FREE_MODEL)}</span>
                          </label>
                        ) : <p className="web-fixed-model"><span className="field-label">Model</span> {BEST_FREE_LABEL}</p>
                      ) : (
                        <label className="field">
                          <span className="field-label">Model</span>
                          <input className="text-input mono" list="assistant-models" value={assistantModel} onChange={(event) => { setAssistantModel(event.target.value); resetAnalysis(); }} />
                          <datalist id="assistant-models">{[...modelChoices(assistantProvider), ...(assistantProvider.id === "openrouter" ? openRouterModels : [])].map((model) => <option key={model} value={model} />)}</datalist>
                        </label>
                      )}
                      {assistantProvider.efforts.length > 1 && (
                        <label className="field">
                          <span className="field-label">Reasoning effort</span>
                          <select className="text-input" value={assistantEffort} onChange={(event) => { setAssistantEffort(event.target.value); resetAnalysis(); }}>
                            {assistantProvider.efforts.map((effort) => <option key={effort} value={effort}>{effort}</option>)}
                          </select>
                        </label>
                      )}
                    </div>
                    {assistantProvider.signIn && (
                      <div className="button-row web-sign-in">
                        <button type="button" className="button secondary" onClick={() => void signIn()} disabled={signInAbort !== null}>{signInAbort ? `Waiting for ${assistantLabel}…` : `Sign in with ${assistantLabel}`}</button>
                        {signInAbort && <button type="button" className="text-button" onClick={() => signInAbort.abort()}>Cancel</button>}
                      </div>
                    )}
                    {signedIn && <Banner tone="success" heading={`Signed in with ${assistantLabel}`}><p>The key stays in this tab's memory.</p></Banner>}
                    {signInError && (() => { const message = webErrorMessage(signInError); return <Banner tone={message.tone} announce="alert" heading={message.heading} details={message.details ? <code className="path-text">{message.details}</code> : undefined}>{message.body && <p>{message.body}</p>}</Banner>; })()}
                    {assistantProvider.keyUrl && <a className="external-link" href={assistantProvider.keyUrl} target="_blank" rel="noreferrer noopener">{assistantProvider.local ? "Local model setup" : `Get ${withArticle(assistantLabel)} API key`}</a>}
                    </div>
                    </details>
                  </HomeCard>
                  {kind !== "existing" && <HomeCard icon="folder" className="home-manage" labelId="home-manage-label" label="Already set up" title="Manage a mod" line="Update, repair or remove a setup this app or the desktop app made. No AI needed." action={<button type="button" className="button secondary" disabled={busy !== null} onClick={() => chooseKind("existing")}>Choose the mod folder</button>} />}
                  </>
                )}
                {kind === "existing" && usesAssistant && scan && (
                  <ContextPanel documents={documents} images={images} refused={refused} onAddDocuments={addDocuments} onAddImages={addImages}
                    onDocument={(id, change) => { setDocuments((current) => current.map((entry) => entry.document.id === id ? { ...entry, ...change } : entry)); if ("include" in change) resetAnalysis(); }}
                    onImage={(id, change) => setImages((current) => current.map((image) => image.id === id ? { ...image, ...change } : image))}
                    onRemoveDocument={(id) => { setDocuments((current) => current.filter((entry) => entry.document.id !== id)); resetAnalysis(); }}
                    onRemoveImage={(id) => setImages((current) => current.filter((image) => image.id !== id))}
                    onThumbnail={takeThumbnail} thumbnailId={thumbnailId} assistantName={assistantSpoken} disabled={busy !== null} />
                )}
                <TutorialCard url={tutorialVideoUrl()} posterSrc={`${import.meta.env.BASE_URL}icon.png`} />
                {!maintaining && (
                  <details className="web-source">
                    <summary className="details">Setup source</summary>
                    <SourceOptions mode={sourceMode} reference={sourceRef} onMode={(mode) => { setSourceMode(mode); setPreview(null); }} onReference={(value) => { setSourceRef(value); setPreview(null); }} />
                  </details>
                )}
                <section className="completion-community web-home-community" aria-labelledby="home-community-title">
                  <h2 className="section-label" id="home-community-title">Community</h2>
                  <CommunityRow />
                </section>
                </div>
              </Screen>
            )}

            {step === "describe" && (
              <Screen phase={eyebrow} title={SCREEN_COPY.description.title} sentence={`${capitalize(assistantSpoken)} fills in the ID, namespace, prefix, tags, and starter folders from this.`} headingRef={headingRef}>
                <div className="panel form-panel">
                  <TextField label="Mod name" value={identity.displayName} onChange={(value) => updateIdentity("displayName", value)} placeholder="For example, Atlantis Rising" />
                  <label className="field">
                    <span className="field-label">What the mod is about</span>
                    <textarea className="brief-input web-brief" placeholder="A few sentences, for example: an Atlantis total conversion with a new island and its own focus trees." value={brief} onChange={(event) => { setBrief(event.target.value); resetAnalysis(); }} />
                  </label>
                  <DescriptionWand description={brief} assistantName={assistantSpoken} onApply={(value) => { setBrief(value); resetAnalysis(); }} draft={draftBrief} disabled={busy !== null} />
                  {assistantProvider.free && <p className="muted">After Continue, the free model fills in the details. This usually takes less than a minute.</p>}
                </div>
                <ContextPanel documents={documents} images={images} refused={refused} onAddDocuments={addDocuments} onAddImages={addImages}
                  onDocument={(id, change) => { setDocuments((current) => current.map((entry) => entry.document.id === id ? { ...entry, ...change } : entry)); if ("include" in change) resetAnalysis(); }}
                  onImage={(id, change) => setImages((current) => current.map((image) => image.id === id ? { ...image, ...change } : image))}
                  onRemoveDocument={(id) => { setDocuments((current) => current.filter((entry) => entry.document.id !== id)); resetAnalysis(); }}
                  onRemoveImage={(id) => setImages((current) => current.filter((image) => image.id !== id))}
                  onThumbnail={takeThumbnail} thumbnailId={thumbnailId} assistantName={assistantSpoken} disabled={busy !== null} />
              </Screen>
            )}

            {step === "details" && (analysis || byHand) && (
              <Screen phase={eyebrow} title={analysis ? SCREEN_COPY.identity.title : "Fill in the details"} sentence={!analysis
                ? kind === "existing" ? "Values found in the folder are filled in. Add or change the rest." : "The mod ID, namespace, prefix, and tags follow from the name. Check them and change anything you like."
                : kind === "existing" ? `Values found in the folder are kept; ${assistantName}${answeredBy} filled in the rest. Change anything that is wrong.` : `${capitalize(assistantName)}${answeredBy} filled these in. Change anything that is wrong.`} headingRef={headingRef}>
                {analysis && <section className="panel web-assistant-result" aria-label={`${capitalize(assistantName)} summary`}>
                  <p>{analysis.project_summary}</p>
                  {analysis.warnings.map((warning) => <Banner key={warning} tone="warning" announce="status" heading={`${capitalize(assistantName)} noted`}><p>{warning}</p></Banner>)}
                  {conventionSuggestions.length > 0 && (
                    <dl className="web-conventions">
                      {conventionSuggestions.map(([label, value]) => <div key={label}><dt className="field-label">{label}</dt><dd>{value}</dd></div>)}
                    </dl>
                  )}
                  {kind === "existing" && evidencePreview && (
                    <details className="web-evidence">
                      <summary className="details">What {assistantName} received ({evidencePreview.length} scan findings)</summary>
                      <ul className="web-file-list">
                        {evidencePreview.map((item) => <li key={item.reference}><span className="mono">{item.reference}</span> <span className="muted">{item.excerpt.length > 160 ? `${item.excerpt.slice(0, 160)}…` : item.excerpt}</span></li>)}
                      </ul>
                    </details>
                  )}
                  <button type="button" className="text-button" disabled={busy !== null} onClick={analyze}>Ask {assistantName} again</button>
                </section>}
                <div className="panel form-panel">
                  <div className="form-grid">
                    <TextField label="Mod name" value={identity.displayName} onChange={(value) => updateIdentity("displayName", value)} badge={badge("displayName", "display_name")} />
                    <TextField label="Mod ID" value={identity.projectId} onChange={(value) => updateIdentity("projectId", value.toLowerCase())} mono badge={badge("projectId")} />
                    <TextField label="Event namespace" value={identity.primaryNamespace} onChange={(value) => updateIdentity("primaryNamespace", value)} mono badge={badge("primaryNamespace", "primary_namespace")} />
                    <TextField label="Script prefix" value={identity.scriptPrefix} onChange={(value) => updateIdentity("scriptPrefix", value)} mono badge={badge("scriptPrefix", "script_prefix")} />
                    <TextField label="Author (optional)" value={identity.author} onChange={(value) => updateIdentity("author", value)} />
                  </div>
                  <label className="field">
                    <span className="field-label">Description{badge("description") && <span className="status status-info web-detected-label"> · {badge("description")}</span>}</span>
                    <textarea className="brief-input web-brief" value={identity.description} onChange={(event) => updateIdentity("description", event.target.value)} />
                  </label>
                  <fieldset className="tag-picker">
                    <legend className="field-label">Launcher tags{badge("descriptorTags", "descriptor_tags") && <span className="status status-info web-detected-label"> · {badge("descriptorTags", "descriptor_tags")}</span>}</legend>
                    <div className="tag-options">
                      {HOI4_DESCRIPTOR_TAGS.map((tag) => (
                        <label key={tag} className="check-row web-tag">
                          <input type="checkbox" checked={identity.descriptorTags.includes(tag)} onChange={(event) => updateIdentity("descriptorTags", event.target.checked ? [...identity.descriptorTags, tag] : identity.descriptorTags.filter((item) => item !== tag))} />
                          {tag}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div className="web-thumbnail">
                    {thumbnail ? <img src={`data:image/png;base64,${thumbnail}`} alt="Thumbnail preview" width={96} height={96} /> : <span className="muted">{kind === "existing" ? "The current thumbnail is kept." : "A placeholder thumbnail is used."}</span>}
                    <label className="button">
                      {thumbnail ? "Change image" : "Use an image as the thumbnail"}
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="visually-hidden" onChange={chooseThumbnail} />
                    </label>
                    {thumbnail && <button type="button" className="text-button" onClick={() => { setThumbnail(null); setThumbnailId(null); }}>Remove</button>}
                  </div>
                </div>
              </Screen>
            )}

            {step === "components" && preview && (
              <Screen phase={eyebrow} title={SCREEN_COPY.components.title} sentence={SCREEN_COPY.components.supporting} headingRef={headingRef}>
                <div className="two-column">
                  <section className="panel">
                    <h2 className="panel-title">Workflow</h2>
                    <FromAccount settingKey="components" value={[...optional].filter((id) => optionalOffered.includes(id))} offered={optionalOffered} also={[{ settingKey: "workflows", value: [...optional].filter((id) => workflowOffered.includes(id)), offered: workflowOffered }]} />
                    {(() => {
                      // A profile that only adds a desktop-only part (the 3D workflow) repeats that part's own row below,
                      // so it is not offered here; with one profile left there is nothing to choose.
                      const shown = preview.profiles.filter((item) => item.id === profileId || !item.components.some((id) => DESKTOP_ONLY_IDS.has(id)));
                      return shown.length > 1 ? shown : [];
                    })().map((item) => {
                      // A workflow that includes a desktop-only part cannot be built here.
                      const desktopPart = item.components.find((id) => DESKTOP_ONLY_IDS.has(id));
                      return (
                        <label key={item.id} className="radio-row">
                          <input type="radio" name="profile" disabled={Boolean(desktopPart) && profileId !== item.id} checked={profileId === item.id} onChange={() => setProfileId(item.id)} />
                          <span>{item.display_name}{desktopPart && <span className="web-desktop-only web-row-note">{`${capitalize(DESKTOP_ONLY_COMPONENTS[desktopPart])}.`} <DesktopAppLink /></span>}</span>
                        </label>
                      );
                    })}
                    {optionalComponents.map((component) => {
                      const desktopOnly = DESKTOP_ONLY_IDS.has(component.id);
                      return (
                        <label key={component.id} className="check-row">
                          <input type="checkbox" disabled={desktopOnly} checked={optional.has(component.id)} onChange={(event) => setOptional((current) => { const next = new Set(current); if (event.target.checked) next.add(component.id); else next.delete(component.id); return next; })} />
                          <span>{component.display_name}{desktopOnly && <span className="web-desktop-only web-row-note">{`${capitalize(DESKTOP_ONLY_COMPONENTS[component.id])}.`} <DesktopAppLink /></span>}{!desktopOnly && recommended.has(component.id) && <span className="status-info web-row-note">Recommended by {assistantName}</span>}</span>
                        </label>
                      );
                    })}
                  </section>
                  <section className="panel">
                    <h2 className="panel-title">Coding clients</h2>
                    {/* The computer comes first: it decides which clients and parts are offered below. */}
                    <label className="field web-field web-platform-field">
                      <span className="field-label">Your computer</span>
                      <select className="text-input" value={platform} disabled={busy !== null} onChange={(event) => changePlatform(event.target.value as Platform)}>
                        <option value="windows">Windows</option>
                        <option value="macos">macOS</option>
                        <option value="linux">Linux</option>
                      </select>
                    </label>
                    <FromAccount settingKey="coding_client" value={primary} also={[{ settingKey: "extra_clients", value: [...additional], offered: preview.coding_environments.map((environment) => environment.id).filter((id) => id !== primary) }]} />
                    {/* One list, as on the desktop: every ticked client gets its project files, and the main client is asked only when more than one is ticked. */}
                    <div className="coding-environment-options web-client-cards" role="group" aria-label="Coding clients">
                      {preview.coding_environments.filter((environment, index) => allClientsShown || index < CLIENTS_SHOWN_FIRST || environment.id === primary || additional.has(environment.id)).map((environment) => {
                        const checked = environment.id === primary || additional.has(environment.id);
                        const only = checked && additional.size === 0;
                        return <ClientCheckboxCard key={environment.id} label={environment.display_name} detail={environment.description ?? undefined} checked={checked}
                          disabled={only} lockedReason={only ? "Your mod needs at least one client. Tick another to change this one." : undefined}
                          main={additional.size > 0 && environment.id === primary}
                          note={mcpSupportNote({ mcpSupport: environment.mcp_support })}
                          getIt={clientInstallPage(environment.id as CodingEnvironmentId) ? <a className="external-link" href={clientInstallPage(environment.id as CodingEnvironmentId)} target="_blank" rel="noreferrer noopener">{`Get ${environment.display_name}`}<span className="visually-hidden"> (opens in a new tab)</span></a> : undefined}
                          onChange={(tick) => toggleClient(environment.id, tick)} />;
                      })}
                    </div>
                    {(() => {
                      // The long list opens on the most used clients; the rest are one click away, and a ticked client always stays visible.
                      const hidden = preview.coding_environments.filter((environment, index) => index >= CLIENTS_SHOWN_FIRST && environment.id !== primary && !additional.has(environment.id)).length;
                      if (!allClientsShown && hidden === 0) return null;
                      return <button type="button" className="button secondary show-more-clients" aria-expanded={allClientsShown} onClick={() => setAllClientsShown((shown) => !shown)}>{allClientsShown ? "Show fewer clients" : `Show ${hidden} more client${hidden === 1 ? "" : "s"}`}</button>;
                    })()}
                    {additional.size > 0 && (
                      <div className="field web-field coding-main-client">
                        <label className="field-label" htmlFor="main-coding-client">Main client</label>
                        <select id="main-coding-client" className="text-input" aria-describedby="main-coding-client-help" value={primary} onChange={(event) => chooseMain(event.target.value)}>
                          {[primary, ...additional].map((id) => <option key={id} value={id}>{preview.coding_environments.find((environment) => environment.id === id)?.display_name ?? id}</option>)}
                        </select>
                        <span id="main-coding-client-help" className="muted">The last screen shows how to open the mod in it.</span>
                      </div>
                    )}
                    {(() => {
                      // A client this system cannot run is not offered at all; only clients a newer Setup adds are named.
                      const newer = preview.unavailable_coding_environments.filter((environment) => !/not supported on|only on (windows|macos|linux)/i.test(environment.reason));
                      return newer.length > 0 && <p className="muted coding-environment-unavailable">{`${newer.map((environment) => environment.display_name).join(", ")} ${newer.length === 1 ? "needs" : "need"} a newer version of HOI4 Agentic Setup.`}</p>;
                    })()}
                  </section>
                </div>
              </Screen>
            )}

            {step === "integrations" && preview && (
              <Screen phase={eyebrow} title="Choose integrations" sentence="Image generation, portraits, and live testing. Each one is optional." headingRef={headingRef}>
                <FromAccount settingKey="imagegen_route" value={imageBackend} also={[{ settingKey: "portraits_route", value: portrait.provider }]} />
                <IntegrationsStep providers={imageProviders} image={effectiveImage} onImage={setImageChoice} portraitsAvailable={portraitsAvailable} portrait={portrait} onPortrait={setPortrait} liveProviders={liveProviders} />
                <FaultReportsChoice checked={reportToolFaults} onChange={(checked) => { setReportToolFaults(checked); setReportToolFaultsChanged(true); }} />
                <UsageNote />
              </Screen>
            )}

            {step === "review" && entries && (
              <Screen phase={eyebrow} title={SCREEN_COPY.dryRun.title} sentence={splitConflicts(entries, keepOwnFiles, descriptorValid).decide.length > 0 ? "Your folder already has different versions of some of these files. Choose which to keep; your choice goes into the ZIP." : undefined} headingRef={headingRef}>
                <ReviewStep summary={kind === "new" ? { name: identity.displayName.trim(), id: identity.projectId, componentNames: Object.fromEntries((preview?.components ?? []).map((component) => [component.id, component.display_name])) } : undefined} keepOwnFiles={keepOwnFiles} descriptorValid={descriptorValid} entries={entries} decisions={decisions} onDecision={(path, decision) => setDecisions((current) => ({ ...current, [path]: decision }))} merged={merged} mergeErrors={mergeErrors} basesReady={basesReady} onMerge={previewMerge} onCompare={compare} comparison={comparison} onCloseComparison={() => setComparison(null)} existing={kind === "existing"} removal={removal} layout={layout} onLayout={setLayout} busy={busy !== null} />
              </Screen>
            )}

            {step === "done" && (
              <Screen phase={eyebrow} title={removal ? "Removal ZIP downloaded" : "ZIP downloaded"} sentence={removal ? "The ZIP lists the setup files to remove. Your mod files stay." : undefined} headingRef={headingRef}>
                <DoneStep kind={kind === "new" ? "new" : "existing"} removal={removal} layout={layout} projectId={identity.projectId || existingSetup?.project_id || ""} folderName={kind === "existing" ? folder?.name ?? null : null} checks={readiness} platform={platform} onPlatform={setPlatform} steps={removal ? [] : nextSteps(platform, readiness)} onBack={() => setStep("review")} onDownloadAgain={download} onLauncher={kind === "existing" && !removal ? downloadLauncher : null} modName={identity.displayName.trim() || existingSetup?.project_id || folder?.name || ""} clientId={primary} clientLabel={preview?.coding_environments.find((environment) => environment.id === primary)?.display_name ?? "your coding client"} zipName={savedZip?.name} zipSize={savedZip?.size} />
              </Screen>
            )}
            {/* Where the files come from and every request this page made, in the content column. */}
            <PageInfo source={source ? { revision: source.revision } : null} network={network} mcpTip={step === "done" && primary === "claude_code"} />
            {/* On hoi4factory.app/setup/ the page ends with the website's own footer. Nothing follows it. */}
            {embedded && <SiteFooter onSignIn={() => setAccountOpenRequest((n) => n + 1)} />}
          </div>
          <div className="web-bottom">
          {(busy || error) && <div className="web-status">
            {busy && asking && <PlanningProgressCard line={askingLine} percent={estimateSemanticPlanningProgress("analyzing", asking.startedAt, now).percent}
              time={`${askedSeconds} ${askedSeconds === 1 ? "second" : "seconds"} so far`} valueText={askingLine}
              actions={<>
                <button type="button" className="button secondary" onClick={cancelAsking}>Cancel</button>
                {canFillInMyself && (step === "start" || step === "describe") && <button type="button" className="button secondary" onClick={() => { cancelAsking(); fillInMyself(); }}>Fill in the details myself</button>}
              </>} />}
            {busy && !asking && (
              <div className="web-progress" role="status" aria-live="polite">
                <span>{busy.label}{busy.total > 0 ? ` (${busy.done} of ${busy.total})` : "…"}</span>
                <progress max={busy.total || undefined} ref={(element) => { if (element && busy.total) element.value = busy.done; }} />
              </div>
            )}
            {error && (() => {
              const message = webErrorMessage(error);
              const actions: BannerAction[] = [
                ...(retryable && mainAction ? [{ label: "Try again", primary: true, disabled: busy !== null, onClick: asMain(mainAction) }] : []),
                ...(assistantFailed && (step === "describe" || step === "details") ? [{ label: "Choose another assistant", disabled: busy !== null, onClick: () => { setError(null); setStep("start"); } }] : []),
                // The only way to type the details: offered once the assistant has failed.
                ...(assistantFailed && canFillInMyself && (step === "start" || step === "describe") ? [{ label: "Fill in myself", disabled: busy !== null, onClick: fillInMyself }] : []),
              ];
              // With nothing to retry, the first way on is the main button.
              if (actions.length > 0 && !actions.some((action) => action.primary)) actions[0] = { ...actions[0], primary: true };
              return <Banner tone={message.tone} announce="alert" className="web-error-banner" heading={message.heading} actions={actions} footer={<GetHelp />}
                details={message.details ? <code className="path-text">{message.details}</code> : undefined}>
                {message.body && <p>{message.body}</p>}
                <p><CopyDetails error={error} step={eyebrow || "Home"} revision={source?.revision ?? null} network={network} /></p>
              </Banner>;
            })()}
          </div>}
          <footer className="footer-bar" data-chaosx-avoid>
            <span className="footer-note">
              <span className="web-problem" aria-live="polite">{busy ? "" : problem}</span>
              {step === "start" && usesAssistant && assistantProvider.free && <span className="web-footer-privacy">The free assistant is a shared free model. It may keep what you send.</span>}
              </span>
            <div className="footer-actions">
              {previous && step !== "done" && <button type="button" className="button" data-wizard-back disabled={busy !== null} onClick={() => setStep(previous)}>Back</button>}
              {/* After Back: straight to the furthest step already reached, with everything entered there kept. */}
              {returnTarget && returnLabel && <button type="button" className="button" disabled={busy !== null} onClick={() => goTo(returnTarget)}>{`Return to ${returnLabel}`}</button>}
              {step === "start" && <button type="button" className="button primary" data-chaosx-avoid data-wizard-primary disabled={busy !== null || startProblem !== null} title={startProblem ?? undefined} onClick={asMain(startContinue)}>Continue</button>}
              {step === "describe" && <button type="button" className="button primary" data-chaosx-avoid data-wizard-primary disabled={busy !== null || briefProblem !== null} title={briefProblem ?? undefined} onClick={asMain(forwardOr("details", analyze))}>Continue</button>}
              {step === "details" && <button type="button" className="button primary" data-chaosx-avoid data-wizard-primary disabled={busy !== null || identityProblem !== null} title={identityProblem ?? undefined} onClick={asMain(goToComponents)}>Continue</button>}
              {step === "components" && (hasIntegrations
                ? <button type="button" className="button primary" data-chaosx-avoid data-wizard-primary disabled={busy !== null || !primary} onClick={() => setStep("integrations")}>Continue</button>
                : <button type="button" className="button primary" data-chaosx-avoid data-wizard-primary disabled={busy !== null || !primary} onClick={asMain(forwardOr("review", prepare))}>Download and review</button>)}
              {step === "integrations" && <button type="button" className="button primary" data-chaosx-avoid data-wizard-primary disabled={busy !== null || integrationsProblem !== null} title={integrationsProblem ?? undefined} onClick={asMain(forwardOr("review", prepare))}>Download and review</button>}
              {step === "review" && <button type="button" className="button primary" data-chaosx-avoid disabled={busy !== null} onClick={asMain(download)}>Download ZIP</button>}
              {step === "done" && <button type="button" className="button" onClick={startOver}>Prepare another mod</button>}
            </div>
          </footer>
          </div>
        </main>
      </div>
    </div>
    </AccountDefaultsProvider>
  );
}

/**
 * The banner for an error the page shows: the shared plain heading and, with
 * the web flag, a body that gives no advice that needs the desktop app.
 */
export function webErrorMessage(error: string): StateMessage {
  const described = describeStateMessage(error, { web: true });
  return { ...described, tone: described.tone === "success" ? "info" : described.tone };
}

/** "1 file", "2 files", with the number formatted for the reader. */
export function countOf(count: number, noun: string): string {
  return `${count.toLocaleString()} ${count === 1 ? noun : `${noun}s`}`;
}

/** "a Claude", "an OpenRouter". */
export function withArticle(word: string): string {
  return `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;
}

function capitalize(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

function optionalComponentsFor(preview: SourcePreview | null, profile: SourcePreview["profiles"][number] | undefined): SourcePreview["components"] {
  const components = preview?.components ?? [];
  const optionalIds = new Set(components.filter((component) => component.optional).map((component) => component.id));
  // Optional components that exist only to support another choice are
  // installed through that choice, as on the desktop.
  const dependencyOnly = new Set(components.filter((component) => component.optional).flatMap((component) => component.dependencies).filter((id) => optionalIds.has(id)));
  return components.filter((component) =>
    component.optional
    && !component.coding_environment
    && !(profile?.components.includes(component.id))
    && (ALWAYS_LISTED.has(component.id) || !dependencyOnly.has(component.id))
    && !HIDDEN_COMPONENT_PREFIXES.some((prefix) => component.id.startsWith(prefix)));
}

function SourceOptions({ mode, reference, onMode, onReference }: { mode: SourceMode; reference: string; onMode: (mode: SourceMode) => void; onReference: (value: string) => void }) {
  return (
    <fieldset className="update-source-options">
      <legend className="field-label">Agentic HOI4 Modding version</legend>
      {(["latest", "pinned_commit", "pinned_release"] as SourceMode[]).map((value) => (
        <label key={value} className="radio-row">
          <input type="radio" name="source" checked={mode === value} onChange={() => onMode(value)} />
          {value === "latest" ? "Latest commit on the default branch" : value === "pinned_commit" ? "A specific commit" : "A release"}
        </label>
      ))}
      {mode !== "latest" && (
        <label className="field">
          <span className="field-label">{mode === "pinned_commit" ? "Commit ID" : "Release tag"}</span>
          <input className="text-input mono" value={reference} onChange={(event) => onReference(event.target.value)} />
        </label>
      )}
    </fieldset>
  );
}

function UpdateSource(props: { mode: SourceMode; reference: string; onMode: (mode: SourceMode) => void; onReference: (value: string) => void }) {
  return (
    <details className="panel web-source">
      <summary className="details">Update to</summary>
      <SourceOptions {...props} />
    </details>
  );
}

function Screen({ phase, title, sentence, children, headingRef, hero = false }: { phase: string; title: string; sentence?: string; children: ReactNode; headingRef: RefObject<HTMLHeadingElement | null>; hero?: boolean }) {
  return (
    <>
      <div className={`screen-heading${hero ? " home-hero" : ""}`}>
        {hero && <img className="home-hero-mark" src={`${import.meta.env.BASE_URL}icon.png`} width={64} height={64} alt="" aria-hidden="true" />}
        <div>
          <div className="eyebrow">{phase.toUpperCase()}</div>
          <h1 ref={headingRef} tabIndex={-1} className="web-title">{title}</h1>
          {sentence && <p className="muted web-sentence">{sentence}</p>}
        </div>
      </div>
      <div className="stack">{children}</div>
    </>
  );
}

function TextField({ label, value, onChange, mono, badge, placeholder }: { label: string; value: string; onChange: (value: string) => void; mono?: boolean; badge?: string; placeholder?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}{badge && <span className={`status ${badge === "Detected" ? "status-pass" : "status-info"} web-detected-label`}> · {badge}</span>}</span>
      <input className={`text-input${mono ? " mono" : ""}`} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

/** Copy what went wrong for a report: the message, the step, the source
 * revision, and recent request addresses. Never a key or file contents. */
function CopyDetails({ error, step, revision, network }: { error: string; step: string; revision: string | null; network: NetworkRecord[] }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState<string | null>(null);
  const copy = async () => {
    const lines = [
      `HOI4 Agentic Setup web edition`,
      `Step: ${step}`,
      `Source revision: ${revision ?? "not resolved"}`,
      `Error: ${error}`,
      "Recent requests:",
      ...network.slice(-15).map((record) => {
        const url = new URL(record.url);
        return `  ${record.status} ${url.host}${url.pathname}`;
      }),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setManual(null);
    } catch {
      setCopied(false);
      setManual(lines.join("\n"));
    }
  };
  return (
    <>
      <button type="button" className="text-button" onClick={copy}>{copied ? "Copied" : "Copy details"}</button>
      {manual !== null && (
        <label className="field web-manual-copy">
          <span className="field-label">The browser did not allow copying. Select this text and copy it.</span>
          <textarea className="brief-input mono" readOnly rows={5} value={manual} onFocus={(event) => event.target.select()} />
        </label>
      )}
    </>
  );
}

/**
 * The page's own facts, at the end of the content column: where the setup
 * files come from, and every request this page made (the privacy record).
 */
function PageInfo({ source, network, mcpTip }: { source: { revision: string } | null; network: NetworkRecord[]; mcpTip: boolean }) {
  return (
    <section className="web-page-info" aria-label="About this page">
      {mcpTip && <p className="web-page-info-tip">In Claude Code, type <code className="mono web-command">/mcp</code> to see whether the HOI4 tools connected.</p>}
      <dl className="web-page-info-rows">
        <div className="web-page-info-row web-source-line">
          <dt>Source</dt>
          <dd><a className="external-link" href={`https://github.com/${SOURCE_OWNER}/${SOURCE_NAME}`} target="_blank" rel="noreferrer noopener">{SOURCE_OWNER}/{SOURCE_NAME}<span className="visually-hidden"> (opens in a new tab)</span></a>{source ? <> at <span className="mono">{source.revision.slice(0, 12)}</span></> : null}
            <span className="web-page-info-sep" aria-hidden="true"> · </span>
            <a className="external-link" href={THIRD_PARTY_LICENSES_URL} target="_blank" rel="noreferrer noopener">Third-party licences<span className="visually-hidden"> (opens in a new tab)</span></a></dd>
        </div>
        <NetworkPanel records={network} />
      </dl>
    </section>
  );
}

/** "What this page sent: N requests", with a button that shows each one. */
function NetworkPanel({ records }: { records: NetworkRecord[] }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const count = `${records.length} ${records.length === 1 ? "request" : "requests"}`;
  return (
    <div className="web-page-info-row web-network">
      <dt>Privacy</dt>
      <dd>
        <span className="web-network-count">What this page sent: {count}</span>
        <button type="button" className="text-button web-network-toggle" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((value) => !value)}>{open ? "Hide the list" : "Show the list"}</button>
        <div id={listId} className="web-network-list" hidden={!open}>
          <p className="muted">Every request this page made, with where it went. Your mod files are never sent.</p>
          {records.length > 0 && <ul aria-label="Requests this page sent">
            {records.slice(-200).map((record, index) => {
              const url = new URL(record.url);
              return <li key={`${record.at}-${index}`} className="mono"><span className={typeof record.status === "number" && record.status < 400 ? "status-pass" : "status-block"}>{record.status}</span> {url.host}{url.pathname.length > 48 ? `…${url.pathname.slice(-48)}` : url.pathname}</li>;
            })}
          </ul>}
        </div>
      </dd>
    </div>
  );
}
