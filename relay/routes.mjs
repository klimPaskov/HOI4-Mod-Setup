// The free models the relay may ask, and the race between them.
//
// A free model can be slow, full, or gone from one day to the next, so no single one may hold a user up. The relay
// asks the first; when it has not answered after a few seconds, or as soon as it fails, the next one is asked as
// well, and the first usable answer wins.

const OPENROUTER = "https://openrouter.ai/api/v1/chat/completions";
const GROQ = "https://api.groq.com/openai/v1/chat/completions";
const APP_URL = "https://hoops-mccann-dev.github.io/HOI4-Mod-Setup/";

/** Settings that keep a model from thinking at length: filling in a form is not a puzzle. */
function quiet(kind, model) {
  if (model.includes("gpt-oss")) return { reasoning_effort: "low" };
  if (kind === "openrouter") return { reasoning: { enabled: false } };
  if (kind === "groq") return { reasoning_effort: "none" };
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
    .filter(({ kind, model }) => model && ((kind === "workers-ai" && env.AI) || (kind === "openrouter" && env.OPENROUTER_API_KEY) || (kind === "groq" && env.GROQ_API_KEY)));
}

export class RouteError extends Error {
  /** `full` marks a limit that was reached, which the user is told apart from a fault. */
  constructor(message, full = false) {
    super(message);
    this.full = full;
  }
}

/** One question to one model: `{ content, finish, usage }`, or a RouteError. */
export async function ask(route, env, request, upstreamFetch, signal) {
  const input = { messages: request.messages, max_tokens: request.maxTokens, ...(request.format ? { response_format: request.format } : {}), ...quiet(route.kind, route.model) };
  let response;
  if (route.kind === "workers-ai") {
    try {
      response = await env.AI.run(route.model, input, { returnRawResponse: true, signal });
    } catch (error) {
      const message = String(error?.message ?? error);
      throw new RouteError(short(message), /neurons|limit|capacity|429/i.test(message));
    }
  } else {
    const groq = route.kind === "groq";
    const headers = { authorization: `Bearer ${groq ? env.GROQ_API_KEY : env.OPENROUTER_API_KEY}`, "content-type": "application/json", accept: "application/json" };
    if (!groq) Object.assign(headers, { "http-referer": APP_URL, "x-title": "HOI4 Agentic Setup" });
    const body = { model: route.model, ...input, ...(groq ? {} : { provider: { require_parameters: true } }) };
    try {
      // Workers accept only "follow" or "manual" here ("error" throws), so a redirect is held back and refused below.
      response = await upstreamFetch(groq ? GROQ : OPENROUTER, { method: "POST", headers, body: JSON.stringify(body), redirect: "manual", signal });
    } catch {
      throw new RouteError("could not be reached");
    }
  }
  if (response.status >= 300 && response.status < 400) throw new RouteError("answered with a redirect");
  const text = await response.text();
  if (!response.ok) throw new RouteError(`HTTP ${response.status}${reason(text)}`, response.status === 429 || response.status === 402 || /neurons/i.test(text));
  if (text.length > request.maxReply) throw new RouteError("the reply was too large");
  let reply;
  try {
    reply = JSON.parse(text);
  } catch {
    throw new RouteError("the reply was not JSON");
  }
  reply = reply?.choices ? reply : (reply?.result ?? reply);
  const choice = reply?.choices?.[0];
  if (choice?.finish_reason === "length") throw new RouteError("the answer was cut off");
  const raw = choice?.message?.content ?? reply?.response;
  const content = raw && typeof raw === "object" ? JSON.stringify(raw) : raw;
  if (typeof content !== "string" || !content.trim()) throw new RouteError("the reply was empty");
  return { content, usage: reply.usage };
}

/**
 * The first usable answer. `attempt(route, signal)` resolves with an answer or throws. The next route starts when a
 * route's `patience` (milliseconds, times `stretch`) passes without an answer, or as soon as one fails. Each has
 * `limit` milliseconds.
 */
export function race(routes, attempt, { limit, stretch = 1 }) {
  return new Promise((resolve, reject) => {
    const errors = [];
    const running = new Set();
    let next = 0;
    let timer;
    let done = false;
    const finish = (settle, value) => {
      done = true;
      clearTimeout(timer);
      for (const controller of running) controller.abort();
      settle(value);
    };
    const start = () => {
      clearTimeout(timer);
      if (done || next >= routes.length) return;
      const route = routes[next++];
      const controller = new AbortController();
      running.add(controller);
      let clock;
      const expired = new Promise((_, fail) => { clock = setTimeout(() => { fail(new RouteError("took too long")); controller.abort(); }, limit); });
      Promise.race([Promise.resolve().then(() => attempt(route, controller.signal)), expired]).then(
        (answer) => { if (!done) finish(resolve, { route, answer, errors }); },
        (error) => {
          errors.push({ route, message: error instanceof RouteError ? error.message : "failed", full: error?.full === true });
          running.delete(controller);
          if (done) return;
          if (next < routes.length) start();
          else if (running.size === 0) finish(reject, errors);
        },
      ).finally(() => clearTimeout(clock));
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
