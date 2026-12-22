// The free models the relay may ask, and the race between them.
//
// A free model can be slow, full, or gone from one day to the next, so no single one may hold a user up. The relay
// asks the first; when it has not answered after a few seconds, or as soon as it fails, the next one is asked as
// well, and the first usable answer wins.

import { meter } from "./meter.mjs";

const OPENROUTER = "https://openrouter.ai/api/v1/chat/completions";
const GROQ = "https://api.groq.com/openai/v1/chat/completions";
const APP_URL = "https://hoops-mccann-dev.github.io/HOI4-Mod-Setup/";

// Neurons for a million tokens in and out, from https://developers.cloudflare.com/workers-ai/platform/pricing/.
// A model that is not listed is never asked, because its use could not be counted.
const NEURONS = {
  "@cf/google/gemma-4-26b-a4b-it": [9_091, 27_273],
  "@cf/openai/gpt-oss-20b": [18_182, 27_273],
  "@cf/openai/gpt-oss-120b": [31_818, 68_182],
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast": [26_668, 204_805],
};

/** Settings that keep a model from thinking at length: filling in a form is not a puzzle. */
function quiet(kind, model) {
  if (model.includes("gpt-oss")) return { reasoning_effort: "low" };
  // Some hosts refuse to switch thinking off, so those models get the lowest level.
  if (kind === "openrouter") return { reasoning: /glm-5/.test(model) ? { effort: "low" } : { enabled: false } };
  if (kind === "groq") return { reasoning_effort: "none" };
  if (model.includes("llama")) return {};
  return { chat_template_kwargs: { enable_thinking: false } };
}

/**
 * `ROUTES` as a list, in order, without those whose binding or key is missing. An entry is `<kind>:<model>|<seconds>`:
 * the kind is workers-ai, openrouter or groq, and the seconds say how long to wait before the next model is asked too.
 */
export function readRoutes(env) {
  return String(env.ROUTES ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [address, seconds] = entry.split("|");
      const colon = address.indexOf(":");
      return { kind: address.slice(0, colon), model: address.slice(colon + 1), patience: (Number(seconds) || 10) * 1000 };
    })
    .filter(({ kind, model }) => model && ((kind === "workers-ai" && env.AI && env.METER && NEURONS[model]) || (kind === "openrouter" && env.OPENROUTER_API_KEY && isFree(model)) || (kind === "groq" && env.GROQ_API_KEY)));
}

/**
 * The most a model may write. The answer needs 500 to 1,300 tokens, so a model that has lost its way ends early
 * and the next one is asked. A model that thinks first needs room for that.
 */
function tokenLimit(model) {
  return /gpt-oss|glm-5/.test(model) ? 6_144 : 1_800;
}

/** Only OpenRouter's free models, so that the account's credit is never touched. */
function isFree(model) {
  return /^[\w.-]+\/[\w.-]+:free$/.test(model);
}

export class RouteError extends Error {
  /** `state`: "spent" when the day's free amount is used up, "busy" when it may work again in a minute, otherwise a fault. */
  constructor(message, state = "fault") {
    super(message);
    this.state = state;
  }
}

/** "spent" when a provider says that a daily amount is used up. Any other limit passes within a minute or so. */
function limitState(text) {
  return /neurons|daily free allocation|per[- ]day|\((?:RPD|TPD)\)/i.test(text) ? "spent" : undefined;
}

/** Count a coming answer. The counter gets a second try: right after a deploy its first call can fail. */
async function reserve(env, neurons) {
  for (const pause of [0, 300]) {
    await new Promise((resolve) => setTimeout(resolve, pause));
    try {
      return await meter(env, { op: "reserve", neurons });
    } catch {
      // try once more, then give up
    }
  }
  throw new RouteError("could not be counted", "busy");
}

/**
 * What all refusals together mean for the user. "spent" only when Workers AI, which carries the day, is really used
 * up: whatever is wrong with the providers behind it, waiting a minute would not help then.
 */
export function verdict(errors) {
  const main = errors.filter(({ route }) => route.kind === "workers-ai");
  if ((main.length > 0 ? main : errors).every(({ state }) => state === "spent")) return "spent";
  return errors.some(({ state }) => state === "fault") ? "fault" : "busy";
}

