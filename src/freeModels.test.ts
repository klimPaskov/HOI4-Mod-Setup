import { afterEach, describe, expect, it, vi } from "vitest";
import { freeBackAt, answeredByName, BEST_FREE_MODEL, freeModelHint, freeModelLabel, freeModelsFromOptions, parseFreeModels, readFreeModels, readOpenRouterFreeModels } from "./freeModels";

const LIST = { now: "openai/gpt-oss-20b", models: [
  { id: "google/gemma-4-26b-a4b-it", name: "Gemma 4 26B", host: "Cloudflare", good_at: "best answers", state: "used_up" },
  { id: "openai/gpt-oss-20b", name: "GPT-OSS 20B", host: "Cloudflare", good_at: "fastest", state: "ready" },
  { id: "z-ai/glm-5.3:free", name: "GLM 5.3", host: "OpenRouter", good_at: "large", state: "busy" },
] };
afterEach(() => vi.unstubAllGlobals());

describe("the free assistant's list", () => {
  it("names the model that answers now, the hosts and what is used up", () => {
    const list = parseFreeModels(LIST)!;
    expect(freeModelHint(list, BEST_FREE_MODEL)).toBe("GPT-OSS 20B answers now.");
    expect(freeModelHint({ ...list, now: null }, BEST_FREE_MODEL)).toMatch(/busy right now/);
    expect(freeModelHint({ models: [list.models[0]], now: null }, BEST_FREE_MODEL)).toMatch(/Used up for today/);
    expect(freeBackAt(new Date("2026-12-23T11:00:00Z"))).toMatch(/^It is back (today|tomorrow) at \d\d:\d\d\.$/);
    expect(list.models.map(freeModelLabel)).toEqual(["Gemma 4 26B (Cloudflare, best answers), used up for today", "GPT-OSS 20B (Cloudflare, fastest)", "GLM 5.3 (OpenRouter, large), busy right now"]);
    expect(answeredByName("z-ai/glm-5.3:free")).toBe("GLM 5.3");
    expect(answeredByName("maker/new-model:free")).toBe("new-model");
  });

  it("offers only its own choice, without a name, when the list cannot be read", async () => {
    for (const broken of [null, {}, { models: "x" }, { models: [{ id: "two words" }] }]) expect(parseFreeModels(broken)).toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const record = vi.fn();
    expect(await readFreeModels("https://relay.example/v1/chat/completions", record)).toBeNull();
    expect(record).toHaveBeenCalledWith("https://relay.example/v1/models", "failed");
  });

  it("reads the same list from the desktop core", () => {
    const list = freeModelsFromOptions(LIST.models.map(({ name, ...model }) => ({ ...model, display_name: name, is_default: model.id === LIST.now, default_reasoning_effort: "high", supported_reasoning_efforts: ["high"] })));
    expect(list).toEqual(parseFreeModels(LIST));
    expect(freeModelsFromOptions([])).toBeNull();
  });
});

it("lists OpenRouter's free models live, newest first, only those that can fill in a form", async () => {
  const free = { pricing: { prompt: "0", completion: "0" }, supported_parameters: ["structured_outputs"], architecture: { output_modalities: ["text"] } };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [
    { ...free, id: "a/old:free", created: 1 }, { ...free, id: "b/new:free", created: 2 }, { ...free, id: "openrouter/free", created: 3 },
    { ...free, id: "c/paid", pricing: { prompt: "0.1", completion: "0" } }, { ...free, id: "d/tools:free", supported_parameters: [] },
  ] }))));
  expect(await readOpenRouterFreeModels()).toEqual(["b/new:free", "a/old:free"]);
});
