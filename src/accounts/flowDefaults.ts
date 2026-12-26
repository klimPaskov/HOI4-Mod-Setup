// The Setup defaults the install flow reads (ACCOUNT-FIELDS.md). Each is applied
// to a new mod, and only to a value the person has not changed on its screen.
// Every screen stays changeable. Signed out, nothing here runs and the flow is
// as before.
//
// Two kinds of key. A HOME key needs nothing but the flow's own state, so it is
// applied on Home before the person reaches its screen. A LOAD key needs the
// setup source's manifest (which backends, components and workflows exist), so
// its screen applies it once, when that manifest is loaded, with the pure
// helpers below. The state's `accountDefaultKeys` records which keys were
// applied, so a screen can say so and a revisit never applies them again.

import { readChoice, readList, readSetupDefault } from "./setupDefaults";
import type { SetupDefaultKey } from "./setupDefaults";
import { KNOWN_CLIENTS } from "../ui/clients";
import type { PortraitPipelineState, PortraitProviderId } from "../types";

export interface Choice { id: string; label: string }

/** The keys the flow reads in at least one edition. A key joins this list only with its flow code and a test. */
export const FLOW_DEFAULT_KEYS = [
  "git_mode", "models_3d_route", "coding_client", "extra_clients", "agent_permissions",
  "components", "workflows", "imagegen_route", "portraits_route",
] as const satisfies readonly SetupDefaultKey[];
export type FlowDefaultKey = typeof FLOW_DEFAULT_KEYS[number];
/** Kept for the older name. */
export type DesktopDefaultKey = FlowDefaultKey;
export const DESKTOP_DEFAULT_KEYS = FLOW_DEFAULT_KEYS;

/** Applied on Home. */
const HOME_KEYS: readonly string[] = ["git_mode", "models_3d_route", "coding_client", "extra_clients", "portraits_route"];

/** A client id as the setup package names it. The package decides which exist, so the flow checks an id against the loaded manifest, and this only keeps junk out. */
const CLIENT_ID = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
const clientId = (value: unknown): value is string => typeof value === "string" && CLIENT_ID.test(value);

/** Every client Setup knows, for screens that open before a manifest is loaded, such as Settings from Home. */
export const CODING_CLIENT_CHOICES: Choice[] = KNOWN_CLIENTS;
export const PERMISSION_CHOICES: Choice[] = [
  { id: "ask_each_time", label: "Ask each time" },
  { id: "run_without_asking", label: "Run without asking" },
];
/** hoi4-imagegen's backends. The package publishes the list, so a backend this setup version does not offer is ignored. */
export const IMAGEGEN_BACKEND_CHOICES: Choice[] = [
  { id: "chatgpt_login", label: "ChatGPT sign-in" },
  { id: "openai", label: "OpenAI" },
  { id: "gemini", label: "Gemini" },
  { id: "fal", label: "fal" },
  { id: "comfyui", label: "ComfyUI" },
];
export const PORTRAIT_CHOICES: Choice[] = [
  { id: "disabled", label: "Off" },
  { id: "local", label: "ComfyUI on this computer" },
  { id: "runpod", label: "RunPod" },
];
export const COMPONENT_CHOICES: Choice[] = [
  { id: "docs.source", label: "Source workflow documentation" },
];
export const WORKFLOW_CHOICES: Choice[] = [
  { id: "workflow.3d", label: "3D models with HOI4 Blender Tools" },
  { id: "workflow.live_tools", label: "HOI4 Live Tools" },
  { id: "workflow.script_extender", label: "HOI4 Script Extender" },
  { id: "workflow.super_events", label: "Super Events" },
];
export const IMAGEGEN_PROVIDER_ID = "hoi4_imagegen";

const ids = (choices: Choice[]) => choices.map((choice) => choice.id);

/** The values a new mod offers for each single-choice key: the flow's own ids. */
export const DESKTOP_DEFAULT_VALUES = {
  // A new mod has no repository to keep, so "preserve" is not offered there.
  git_mode: ["initialize", "skip"],
  models_3d_route: ["mcp", "website"],
  agent_permissions: ids(PERMISSION_CHOICES),
  imagegen_route: ids(IMAGEGEN_BACKEND_CHOICES),
  portraits_route: ids(PORTRAIT_CHOICES),
} as const satisfies Partial<Record<FlowDefaultKey, readonly string[]>>;
type SingleKey = keyof typeof DESKTOP_DEFAULT_VALUES;

export function portraitComponentIdsFor(provider: PortraitProviderId): string[] {
  if (provider === "disabled") return [];
  return ["workflow.portraits.core", `workflow.portraits.${provider}`, "workflow.portraits.subagent", "workflow.portraits.config"];
}