/** One question to one model: `{ content, finish, usage }`, or a RouteError. */
export async function ask(route, env, request, upstreamFetch, signal) {
  const maxTokens = tokenLimit(route.model);
  // Google's host takes "some JSON object" but no schema, so there the schema stands in the question.
  const loose = route.kind === "openrouter" && route.model.startsWith("google/") && request.format?.type === "json_schema";
  const messages = loose ? [...request.messages, { role: "user", content: `Answer with one JSON object that matches this schema:\n${JSON.stringify(request.format.json_schema.schema)}` }] : request.messages;
  const format = loose ? { type: "json_object" } : request.format;
  const input = { messages, max_tokens: maxTokens, ...(format ? { response_format: format } : {}), ...quiet(route.kind, route.model) };
  let response;
  let reserved = 0;
  if (route.kind === "workers-ai") {
    // Count a usual answer (1,500 tokens) first, and put the true figure in its place when the answer is there. One
    // that was broken off stays counted like that. The meter stops 1,000 neurons early, which covers longer ones.
    const [tokensIn, tokensOut] = NEURONS[route.model];
    const characters = JSON.stringify(input).length;
    reserved = Math.ceil((characters / 3 * tokensIn + 1_500 * tokensOut) / 1_000_000);
    if (!(await reserve(env, reserved)).ok) throw new RouteError("has no free allowance left today", "spent");
    try {
      response = await env.AI.run(route.model, input, { returnRawResponse: true, signal });
    } catch (error) {
      const message = String(error?.message ?? error);
      throw new RouteError(short(message), limitState(message) ?? (/limit|capacity|overload|429/i.test(message) ? "busy" : "fault"));
    }
  } else {
    const groq = route.kind === "groq";
    const headers = { authorization: `Bearer ${groq ? env.GROQ_API_KEY : env.OPENROUTER_API_KEY}`, "content-type": "application/json", accept: "application/json" };
    if (!groq) Object.assign(headers, { "http-referer": APP_URL, "x-title": "HOI4 Agentic Setup" });
    const body = { model: route.model, ...input, ...(groq ? {} : { provider: { require_parameters: true, data_collection: "deny", max_price: { prompt: 0, completion: 0 } } }) };
    try {
      // Workers accept only "follow" or "manual" here ("error" throws), so a redirect is held back and refused below.
      response = await upstreamFetch(groq ? GROQ : OPENROUTER, { method: "POST", headers, body: JSON.stringify(body), redirect: "manual", signal });
    } catch {
      throw new RouteError("could not be reached");
    }
  }
  if (response.status >= 300 && response.status < 400) throw new RouteError("answered with a redirect");
  const text = await response.text();
  if (!response.ok) throw new RouteError(`HTTP ${response.status}${reason(text)}`, limitState(text) ?? (response.status === 429 || response.status === 503 ? "busy" : "fault"));
  if (text.length > request.maxReply) throw new RouteError("the reply was too large");
  let reply;
  try {
    reply = JSON.parse(text);
  } catch {
    throw new RouteError("the reply was not JSON");
  }
  reply = reply?.choices ? reply : (reply?.result ?? reply);
  if (reserved > 0 && Number.isFinite(reply?.usage?.completion_tokens)) {
    const [tokensIn, tokensOut] = NEURONS[route.model];
    const used = Math.ceil(reply.usage.neurons ?? (reply.usage.prompt_tokens * tokensIn + reply.usage.completion_tokens * tokensOut) / 1_000_000);
    await meter(env, { op: "settle", reserved, neurons: used }).catch(() => {});
  }
  const choice = reply?.choices?.[0];
  if (choice?.finish_reason === "length") throw new RouteError("the answer was cut off");
  const raw = choice?.message?.content ?? reply?.response;
  const content = raw && typeof raw === "object" ? JSON.stringify(raw) : raw;
  if (typeof content !== "string" || !content.trim()) throw new RouteError("the reply was empty");
  return { content, usage: reply.usage };
}

/**
 * The best answer in time. `attempt(route, signal)` resolves with an answer or throws. The next route starts when a
 * route's `patience` (milliseconds, times `stretch`) passes without an answer, or as soon as one fails. Each has
 * `limit` milliseconds, and all of them together `total`. The routes stand in order of quality: an answer from a
 * later one waits until `prefer` milliseconds after the start for an earlier one that is still at work.
 */
export function race(routes, attempt, { limit, total = 2 * limit, prefer = 0, stretch = 1 }) {
  return new Promise((resolve, reject) => {
    const began = Date.now();
    const errors = [];
    const running = new Map();
    let next = 0;
    let timer;
    let waiting;
    let best = null;
    let done = false;
    const finish = (settle, value) => {
      done = true;
      clearTimeout(timer);
      clearTimeout(waiting);
      clearTimeout(end);
      for (const { controller } of running.values()) controller.abort();
      settle(value);
    };
    const accept = () => finish(resolve, { ...best, errors });
    const end = setTimeout(() => {
      if (best) accept();
      else finish(reject, [...errors, ...[...running.values()].map(({ route }) => ({ route, message: "took too long", state: "fault" }))]);
    }, total);
    const start = () => {
      clearTimeout(timer);
      if (done || best || next >= routes.length) return;
      const rank = next++;
      const route = routes[rank];
      const controller = new AbortController();
      running.set(rank, { route, controller });
      let clock;
      const expired = new Promise((_, fail) => { clock = setTimeout(() => { fail(new RouteError("took too long")); controller.abort(); }, limit); });
      Promise.race([Promise.resolve().then(() => attempt(route, controller.signal)), expired]).then(
        (answer) => {
          running.delete(rank);
          if (!best || rank < best.rank) best = { rank, route, answer };
        },
        (error) => {
          running.delete(rank);
          errors.push({ route, message: error instanceof RouteError ? error.message : "failed", state: error?.state ?? "fault" });
        },
      ).finally(() => {
        clearTimeout(clock);
        if (done) return;
        if (best) {
          const left = began + prefer - Date.now();
          if (left <= 0 || ![...running.keys()].some((other) => other < best.rank)) accept();
          else waiting ??= setTimeout(accept, left);
        } else if (next < routes.length) start();
        else if (running.size === 0) finish(reject, errors);
      });
      if (next < routes.length) timer = setTimeout(start, route.patience * stretch);
    };
    start();
  });
}

function short(text) {
  return text.replace(/\s+/g, " ").trim().slice(0, 240);
}

/** A provider's own short reason for a refusal (never the request or a key), so that a setup fault can be found. */
export function reason(text) {
  try {
    const body = JSON.parse(text);
    const message = body?.error?.message ?? body?.errors?.[0]?.message ?? body?.message;
    if (typeof message === "string" && message.trim()) return `: ${short(message)}`;
  } catch {
    // not JSON
  }
  return "";
}
