// The free setup assistant relay (Cloudflare Worker).
//
// HOI4 Agentic Setup's default assistant needs no account: the app sends one
// structured chat request here, and the relay asks free models for the answer.
// The first is a model on Cloudflare Workers AI, reached through the Worker's own
// binding. The others stand behind it (see routes.mjs). Provider keys are Worker
// secrets; they never reach the app, the page, or the repository.
//
// The relay accepts only the shape the app's core builds (model, messages,
// response_format), only the configured model, bounded sizes, and a few
// requests per minute from each address. Everything else is refused.

import { compactMessages, compactSchema, expandAnswer, parseObject, plainBreaks, readAnalysisRequest } from "./compact.mjs";
import { meter } from "./meter.mjs";
import { ask, race, readRoutes, RouteError, verdict } from "./routes.mjs";

const MAX_BODY_BYTES = 256 * 1024;
const MAX_MESSAGE_CHARS = 160_000;
const MAX_SCHEMA_BYTES = 48 * 1024;
const MAX_REPLY_CHARS = 1024 * 1024;
// When to give one model up, and all of them: a user gets an answer or a clear message in about half a minute.
const TIMING = { limit: 28_000, total: 34_000, prefer: 20_000 };
// An existing mod's evidence is up to forty times as long as a new mod's description.
const LONG_TIMING = { limit: 50_000, total: 80_000, prefer: 30_000, stretch: 1.5 };
const ROUTE = "/v1/chat/completions";

export { Meter } from "./meter.mjs";

export default {
  async fetch(request, env) {
    return handle(request, env, fetch);
  },
};

/** The relay with an injectable upstream `fetch`, for tests. */
export async function handle(request, env, upstreamFetch) {
  const origin = request.headers.get("origin");
  const allowed = allowedOrigins(env);
  // Desktop requests carry no Origin; a browser page must be the app's.
  if (origin !== null && !allowed.includes(origin)) return reply(403, "This page may not use the free assistant.", null);
  const cors = origin === null ? null : origin;
  const url = new URL(request.url);
  if (request.method === "OPTIONS") {
    if (url.pathname !== ROUTE || cors === null) return reply(404, "Not found.", cors);
    return new Response(null, { status: 204, headers: corsHeaders(cors, true) });
  }
  if (url.pathname !== ROUTE) return reply(404, "Not found.", cors);
  if (request.method !== "POST") return reply(405, "Use POST.", cors);
  const routes = readRoutes(env);
  if (routes.length === 0 || !env.MODEL) return reply(503, "The free assistant is not configured.", cors);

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
  const problem = checkBody(body, env.MODEL);
  if (problem) return reply(400, problem, cors);

  if (env.METER) {
    const visitor = request.headers.get("cf-connecting-ip") ?? "unknown";
    // A counter that fails must not lock everybody out: the limit per minute above still holds.
    const { ok } = await meter(env, { op: "visit", visitor }).catch(() => ({ ok: true }));
    if (!ok) return reply(429, "You have asked the free assistant very often. Try again in an hour, or choose another assistant.", cors);
  }

  const question = readQuestion(body);
  try {
    const { route, answer } = await race(routes, async (candidate, signal) => {
      const { content, usage } = await ask(candidate, env, question, upstreamFetch, signal);
      return { content: question.finish(content), usage };
    }, question.timing);
    const envelope = {
      id: `free-${crypto.randomUUID()}`,
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model: route.model,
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
    if (state === "spent") return reply(429, "The free assistant is used up for today. Fill in the details yourself or choose your own assistant now. It is back at 00:00 UTC.", cors);
    const reasons = errors.map(({ route, message }) => `${route.model} ${message}`).join("; ");
    return reply(502, `The free assistant is not available right now (${reasons}). Choose another assistant.`, cors);
  }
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
export function checkBody(body, model) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "The request must be a JSON object.";
  const extra = Object.keys(body).filter((key) => !["model", "messages", "response_format"].includes(key));
  if (extra.length > 0) return `Unsupported fields: ${extra.slice(0, 5).join(", ")}.`;
  if (body.model !== model) return `The free assistant only runs ${model}.`;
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
    headers["access-control-allow-methods"] = "POST, OPTIONS";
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