export interface FlowDefaultsState {
  screen: string;
  mode: "new" | "existing";
  gitMode: "initialize" | "preserve" | "skip";
  tripoRoute?: "mcp" | "website";
  primaryCodingEnvironment?: string;
  additionalCodingEnvironments?: string[];
  codingEnvironmentsChosen?: boolean;
  portraitPipeline?: PortraitPipelineState;
  selectedComponents?: string[];
  /** The keys whose value came from the account, so their screens can say so. */
  accountDefaultKeys?: string[];
}

/** What a new mod takes from the account. */
export type FlowDefaultsPatch = Partial<Pick<FlowDefaultsState,
  "gitMode" | "tripoRoute" | "accountDefaultKeys" | "primaryCodingEnvironment" | "additionalCodingEnvironments" | "codingEnvironmentsChosen" | "portraitPipeline" | "selectedComponents">>;

const sameList = (left: readonly string[], right: readonly string[]) => left.length === right.length && left.every((id, index) => id === right[index]);
const sameSet = (left: readonly string[], right: readonly string[]) => left.length === right.length && left.every((id) => right.includes(id));

/** The keys the Home patch does not manage, kept as they are. */
const loadKeysOf = (keys: readonly string[] | undefined) => (keys ?? []).filter((key) => !HOME_KEYS.includes(key));

/**
 * The change that makes a new mod start from the account's defaults, or null
 * when nothing changes. Only on Home with a new mod, so nothing the person
 * chose on a later screen is replaced.
 */
export function flowDefaultsPatch(preferences: Record<string, unknown>, state: FlowDefaultsState): FlowDefaultsPatch | null {
  if (state.screen !== "welcome" || state.mode !== "new") return null;
  const patch: FlowDefaultsPatch = {};
  const applied: string[] = [];
  const had = (key: string) => state.accountDefaultKeys?.includes(key) === true;
  const single = (key: SingleKey) => readChoice(preferences, key, DESKTOP_DEFAULT_VALUES[key]);

  const git = single("git_mode") as FlowDefaultsState["gitMode"] | null;
  if (git) { applied.push("git_mode"); if (git !== state.gitMode) patch.gitMode = git; }
  // A default removed from the account (or a sign-out) gives the flow's own default back.
  else if (had("git_mode") && state.gitMode !== "initialize") patch.gitMode = "initialize";

  const route = single("models_3d_route") as FlowDefaultsState["tripoRoute"] | null;
  if (route) { applied.push("models_3d_route"); if (route !== (state.tripoRoute ?? "website")) patch.tripoRoute = route; }
  else if (had("models_3d_route") && state.tripoRoute !== undefined) patch.tripoRoute = undefined;

  // The coding clients: the main one and the others. Choosing them marks the choice as made, so detection leaves it.
  // Any id the setup package may list. The Coding clients screen drops one its loaded manifest does not offer.
  const storedMain = readSetupDefault(preferences, "coding_client");
  const main = clientId(storedMain) ? storedMain : null;
  const storedExtra = readSetupDefault(preferences, "extra_clients", true);
  const extra = Array.isArray(storedExtra) ? storedExtra.filter(clientId) : null;
  if (main || extra) {
    if (main) applied.push("coding_client");
    if (extra) applied.push("extra_clients");
    const primary = main ?? state.primaryCodingEnvironment ?? "";
    const others = extra ? Array.from(new Set(extra)).filter((id) => id !== primary) : (state.additionalCodingEnvironments ?? []).filter((id) => id !== primary);
    if (primary !== state.primaryCodingEnvironment) patch.primaryCodingEnvironment = primary;
    if (!sameList(others, state.additionalCodingEnvironments ?? [])) patch.additionalCodingEnvironments = others;
    if (!state.codingEnvironmentsChosen) patch.codingEnvironmentsChosen = true;
  } else if (had("coding_client") || had("extra_clients")) {
    // Detection picks the clients again.
    patch.codingEnvironmentsChosen = false;
    patch.additionalCodingEnvironments = [];
  }

  const portraits = single("portraits_route") as PortraitProviderId | null;
  const pipeline = state.portraitPipeline;
  if (portraits && pipeline) {
    applied.push("portraits_route");
    if (portraits !== pipeline.provider || pipeline.enabled !== (portraits !== "disabled")) {
      patch.portraitPipeline = portraitPipelineFor(pipeline, portraits);
      patch.selectedComponents = withPortraitComponents(state.selectedComponents ?? [], portraits);
    }
  } else if (!portraits && had("portraits_route") && pipeline && pipeline.provider !== "disabled") {
    patch.portraitPipeline = portraitPipelineFor(pipeline, "disabled");
    patch.selectedComponents = withPortraitComponents(state.selectedComponents ?? [], "disabled");
  }

  const next = [...applied, ...loadKeysOf(state.accountDefaultKeys)];
  if (!sameSet(next, state.accountDefaultKeys ?? [])) patch.accountDefaultKeys = next;
  return Object.keys(patch).length ? patch : null;
}

