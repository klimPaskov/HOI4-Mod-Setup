// The free setup assistant relay (Cloudflare Worker).
//
// HOI4 Agentic Setup's default assistant needs no account: the app sends one
// structured chat request here, and the relay asks free models for the answer.
// The first is a model on Cloudflare Workers AI, reached through the Worker's own
// binding. The others stand behind it (see routes.mjs). Provider keys are Worker
// secrets; they never reach the app, the page, or the repository.
//
// The relay accepts only the shape the app's core builds (model, messages,
// response_format), bounded sizes, and a few requests per minute from each
// address. Everything else is refused. The model may be one of the relay's own
// list (GET /v1/models). Any other name, such as the one an older app sends,
// means "the best one": the relay never asks a model outside its list.

import { compactMessages, compactSchema, expandAnswer, parseObject, plainBreaks, readAnalysisRequest } from "./compact.mjs";
import { meter, NEURONS_A_DAY } from "./meter.mjs";
import { listModels, modelName, publicId } from "./models.mjs";
import { ask, chosenFirst, race, readRoutes, RouteError, verdict } from "./routes.mjs";

const MAX_BODY_BYTES = 256 * 1024;
const MAX_MESSAGE_CHARS = 160_000;
const MAX_SCHEMA_BYTES = 48 * 1024;
const MAX_REPLY_CHARS = 1024 * 1024;
// When to give one model up, and all of them: the first model answers in 7 to 23 seconds,
// and with a second one a user has an answer or a clear message in under a minute.
const TIMING = { limit: 35_000, total: 55_000, prefer: 30_000 };
// An existing mod's evidence is up to forty times as long as a new mod's description.
const LONG_TIMING = { limit: 50_000, total: 90_000, prefer: 45_000, stretch: 1.5 };
const ROUTE = "/v1/chat/completions";
const LIST = "/v1/models";
// Tests with real models say so with this header and share a small part of the day (meter.mjs).
const TEST_HEADER = "x-free-assistant-test";
const MODEL_ID = /^[\w.:/-]{1,128}$/;

export { Meter } from "./meter.mjs";

export default {
  async fetch(request, env, ctx) {
    return handle(request, env, fetch, (work) => ctx.waitUntil(work));
  },
};

/** The relay with an injectable upstream `fetch`, for tests. `later` keeps work alive that the answer does not wait for. */
export async function handle(request, env, upstreamFetch, later = () => {}) {
  const origin = request.headers.get("origin");
  const allowed = allowedOrigins(env);
  // Desktop requests carry no Origin; a browser page must be the app's.
  if (origin !== null && !allowed.includes(origin)) return reply(403, "This page may not use the free assistant.", null);
  const cors = origin === null ? null : origin;
  const url = new URL(request.url);
  if (request.method === "OPTIONS") {
    if ((url.pathname !== ROUTE && url.pathname !== LIST) || cors === null) return reply(404, "Not found.", cors);
    return new Response(null, { status: 204, headers: corsHeaders(cors, true) });
  }
  if (url.pathname === LIST) return request.method === "GET" ? list(request, env, cors) : reply(405, "Use GET.", cors);
  if (url.pathname !== ROUTE) return reply(404, "Not found.", cors);
  if (request.method !== "POST") return reply(405, "Use POST.", cors);
  const routes = readRoutes(env);
  if (routes.length === 0) return reply(503, "The free assistant is not configured.", cors);

  if (env.RATE_LIMITER) {
    const key = request.headers.get("cf-connecting-ip") ?? "unknown";
    const { success } = await env.RATE_LIMITER.limit({ key });
    if (!success) return reply(429, "The free assistant is busy. Wait a minute and try again.", cors);
  }

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return reply(413, "The request is too large.", cors);
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return reply(413, "The request is too large.", cors);

  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400, "The request is not JSON.", cors);
  }
  const problem = checkBody(body);
  if (problem) return reply(400, problem, cors);

  if (env.METER) {
    const visitor = request.headers.get("cf-connecting-ip") ?? "unknown";
    // A counter that fails must not lock everybody out: the limit per minute above still holds.
    const { ok } = await meter(env, { op: "visit", visitor }).catch(() => ({ ok: true }));
    if (!ok) return reply(429, "You have asked the free assistant very often. Try again later, or choose another assistant.", cors);
  }

  const test = request.headers.has(TEST_HEADER);
  const question = { ...readQuestion(body), test };
  try {
    const { route, answer } = await race(chosenFirst(routes, body.model), async (candidate, signal) => {
      const { content, usage } = await ask(candidate, env, question, upstreamFetch, signal).catch((error) => {
        // Remembered for the public list. Writing it down must not hold up the next model.
        if (env.METER && (error?.state === "spent" || error?.state === "busy")) later(meter(env, { op: "trouble", model: candidate.model, state: error.state }).catch(() => {}));
        throw error;
      });
      return { content: question.finish(content), usage };
    }, question.timing);
    const envelope = {
      id: `free-${crypto.randomUUID()}`,
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      // The model that really answered. The app shows its name and writes it into the mod's record.
      model: publicId(route),
      model_name: modelName(route),
      choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: answer.content } }],
      ...(answer.usage ? { usage: answer.usage } : {}),
    };
    return new Response(JSON.stringify(envelope), {
      status: 200,
      headers: { "content-type": "application/json", "cache-control": "no-store", ...corsHeaders(cors, false) },
    });
  } catch (errors) {
    if (!Array.isArray(errors)) throw errors;
    // Never the user's fault and never their key: say which model refused and why, for the maintainer.
    const state = verdict(errors);
    if (state === "busy") return reply(429, "The free assistant is busy. Wait a minute and try again.", cors);
    if (state === "spent" && test) return reply(429, "The share of the day for tests is used up. Use the recorded answer (relay/recorded.mjs).", cors);
    if (state === "spent") return reply(429, "The free assistant is used up for now. Fill in the details yourself or choose your own assistant. It comes back during the day, often within a few hours.", cors);
    const reasons = errors.map(({ route, message }) => `${route.model} ${message}`).join("; ");
    return reply(502, `The free assistant is not available right now (${reasons}). Choose another assistant.`, cors);
  }
}

