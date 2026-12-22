// What the relay knows about each model it may ask: what people read, and what an answer uses.
//
// A better model needs only a line here, its place in ROUTES (wrangler.toml) and a deploy. The apps read the list
// from `GET /v1/models`, so no new version of them is needed.

/**
 * `neurons` is Cloudflare's price for a million tokens in and out, from
 * https://developers.cloudflare.com/workers-ai/platform/pricing/. A Workers AI model without it is never asked,
 * because its use could not be counted. `goodAt` is shown beside the name: a few words from our own measurements.
 */
const MODELS = {
  "@cf/google/gemma-4-26b-a4b-it": { name: "Gemma 4 26B", goodAt: "best answers, about 20 seconds", neurons: [9_091, 27_273] },
  "@cf/openai/gpt-oss-20b": { name: "GPT-OSS 20B", goodAt: "fastest, simpler texts", neurons: [18_182, 27_273] },
  "@cf/openai/gpt-oss-120b": { name: "GPT-OSS 120B", goodAt: "thorough, slower", neurons: [31_818, 68_182] },
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast": { name: "Llama 3.3 70B", goodAt: "quick, plain answers", neurons: [26_668, 204_805] },
  "z-ai/glm-5.3:free": { name: "GLM 5.3", goodAt: "large model, often busy" },
  "google/gemma-4-31b-it:free": { name: "Gemma 4 31B", goodAt: "good texts, often busy" },
};

const HOSTS = { "workers-ai": "Cloudflare", openrouter: "OpenRouter" };

export function neuronsOf(model) {
  return MODELS[model]?.neurons;
}

/** The ID the apps send and record: the provider's own, without Cloudflare's prefix. */
export function publicId(route) {
  return route.model.replace(/^@cf\//, "");
}

export function modelName(route) {
  return MODELS[route.model]?.name ?? publicId(route);
}

/**
 * The public list. `today` is the meter's state: the neurons used, and which models refused lately. `now` is the
 * model a person gets who leaves the choice to the relay.
 */
export function listModels(routes, today, neuronsADay) {
  // Cloudflare's free amount belongs to the account, so one used-up model there means all of them.
  const spent = today.neurons >= neuronsADay - 100 || routes.some((route) => route.kind === "workers-ai" && today.trouble?.[route.model] === "spent");
  const models = routes.map((route) => {
    const trouble = today.trouble?.[route.model];
    return {
      id: publicId(route),
      name: modelName(route),
      host: HOSTS[route.kind] ?? route.kind,
      good_at: MODELS[route.model]?.goodAt ?? "",
      state: trouble === "spent" || (route.kind === "workers-ai" && spent) ? "used_up" : trouble === "busy" ? "busy" : "ready",
    };
  });
  return { models, now: models.find(({ state }) => state === "ready")?.id ?? null };
}