/** The portrait pipeline for a provider, as the Workflows screen's own choice sets it. */
export function portraitPipelineFor(pipeline: PortraitPipelineState, provider: PortraitProviderId): PortraitPipelineState {
  const enabled = provider !== "disabled";
  const providerStatus = provider === "disabled" ? "not_selected" : provider === "local" ? "needs_hardware" : "needs_runpod";
  return { ...pipeline, enabled, provider, providerStatus, mcpRegistered: false, portraitsKeptFromRetiredCloud: false };
}

export function withPortraitComponents(selected: string[], provider: PortraitProviderId): string[] {
  return Array.from(new Set([...selected.filter((id) => !id.startsWith("workflow.portraits")), ...portraitComponentIdsFor(provider)]));
}

/**
 * A list default applied to the ticked ids: inside `universe` (the ids this
 * screen offers) exactly the account's ids are ticked, and every other tick
 * stays. Null when the account saved no list.
 */
export function tickedWithAccountList(ticked: readonly string[], universe: Iterable<string>, account: readonly string[] | null): string[] | null {
  if (!account) return null;
  const offered = new Set(universe);
  const wanted = account.filter((id) => offered.has(id));
  return [...ticked.filter((id) => !offered.has(id)), ...wanted];
}

/** The ids of a list default that this screen offers. */
export function accountListFor(preferences: Record<string, unknown>, key: "components" | "workflows", universe: Iterable<string>): string[] | null {
  const offered = new Set(universe);
  return readList(preferences, key, [...offered]);
}

/** The manifest fields the universes read. */
export interface ManifestPart { id: string; optional?: boolean; coding_environment?: unknown; dependencies?: string[] }

/** The optional parts a new mod shows as components: not a client file, not a workflow, not only a helper of another optional part. */
export function optionalComponentUniverse(components: readonly ManifestPart[], hiddenPrefixes: readonly string[] = []): string[] {
  const optional = new Set(components.filter((component) => component.optional).map((component) => component.id));
  const helpers = new Set(components.filter((component) => component.optional).flatMap((component) => component.dependencies ?? []).filter((id) => optional.has(id)));
  return components
    .filter((component) => component.optional && !component.coding_environment && !component.id.startsWith("workflow.") && !helpers.has(component.id) && !hiddenPrefixes.some((prefix) => component.id.startsWith(prefix)))
    .map((component) => component.id);
}

/** The optional workflows a new mod shows: 3D, Super Events and Live Tools, and any other that is not a helper or a portrait part. */
export function workflowUniverse(components: readonly ManifestPart[]): string[] {
  const workflows = components.filter((component) => component.optional && component.id.startsWith("workflow."));
  const helpers = new Set(workflows.flatMap((component) => (component.dependencies ?? []).filter((id) => id.startsWith("workflow."))));
  return workflows
    .filter((component) => !component.id.startsWith("workflow.portraits") && (!helpers.has(component.id) || component.id === "workflow.3d" || component.id === "workflow.super_events"))
    .map((component) => component.id);
}

/** The built-in names, and after them whatever else the loaded setup package offers, so a new part is never missing from a list. */
export function completeChoices(known: Choice[], offered: readonly string[], parts: readonly { id: string; display_name?: string }[]): Choice[] {
  return [...known, ...offered.filter((id) => !known.some((choice) => choice.id === id))
    .map((id) => ({ id, label: parts.find((part) => part.id === id)?.display_name ?? id }))];
}

/**
 * Whether a screen's value is the account's default, which the screen then says in one small line.
 * A list key compares the ticked ids inside `offered` (the ids the screen offers for it) with the saved list.
 */
export function isAccountDefault(preferences: Record<string, unknown>, keys: readonly string[] | undefined, key: FlowDefaultKey, value: string | readonly string[] | undefined, offered?: readonly string[]): boolean {
  if (!keys?.includes(key)) return false;
  if (key === "coding_client") return typeof value === "string" && readSetupDefault(preferences, key) === value;
  if (typeof value === "string" || value === undefined) return readChoice(preferences, key, DESKTOP_DEFAULT_VALUES[key as SingleKey] ?? []) === value;
  const saved = key === "extra_clients" ? (readSetupDefault(preferences, key, true) as string[] | null)?.filter((id) => !offered || offered.includes(id)) ?? null : readList(preferences, key, offered ?? [...value, ...ids(CODING_CLIENT_CHOICES), ...ids(COMPONENT_CHOICES), ...ids(WORKFLOW_CHOICES)]);
  return saved !== null && sameSet(saved, value.filter((id) => !offered || offered.includes(id)));
}