/** The models in their present order, for the app's choice. Asks no model, so it uses nothing of the day. */
async function list(request, env, cors) {
  if (env.RATE_LIMITER) {
    const { success } = await env.RATE_LIMITER.limit({ key: `list:${request.headers.get("cf-connecting-ip") ?? "unknown"}` });
    if (!success) return reply(429, "Wait a minute and try again.", cors);
  }
  const today = env.METER ? await meter(env, { op: "today" }).catch(() => null) : null;
  const known = listModels(readRoutes(env), { neurons: today?.neurons ?? 0, trouble: today?.trouble }, NEURONS_A_DAY);
  return new Response(JSON.stringify(known), {
    status: 200,
    headers: { "content-type": "application/json", "cache-control": "max-age=30", ...corsHeaders(cors, false) },
  });
}

/** What to ask the models, and how to turn a model's text into the answer the app expects. */
export function readQuestion(body) {
  const analysis = readAnalysisRequest(body);
  if (analysis) {
    return {
      messages: compactMessages(analysis),
      format: { type: "json_schema", json_schema: { name: "mod_setup", strict: true, schema: compactSchema(analysis) } },
      maxReply: MAX_REPLY_CHARS,
      timing: analysis.input.evidence.length > 0 ? LONG_TIMING : TIMING,
      finish(content) {
        const { answer, problem } = expandAnswer(parseObject(content), analysis);
        if (problem) throw new RouteError(`gave an unusable answer: ${problem}`);
        return JSON.stringify(answer);
      },
    };
  }
  const required = body.response_format?.json_schema?.schema?.required ?? [];
  return {
    messages: body.messages.map(({ role, content }) => ({ role, content })),
    format: body.response_format,
    maxReply: MAX_REPLY_CHARS,
    timing: TIMING,
    finish(content) {
      if (!body.response_format) return content;
      const value = parseObject(content);
      if (!value || required.some((key) => !(key in value))) throw new RouteError("gave an unusable answer: fields are missing");
      for (const [key, text] of Object.entries(value)) if (typeof text === "string") value[key] = plainBreaks(text);
      return JSON.stringify(value);
    },
  };
}

/** The reason a request body is refused, or null. */
export function checkBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "The request must be a JSON object.";
  const extra = Object.keys(body).filter((key) => !["model", "messages", "response_format"].includes(key));
  if (extra.length > 0) return `Unsupported fields: ${extra.slice(0, 5).join(", ")}.`;
  if (typeof body.model !== "string" || !MODEL_ID.test(body.model)) return "The model must be a model ID.";
  const { messages } = body;
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 4) return "Send one to four messages.";
  for (const message of messages) {
    if (!message || typeof message !== "object" || Array.isArray(message)) return "Each message must be an object.";
    if (Object.keys(message).some((key) => key !== "role" && key !== "content")) return "Messages carry only a role and text.";
    if (message.role !== "system" && message.role !== "user") return "Only system and user messages are accepted.";
    if (typeof message.content !== "string" || message.content.length === 0 || message.content.length > MAX_MESSAGE_CHARS) return "Each message must be bounded text.";
  }
  if (body.response_format !== undefined) {
    const format = body.response_format;
    if (!format || format.type !== "json_schema" || typeof format.json_schema !== "object" || format.json_schema === null) return "Only a JSON Schema response format is accepted.";
    if (JSON.stringify(format).length > MAX_SCHEMA_BYTES) return "The response schema is too large.";
  }
  return null;
}

function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function corsHeaders(origin, preflight) {
  if (origin === null) return {};
  const headers = { "access-control-allow-origin": origin, vary: "Origin" };
  if (preflight) {
    headers["access-control-allow-methods"] = "GET, POST, OPTIONS";
    headers["access-control-allow-headers"] = "content-type, accept";
    headers["access-control-max-age"] = "600";
  }
  return headers;
}

function reply(status, message, origin) {
  return new Response(JSON.stringify({ error: { message } }), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...corsHeaders(origin, false) },
  });
}
