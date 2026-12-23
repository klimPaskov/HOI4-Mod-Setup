// The free assistant's models. The relay chooses the best one and publishes its list, so no model is named in the
// code: a better one tomorrow needs no new version. The desktop app reads the list through its core, the page itself.

import freeAssistantConfig from "./free-assistant.json";
import type { AiModelOption } from "./types";

/** The ID of the free route, which leaves the choice to the relay. Every version writes it into the mod's lock, so it stays. */
export const BEST_FREE_MODEL: string = freeAssistantConfig.model;
/** OpenRouter's own choice among its free models, for people with their own key. */
export const OPENROUTER_ANY_FREE = "openrouter/free";
const MODEL_ID = /^[\w.:/-]{1,128}$/;

export interface FreeModel {
  id: string;
  name: string;
  host: string;
  goodAt: string;
  state: "ready" | "busy" | "used_up";
}

export interface FreeModelList {
  models: FreeModel[];
  /** The model that answers now when the relay chooses. */
  now: string | null;
}

/** Names seen in a list, so that a later screen can name the model that answered. */
const names = new Map<string, string>();

function keep(list: FreeModelList): FreeModelList {
  for (const { id, name } of list.models) names.set(id, name);
  return list;
}

const stateOf = (value: unknown): FreeModel["state"] => value === "busy" || value === "used_up" ? value : "ready";

/** The list as the desktop core hands it over. */
export function freeModelsFromOptions(options: AiModelOption[]): FreeModelList | null {
  const models = options.filter(({ id, host }) => id !== BEST_FREE_MODEL && host);
  if (models.length === 0) return null;
  return keep({
    models: models.map((model) => ({ id: model.id, name: model.display_name, host: model.host ?? "", goodAt: model.good_at ?? "", state: stateOf(model.state) })),
    now: models.find((model) => model.is_default)?.id ?? null,
  });
}

/** The list as the relay sends it, or null when it is not one. */
export function parseFreeModels(value: unknown): FreeModelList | null {
  const { models, now } = (value ?? {}) as { models?: unknown; now?: unknown };
  if (!Array.isArray(models)) return null;
  const text = (item: unknown) => typeof item === "string" ? item.slice(0, 80) : "";
  const known = models.slice(0, 20).flatMap((entry: Record<string, unknown> | null) => {
    const id = text(entry?.id);
    return entry && MODEL_ID.test(id) ? [{ id, name: text(entry.name) || id, host: text(entry.host), goodAt: text(entry.good_at), state: stateOf(entry.state) }] : [];
  });
  return known.length === 0 ? null : keep({ models: known, now: known.some(({ id }) => id === now) ? now as string : null });
}

/** The first choice: the relay picks. */
export const BEST_FREE_LABEL = "Best free model, chosen for you";

/** When the shared free amount is new: at 00:00 UTC, said in the reader's own time. */
export function freeBackAt(now: Date = new Date()): string {
  const midnight = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const time = `${String(midnight.getHours()).padStart(2, "0")}:${String(midnight.getMinutes()).padStart(2, "0")}`;
  return `It is back ${midnight.getDate() === now.getDate() ? "today" : "tomorrow"} at ${time}.`;
}

/** The relay's own word for a day whose free amount is gone. Any other limit passes within minutes. */
export const FREE_USED_UP = /used up for today/i;

/** One visitor's own limit, which keeps the day fair for the others. */
export const FREE_OFTEN = /asked the free assistant very often/i;

/** The line under the choice: which model answers now, or what happens with a chosen one. */
export function freeModelHint(list: FreeModelList, chosen: string): string {
  if (list.models.every(({ state }) => state === "used_up")) return `Used up for today. ${freeBackAt()}`;
  if (chosen !== BEST_FREE_MODEL) return "If this one cannot answer, the next best does.";
  const now = list.models.find(({ id }) => id === list.now)?.name;
  return now ? `${now} answers now.` : "All models are busy right now. Try again in a few minutes.";
}

export function freeModelLabel(model: FreeModel): string {
  const about = [model.host, model.goodAt].filter(Boolean).join(", ");
  const state = model.state === "used_up" ? ", used up for today" : model.state === "busy" ? ", busy right now" : "";
  return `${model.name}${about ? ` (${about})` : ""}${state}`;
}

/** The name of the model that answered. An ID that no list explained is shown without its maker. */
export function answeredByName(id: string | null | undefined): string {
  if (!id) return "";
  return names.get(id) ?? id.replace(/^.*\//, "").replace(/:free$/, "");
}

/** Hears each request, for the page's own list of what it contacted. */
type Recorder = (url: string, status: number | "failed") => void;

async function readJson(url: string, wait: number, record?: Recorder): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), wait);
  try {
    const response = await fetch(url, { signal: controller.signal, redirect: "error", credentials: "omit", referrerPolicy: "no-referrer" });
    record?.(url, response.status);
    return response.ok ? await response.json() : null;
  } catch {
    record?.(url, "failed");
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The relay's list beside its chat address. Null when it cannot be read: then only the first choice is offered. */
export async function readFreeModels(endpoint: string, record?: Recorder): Promise<FreeModelList | null> {
  return parseFreeModels(await readJson(endpoint.replace(/\/chat\/completions$/, "/models"), 8_000, record));
}

/** OpenRouter's free models that can answer in a fixed form, newest first, read live. Empty when it cannot be read. */
export async function readOpenRouterFreeModels(record?: Recorder): Promise<string[]> {
  const value = await readJson("https://openrouter.ai/api/v1/models", 15_000, record) as { data?: Array<{ id?: unknown; created?: number; pricing?: Record<string, string>; supported_parameters?: string[]; architecture?: { output_modalities?: string[] } }> } | null;
  if (!Array.isArray(value?.data)) return [];
  return value.data
    .filter((model) => typeof model.id === "string" && MODEL_ID.test(model.id) && model.id !== OPENROUTER_ANY_FREE
      && Number(model.pricing?.prompt) === 0 && Number(model.pricing?.completion) === 0
      && model.supported_parameters?.includes("structured_outputs") && !model.architecture?.output_modalities?.includes("audio"))
    .sort((left, right) => (right.created ?? 0) - (left.created ?? 0))
    .map((model) => model.id as string);
}
