import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkRoutes } from "./check-routes.mjs";
import { compactMessages, expandAnswer, KEYS, parseObject, readAnalysisRequest, shortCoverage } from "./compact.mjs";
import { Meter, NEURONS_A_DAY, TEST_NEURONS_A_DAY, VISITS_AN_HOUR } from "./meter.mjs";
import { listModels } from "./models.mjs";
import { recordedRelay } from "./recorded.mjs";
import { race, readRoutes } from "./routes.mjs";
import { checkBody, handle } from "./worker.mjs";

const MODEL = "nvidia/nemotron-3.5-super-vl:free";
const ORIGIN = "https://hoops-mccann-dev.github.io";
const KEY = ["sk", "or", "v1", "relay-test"].join("-");
const env = (extra = {}) => ({ OPENROUTER_API_KEY: KEY, MODEL, ROUTES: `openrouter:${MODEL}`, ALLOWED_ORIGINS: ORIGIN, ...extra });
const envelope = (content, extra = {}) => JSON.stringify({ choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content) }, finish_reason: "stop", ...extra }] });
const DRAFT = envelope({ description: "A mod." });
const body = (extra = {}) => ({
  model: MODEL,
  messages: [{ role: "system", content: "Return JSON." }, { role: "user", content: "A mod." }],
  response_format: { type: "json_schema", json_schema: { name: "mod_description", strict: true, schema: { type: "object", required: ["description"] } } },
  ...extra,
});

function post(payload, headers = {}) {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload);
  return new Request("https://relay.example/v1/chat/completions", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: text });
}

function upstreamReturning(status, text, calls = []) {
  return async (url, init) => {
    calls.push({ url, init });
    return new Response(text, { status, headers: { "content-type": "application/json" } });
  };
}

test("the upstream call uses only fetch options the Workers runtime accepts", async () => {
  const calls = [];
  await handle(post(body(), { origin: ORIGIN }), env(), upstreamReturning(200, DRAFT, calls));
  // Workers throw on any other redirect mode ("error"), which showed up only once deployed.
  assert.ok(["follow", "manual"].includes(calls[0].init.redirect));
});

test("a refusal from a model provider carries its short reason", async () => {
  const response = await handle(post(body(), { origin: ORIGIN }), env(), upstreamReturning(404, '{"error":{"message":"No endpoints found matching your data policy"}}', []));
  assert.equal(response.status, 502);
  assert.match(await response.text(), /HTTP 404: No endpoints found matching your data policy/);
  const plain = await handle(post(body(), { origin: ORIGIN }), env(), upstreamReturning(500, "not json", []));
  assert.match(await plain.text(), /HTTP 500\)/);
});

test("desktop requests without an Origin are served without CORS headers", async () => {
  const response = await handle(post(body()), env(), upstreamReturning(200, DRAFT));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});

test("other pages, routes, and methods are refused before the upstream is called", async () => {
  const calls = [];
  const upstream = upstreamReturning(200, DRAFT, calls);
  assert.equal((await handle(post(body(), { origin: "https://evil.example" }), env(), upstream)).status, 403);
  assert.equal((await handle(new Request("https://relay.example/v1/keys"), env(), upstream)).status, 404);
  assert.equal((await handle(new Request("https://relay.example/v1/chat/completions"), env(), upstream)).status, 405);
  assert.equal((await handle(post(body()), env({ OPENROUTER_API_KEY: "" }), upstream)).status, 503);
  assert.equal(calls.length, 0);
});

test("the CORS preflight names only what the app sends", async () => {
  const response = await handle(new Request("https://relay.example/v1/chat/completions", { method: "OPTIONS", headers: { origin: ORIGIN } }), env(), upstreamReturning(200, DRAFT));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-methods"), "GET, POST, OPTIONS");
  assert.equal(response.headers.get("access-control-allow-headers"), "content-type, accept");
});

test("bodies outside the reviewed shape are refused", () => {
  assert.equal(checkBody(body()), null);
  assert.equal(checkBody({ model: MODEL, messages: [{ role: "user", content: "x" }] }), null);
  assert.match(checkBody(body({ model: "has space" })), /model ID/);
  assert.match(checkBody(body({ model: undefined })), /model ID/);
  assert.match(checkBody(body({ tools: [] })), /Unsupported fields: tools/);
  assert.match(checkBody(body({ stream: true })), /Unsupported fields: stream/);
  assert.match(checkBody(body({ messages: [] })), /one to four/);
  assert.match(checkBody(body({ messages: Array(5).fill({ role: "user", content: "x" }) })), /one to four/);
  assert.match(checkBody(body({ messages: [{ role: "assistant", content: "x" }] })), /system and user/);
  assert.match(checkBody(body({ messages: [{ role: "user", content: "x", name: "y" }] })), /only a role/);
  assert.match(checkBody(body({ messages: [{ role: "user", content: "x".repeat(160_001) }] })), /bounded/);
  assert.match(checkBody(body({ response_format: { type: "text" } })), /JSON Schema/);
  assert.match(checkBody(body({ response_format: { type: "json_schema", json_schema: { schema: "x".repeat(50_000) } } })), /too large/);
  assert.match(checkBody([]), /object/);
});

test("oversized and malformed requests are refused", async () => {
  const upstream = upstreamReturning(200, DRAFT);
  assert.equal((await handle(post("x".repeat(256 * 1024 + 1)), env(), upstream)).status, 413);
  assert.equal((await handle(post("{not json"), env(), upstream)).status, 400);
});

test("rate limits apply per address before any upstream call", async () => {
  const calls = [];
  const keys = [];
  const limiter = { limit: async ({ key }) => { keys.push(key); return { success: false }; } };
  const response = await handle(post(body(), { "cf-connecting-ip": "203.0.113.9" }), env({ RATE_LIMITER: limiter }), upstreamReturning(200, DRAFT, calls));
  assert.equal(response.status, 429);
  assert.deepEqual(keys, ["203.0.113.9"]);
  assert.equal(calls.length, 0);
});

test("the deployed relay serves every page that hosts the web edition, and no other", async () => {
  const toml = readFileSync(new URL("./wrangler.toml", import.meta.url), "utf8");
  const ALLOWED_ORIGINS = toml.match(/^ALLOWED_ORIGINS = "(.*)"$/m)[1];
  const ask = (origin) => handle(post(body(), { origin }), env({ ALLOWED_ORIGINS }), upstreamReturning(200, DRAFT, []));
  for (const origin of ["https://hoi4factory.app", "https://www.hoi4factory.app", "https://hoops-mccann-dev.github.io"]) {
    const response = await ask(origin);
    assert.equal(response.status, 200, origin);
    assert.equal(response.headers.get("access-control-allow-origin"), origin);
  }
  assert.equal((await ask("https://hoi4factory.app.evil.example")).status, 403);
});

test("forwards the wand's request with the secret key and the configured route only", async () => {
  const calls = [];
  const response = await handle(post(body(), { origin: ORIGIN }), env(), upstreamReturning(200, DRAFT, calls));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), ORIGIN);
  const reply = await response.json();
  assert.deepEqual(JSON.parse(reply.choices[0].message.content), { description: "A mod." });
  assert.equal(reply.choices[0].finish_reason, "stop");
  assert.equal(reply.model, MODEL);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(calls[0].init.headers.authorization, `Bearer ${KEY}`);
  assert.equal(calls[0].init.redirect, "manual");
  const sent = JSON.parse(calls[0].init.body);
  assert.deepEqual(sent.messages, body().messages);
  assert.deepEqual(sent.reasoning, { enabled: false });
  assert.equal(sent.model, MODEL);
});

test("failures name the model and the reason, never the key or the user's credentials", async () => {
  for (const [status, expected] of [[401, 502], [403, 502], [402, 502], [429, 429], [500, 502], [302, 502]]) {
    const response = await handle(post(body()), env(), upstreamReturning(status, '{"error":{"message":"Key limit exceeded"}}'));
    assert.equal(response.status, expected, String(status));
    const text = await response.text();
    assert.ok(!text.includes(KEY));
    if (status === 403) assert.match(text, /not available right now \(.*HTTP 403: Key limit exceeded\)/);
  }
  const unreachable = await handle(post(body()), env(), async () => { throw new Error("down"); });
  assert.equal(unreachable.status, 502);
  assert.match(await unreachable.text(), /could not be reached/);
});

// The app's setup request, as crates/hoi4-setup-core/src/analysis.rs writes it.
const SHA = "a".repeat(64);
const INPUT = {
  analysis_purpose: null,
  brief: "Lakes of iron: a 1936 lake republic with a focus tree.",
  constraints: { component_registry: { component_ids: ["core.agents", "runtime.codex.skills", "workflow.3d"], manifest_sha256: SHA, source_revision: "b".repeat(40) }, requested_mod_name: "Lakes of Iron" },
  evidence: [],
  mode: "new_project_identity",
};
const analysisBody = (input = INPUT, after = "") => ({
  model: MODEL,
  messages: [{ role: "system", content: "Return only one JSON object." }, { role: "user", content: `Interpret this.\n\ninput_sha256=${SHA}\ninput=${JSON.stringify(input)}${after}` }],
  response_format: { type: "json_schema", json_schema: { name: "project_analysis", strict: true, schema: { type: "object" } } },
});
const item = (value, extra = {}) => ({ value, why: "It fits the mod.", confidence: 0.9, ...extra });
const SHORT = {
  summary: "A lake republic in 1936.",
  display_name: item("Another name"), project_id: item("lakesofiron"), script_prefix: item("loi"), primary_namespace: item("lakes_of_iron"),
  project_description: item("A lake republic rises in 1936."), agents_profile: item("Keep the focus tree\nsmall."), localisation_convention: item("English keys start with loi_."), documentation_convention: item("Document each focus."),
  descriptor_tags: item(["national focuses", "Lakes"]), folder_profile: item(["events/", "../secret", ".git/hooks", "common/national_focus", "events"]),
  components: [{ id: "workflow.3d", why: "Ships." }, { id: "made.up", why: "No." }, { id: "runtime.codex.skills", why: "No." }],
  warnings: [],
};
const ONE = "@cf/google/gemma-4-26b-a4b-it";
const TWO = "@cf/openai/gpt-oss-20b";
const ONE_ID = "google/gemma-4-26b-a4b-it";
const TWO_ID = "openai/gpt-oss-20b";
const ROUTES = `workers-ai:${ONE},workers-ai:${TWO},openrouter:c/three:free`;
function counters(now) {
  const kept = new Map();
  const storage = { get: async (key) => structuredClone(kept.get(key)), put: async (key, value) => { kept.set(key, structuredClone(value)); }, deleteAll: async () => kept.clear() };
  const object = new Meter({ storage });
  if (now) object.now = now;
  return { kept, idFromName: (name) => name, get: () => ({ fetch: (url, init) => object.fetch(new Request(url, init)) }) };
}
const ai = (run) => ({ run: async (model, input, options) => { const [status, text] = await run(model, input, options); return new Response(text, { status }); } });

test("the setup request is asked in its short form and answered in the app's full form", async () => {
  const calls = [];
  const AI = ai(async (model, input) => { calls.push({ model, input }); return [200, envelope(SHORT)]; });
  const response = await handle(post(analysisBody()), env({ AI, METER: counters(), ROUTES }), upstreamReturning(500, "{}"));
  assert.equal(response.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, ONE);
  assert.deepEqual(calls[0].input.chat_template_kwargs, { enable_thinking: false });
  const sent = calls[0].input.messages.map((message) => message.content).join("\n");
  assert.match(sent, /Lakes of iron: a 1936 lake republic/);
  assert.match(sent, /workflow\.3d/);
  assert.ok(!sent.includes("runtime.codex.skills") && !sent.includes(SHA));
  const answer = JSON.parse((await response.json()).choices[0].message.content);
  const value = (key) => answer.proposals.find((proposal) => proposal.key === key).value;
  assert.equal(answer.schema_version, "1.0.0");
  assert.equal(answer.mode, INPUT.mode);
  assert.equal(answer.input_sha256, SHA);
  assert.equal(answer.proposals.length, 10);
  assert.equal(value("display_name"), "Lakes of Iron");
  assert.equal(value("project_id"), "lakes_of_iron");
  assert.equal(value("agents_profile"), "Keep the focus tree small.");
  assert.deepEqual(value("descriptor_tags"), ["National Focuses"]);
  assert.deepEqual(value("folder_profile"), ["events", "common/national_focus"]);
  assert.deepEqual(answer.component_recommendations.map((entry) => entry.component_id), ["workflow.3d"]);
});

test("evidence references outside the supplied ones are dropped, and a correction reaches the model", () => {
  const input = { ...INPUT, mode: "existing_project_semantics", evidence: [{ reference: "scan.events", path: "events/a.txt", excerpt: "namespace = lake", excerpt_sha256: SHA }] };
  const request = readAnalysisRequest(analysisBody(input, "\n\nThe previous response was rejected by deterministic validation: proposal x is invalid. Return the complete corrected object that matches."));
  assert.equal(request.correction, "proposal x is invalid");
  const messages = compactMessages(request).map((message) => message.content).join("\n");
  assert.match(messages, /namespace = lake/);
  assert.ok(!messages.includes("exactly \"Lakes of Iron\""), "an existing mod is named by its files");
  assert.match(messages, /refused: proposal x is invalid/);
  const { answer } = expandAnswer({ ...SHORT, project_id: item("lakes", { refs: ["scan.events", "made.up"] }) }, request);
  assert.deepEqual(answer.proposals.find((proposal) => proposal.key === "project_id").evidence_refs, ["scan.events"]);
});

test("the scan's file hashes stay out of the question, the file names stay in", () => {
  const excerpt = JSON.stringify({ coverage: { files_indexed: 9, coverage: "sampled" }, issues: [], samples: [{ path: "events/lake.txt", sample_sha256: SHA, encoding: "utf8" }], sampling: "by hash" });
  const short = shortCoverage(excerpt);
  assert.ok(short.includes("events/lake.txt") && !short.includes(SHA));
  assert.equal(shortCoverage("cut off {"), "cut off {");
  assert.equal(shortCoverage("{}"), "{}");
});

test("an answer the app would refuse is a problem, so the next model is asked", async () => {
  const request = readAnalysisRequest(analysisBody());
  for (const [change, problem] of [
    [{ project_id: undefined }, /project_id is missing/],
    [{ descriptor_tags: item(["Lakes"]) }, /descriptor_tags is empty/],
    [{ script_prefix: item("___") }, /script_prefix is empty/],
    [{ agents_profile: item("Text", { confidence: 7 }) }, /no confidence/],
    [{ summary: "value" }, /summary says nothing/],
    [{ summary: "{'value':'Salt and Steam, a mod about Chile'" }, /summary says nothing/],
    [{ summary: "Generated by ChatGPT." }, /describes the setup process/],
  ]) assert.match(expandAnswer({ ...SHORT, ...change }, request).problem, problem);
  assert.match(expandAnswer(parseObject("Sorry."), request).problem, /no JSON/);
  const asked = [];
  const AI = ai(async (model) => { asked.push(model); return [200, asked.length === 1 ? envelope({ summary: "x" }) : envelope(SHORT)]; });
  const response = await handle(post(analysisBody()), env({ AI, METER: counters(), ROUTES }), upstreamReturning(500, "{}"));
  assert.equal(response.status, 200);
  assert.deepEqual(asked, [ONE, TWO]);
});

test("a used-up daily allowance moves on to the next provider, and only all of them together are a limit", async () => {
  const AI = { run: async () => { throw new Error("4006: you have used up your daily free allocation of 10,000 neurons"); } };
  const calls = [];
  const served = await handle(post(analysisBody()), env({ AI, METER: counters(), ROUTES }), upstreamReturning(200, envelope(SHORT), calls));
  assert.equal(served.status, 200);
  assert.equal((await served.json()).model, "c/three:free");
  assert.equal(calls.length, 1);
  const usedUp = await handle(post(analysisBody()), env({ AI, METER: counters(), ROUTES }), upstreamReturning(429, "{}"));
  assert.equal(usedUp.status, 429);
  assert.match(await usedUp.text(), /yourself or choose your own assistant.*00:00 UTC/);
  assert.equal((await handle(post(analysisBody()), env({ AI, METER: counters(), ROUTES }), upstreamReturning(500, "{}"))).status, 429);
});

test("a cut-off answer is never passed on", async () => {
  const AI = ai(async () => [200, envelope(SHORT, { finish_reason: "length" })]);
  const response = await handle(post(analysisBody()), env({ AI, METER: counters(), ROUTES: `workers-ai:${ONE}` }), upstreamReturning(500, "{}"));
  assert.equal(response.status, 502);
  assert.match(await response.text(), /cut off/);
});

const later = (ms, value, signal) => new Promise((resolve, reject) => { const timer = setTimeout(resolve, ms, value); signal.addEventListener("abort", () => { clearTimeout(timer); reject(new Error("stopped")); }); });

const to = (model, patience) => ({ model, patience });

test("a slow model gets company, and the first usable answer wins", async () => {
  const started = [];
  const stopped = [];
  const attempt = (route, signal) => { started.push(route.model); signal.addEventListener("abort", () => stopped.push(route.model)); return later(route.model === "slow" ? 5_000 : 10, route.model, signal); };
  const { answer } = await race([to("slow", 30), to("quick", 9_000), to("unused", 1)], attempt, { limit: 10_000 });
  assert.equal(answer, "quick");
  assert.deepEqual(started, ["slow", "quick"]);
  assert.ok(stopped.includes("slow"));
});

test("a slow first model still wins when it answers before the second", async () => {
  const { answer } = await race([to("first", 20), to("second", 20)], (route, signal) => later(route.model === "first" ? 80 : 5_000, route.model, signal), { limit: 10_000 });
  assert.equal(answer, "first");
});

test("a model that never answers is given up at its limit, also when it ignores the stop signal", async () => {
  const errors = await race([to("a", 10), to("b", 10)], () => new Promise(() => {}), { limit: 40 }).then(() => assert.fail("no answer expected"), (reasons) => reasons);
  assert.deepEqual(errors.map((error) => error.message), ["took too long", "took too long"]);
});

test("routes without their binding or key are left out", () => {
  const all = "workers-ai:@cf/openai/gpt-oss-20b,workers-ai:@cf/un/counted,openrouter:openai/gpt-5,openrouter:~z-ai/glm-latest,openrouter:c/three:free:nitro,openrouter:c/three:free,other:x";
  assert.deepEqual(readRoutes({ ROUTES: all, OPENROUTER_API_KEY: KEY }), [{ kind: "openrouter", model: "c/three:free", patience: 10_000 }]);
  assert.equal(readRoutes({ ROUTES: "openrouter:c/three:free|8", OPENROUTER_API_KEY: KEY })[0].patience, 8_000);
  assert.equal(readRoutes({ ROUTES: all, OPENROUTER_API_KEY: KEY, AI: {}, METER: {} }).length, 2);
});

test("the relay reads the request as the app's core writes it", () => {
  const core = readFileSync(new URL("../crates/hoi4-setup-core/src/analysis.rs", import.meta.url), "utf8");
  assert.ok(core.includes("\\n\\ninput_sha256={input_sha256}\\ninput={input}\""));
  assert.ok(core.includes("rejected by deterministic validation: {reason}. Return the complete corrected object"));
  assert.ok(core.includes('"project_analysis"'));
  const keys = core.match(/REQUIRED_ANALYSIS_PROPOSAL_KEYS: &\[&str\] = &\[([^\]]*)\]/)[1].match(/[a-z_]+/g);
  assert.deepEqual([...keys].sort(), [...KEYS].sort());
});

test("the deployed routes use two providers, so one that is down stops nobody", () => {
  const toml = readFileSync(new URL("./wrangler.toml", import.meta.url), "utf8");
  const routes = readRoutes({ ROUTES: toml.match(/^ROUTES = "(.*)"$/m)[1], AI: {}, METER: {}, OPENROUTER_API_KEY: KEY });
  assert.equal(routes.length, toml.match(/^ROUTES = "(.*)"$/m)[1].split(",").length, "every route can be counted or is free");
  assert.match(toml, /^\[ai\]\nbinding = "AI"$/m);
  assert.ok(new Set(routes.map((route) => route.kind)).size >= 2);
  assert.ok(routes.every((route) => /^[\w@./:-]+$/.test(route.model)));
});

test("Workers AI stops below its free amount, and the next provider answers", async () => {
  const METER = counters();
  let asked = 0;
  const AI = ai(async () => { asked += 1; return [200, JSON.stringify({ ...JSON.parse(envelope(SHORT)), usage: { prompt_tokens: 700, completion_tokens: 700, neurons: 3_000 } })]; });
  const models = [];
  for (let i = 0; i < 4; i += 1) models.push((await (await handle(post(analysisBody()), env({ AI, METER, ROUTES: `workers-ai:${ONE},openrouter:c/three:free` }), upstreamReturning(200, envelope(SHORT)))).json()).model);
  assert.deepEqual(models, [ONE_ID, ONE_ID, ONE_ID, "c/three:free"]);
  assert.equal(asked, 3);
  assert.ok(METER.kept.get("today").neurons <= NEURONS_A_DAY);
});

test("without a working counter Workers AI is not asked", async () => {
  const AI = { run: async () => assert.fail("must not be asked") };
  const METER = { idFromName: () => "all", get: () => ({ fetch: async () => { throw new Error("down"); } }) };
  const response = await handle(post(analysisBody()), env({ AI, METER, ROUTES }), upstreamReturning(200, envelope(SHORT)));
  assert.equal((await response.json()).model, "c/three:free");
});

test("one visitor cannot use up the day, others go on, and the next hour is open again", async () => {
  let now = Date.parse("2026-12-22T10:00:00Z");
  const METER = counters(() => now);
  const visit = async (address) => (await handle(post(body(), { "cf-connecting-ip": address }), env({ METER }), upstreamReturning(200, DRAFT))).status;
  for (let i = 0; i < VISITS_AN_HOUR; i += 1) assert.equal(await visit("203.0.113.9"), 200);
  assert.equal(await visit("203.0.113.9"), 429);
  assert.equal(await visit("203.0.113.10"), 200);
  assert.ok(![...METER.kept.keys()].join().includes("203.0.113"), "no address is stored");
  now += 3_600_000;
  assert.equal(await visit("203.0.113.9"), 200);
  now += 86_400_000;
  await visit("203.0.113.9");
  assert.equal([...METER.kept.keys()].length, 2, "yesterday is gone");
});

test("a better model's answer is waited for, but not for long", async () => {
  const run = (better, prefer) => race([to("better", 10), to("quick", 9_000)], (route, signal) => later(route.model === "better" ? better : 10, route.model, signal), { limit: 9_000, prefer });
  assert.equal((await run(90, 400)).answer, "better");
  const began = Date.now();
  assert.equal((await run(8_000, 90)).answer, "quick");
  assert.ok(Date.now() - began < 1_000);
  const failed = await race([to("better", 10), to("quick", 9_000)], (route, signal) => (route.model === "better" ? later(60, 0, signal).then(() => { throw new Error("no"); }) : later(10, "quick", signal)), { limit: 9_000, prefer: 8_000 });
  assert.equal(failed.answer, "quick");
});

test("Google's host gets the schema in the question, and HTML breaks become plain ones", async () => {
  const calls = [];
  const response = await handle(post(body()), env({ ROUTES: "openrouter:google/gemma:free" }), upstreamReturning(200, envelope({ description: "One.<br><br>Two." }), calls));
  assert.deepEqual(JSON.parse((await response.json()).choices[0].message.content), { description: "One.\n\nTwo." });
  const sent = JSON.parse(calls[0].init.body);
  assert.deepEqual(sent.response_format, { type: "json_object" });
  assert.match(sent.messages.at(-1).content, /matches this schema/);
});

test("OpenRouter is asked at a price of nothing only", async () => {
  const calls = [];
  await handle(post(body()), env(), upstreamReturning(200, DRAFT, calls));
  const { provider } = JSON.parse(calls[0].init.body);
  assert.deepEqual(provider.max_price, { prompt: 0, completion: 0 });
  assert.equal(provider.data_collection, "deny");
  assert.equal((await handle(post(body()), env({ ROUTES: "openrouter:openai/gpt-5" }), async () => assert.fail("a paid model"))).status, 503);
});

test("all models together end after the total time", async () => {
  const errors = await race([to("a", 10), to("b", 10_000)], () => new Promise(() => {}), { limit: 10_000, total: 40 }).then(() => assert.fail("no answer expected"), (reasons) => reasons);
  assert.deepEqual(errors.map((error) => error.message), ["took too long", "took too long"]);
});

test("the daily check names a model that is gone or no longer free, a key that spent, and a nearly empty account", async () => {
  const routes = ["workers-ai:@cf/a/one|12", "openrouter:b/gone:free|8", "openrouter:c/paid:free", "openrouter:d/fine:free"];
  const free = { pricing: { prompt: "0", completion: "0" } };
  const answers = (used, limit, spent) => async (url) => {
    if (url.includes("model=")) return { status: 410, text: "deprecated" };
    if (url.includes("gone")) return { status: 404, text: "{}" };
    if (url.endsWith("/key")) return { status: 200, text: JSON.stringify({ data: { usage: used, limit } }) };
    if (url.includes("credits")) return { status: 200, text: JSON.stringify({ data: { total_credits: 10, total_usage: spent } }) };
    return { status: 200, text: JSON.stringify({ data: { endpoints: [url.includes("paid") ? { pricing: { prompt: "0.1", completion: "0" } } : free] } }) };
  };
  const faults = await checkRoutes(routes, answers(0.2, null, 9.5), { key: KEY, local: "http://local" });
  assert.equal(faults.length, 6);
  assert.match(faults.join("\n"), /@cf\/a\/one: .*deprecated[\s\S]*b\/gone:free: .*no host[\s\S]*c\/paid:free: is no longer free[\s\S]*has spent 0\.2[\s\S]*limit none[\s\S]*credit is 0\.50 dollars/);
  // The maintainer may spend the account's credit on other things.
  assert.deepEqual(await checkRoutes(["openrouter:d/fine:free"], answers(0, 0, 8), { key: KEY, local: "" }), []);
});

// Three cases a user must be told apart: used up for today, busy for a moment, broken.
const refusal = async (AI, METER, status, text) => {
  const response = await handle(post(analysisBody()), env({ AI, METER, ROUTES }), upstreamReturning(status, text));
  return `${response.status} ${(await response.json()).error.message}`;
};
const OVERLOADED = '{"error":{"message":"Provider returned error"}}';
const throwing = (message) => ({ run: async () => { throw new Error(message); } });

test("only a day that is really used up says so", async () => {
  const spent = counters();
  await spent.get().fetch("https://meter/", { method: "POST", body: JSON.stringify({ op: "reserve", neurons: NEURONS_A_DAY }) });
  assert.match(await refusal(throwing("must not be asked"), spent, 429, OVERLOADED), /^429 .*used up for today/);
  assert.match(await refusal(throwing("must not be asked"), spent, 404, "{}"), /^429 .*used up for today/);
  assert.match(await refusal(throwing("4006: you have used up your daily free allocation of 10,000 neurons"), counters(), 429, OVERLOADED), /^429 .*used up for today/);
});

test("momentary overload says busy, not tomorrow", async () => {
  for (const message of ["3040: Capacity temporarily exceeded, please try again.", "Rate limit exceeded", "HTTP 429"]) {
    assert.match(await refusal(throwing(message), counters(), 429, OVERLOADED), /^429 .*busy\. Wait a minute/, message);
  }
  const daily = '{"error":{"message":"Rate limit exceeded: free-models-per-day"}}';
  assert.match(await refusal(throwing("Capacity temporarily exceeded"), counters(), 429, daily), /^429 .*busy/);
});

test("a counter that fails once is asked again, and one that stays broken says busy", async () => {
  const good = counters();
  let calls = 0;
  const shaky = { idFromName: () => "all", get: () => ({ fetch: async (url, init) => { if (JSON.parse(init.body).op === "reserve" && (calls += 1) === 1) throw new Error("reset"); return good.get().fetch(url, init); } }) };
  const response = await handle(post(analysisBody()), env({ AI: ai(async () => [200, envelope(SHORT)]), METER: shaky, ROUTES }), upstreamReturning(500, "{}"));
  assert.equal((await response.json()).model, ONE_ID);
  assert.equal(calls, 2);
  const broken = { idFromName: () => "all", get: () => ({ fetch: async () => { throw new Error("down"); } }) };
  assert.match(await refusal(throwing("must not be asked"), broken, 429, OVERLOADED), /^429 .*busy\. Wait a minute/);
});

test("a fault among the refusals is reported as a fault", async () => {
  assert.match(await refusal(throwing("Capacity temporarily exceeded"), counters(), 500, "{}"), /^502 .*not available right now/);
});

const listOf = async (METER) => {
  const response = await handle(new Request("https://relay.example/v1/models", { headers: { origin: ORIGIN } }), env({ AI: throwing("must not be asked"), METER, ROUTES }), async () => assert.fail("no model is asked for the list"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), ORIGIN);
  return response.json();
};

test("the public list names the models in order, asks none, and says which are used up or busy", async () => {
  let time = Date.UTC(2026, 11, 22, 18);
  const METER = counters(() => time);
  const fresh = await listOf(METER);
  assert.deepEqual(fresh.models[0], { id: ONE_ID, name: "Gemma 4 26B", host: "Cloudflare", good_at: "reliable, about 17 seconds", state: "ready" });
  assert.deepEqual(fresh.models.map(({ id }) => id), [ONE_ID, TWO_ID, "c/three:free"]);
  assert.equal(fresh.now, ONE_ID);

  // Refused at Cloudflare: its free amount is one for the whole account. The other host is overloaded, for a while.
  const marks = [];
  await handle(post(analysisBody()), env({ AI: throwing("4006: you have used up your daily free allocation of 10,000 neurons"), METER, ROUTES }), upstreamReturning(429, OVERLOADED), (work) => marks.push(work));
  await Promise.all(marks);
  const refused = await listOf(METER);
  assert.deepEqual(refused.models.map(({ state }) => state), ["used_up", "used_up", "busy"]);
  assert.equal(refused.now, null);
  time += 6 * 60_000;
  assert.equal((await listOf(METER)).now, "c/three:free");
  time = Date.UTC(2026, 11, 23, 0, 1);
  assert.equal((await listOf(METER)).now, ONE_ID);
});

test("the list still comes when the counter is down, and only by GET", async () => {
  const broken = { idFromName: () => "all", get: () => ({ fetch: async () => { throw new Error("down"); } }) };
  assert.equal((await listOf(broken)).now, ONE_ID);
  assert.equal((await handle(new Request("https://relay.example/v1/models", { method: "POST" }), env(), upstreamReturning(200, "{}"))).status, 405);
});

test("a chosen model is asked first, an unknown name means the best one, and the answer names who gave it", async () => {
  const ask = async (model, run = async () => [200, envelope(SHORT)]) => {
    const asked = [];
    const response = await handle(post({ ...analysisBody(), model }), env({ AI: ai(async (name, input) => { asked.push(name); return run(name, input); }), METER: counters(), ROUTES }), upstreamReturning(200, envelope(SHORT)));
    const { model: answered, model_name: name } = await response.json();
    return { asked, answered, name };
  };
  assert.deepEqual(await ask(TWO_ID), { asked: [TWO], answered: TWO_ID, name: "GPT-OSS 20B" });
  for (const older of [MODEL, "best", "anthropic/claude-opus"]) assert.deepEqual(await ask(older), { asked: [ONE], answered: ONE_ID, name: "Gemma 4 26B" });
  // The chosen one is full, so another one answers and is named.
  assert.deepEqual(await ask(TWO_ID, async (name) => (name === TWO ? [429, "{}"] : [200, envelope(SHORT)])), { asked: [TWO, ONE], answered: ONE_ID, name: "Gemma 4 26B" });
});

test("every deployed model has a name and a word on what it is good at", () => {
  const toml = readFileSync(new URL("./wrangler.toml", import.meta.url), "utf8");
  const { models } = listModels(readRoutes({ ROUTES: toml.match(/^ROUTES = "(.*)"$/m)[1], AI: {}, METER: {}, OPENROUTER_API_KEY: KEY }), { neurons: 0 }, NEURONS_A_DAY);
  assert.equal(new Set(models.map(({ id }) => id)).size, models.length);
  for (const { id, name, good_at } of models) assert.ok(name && name !== id && good_at, id);
});

test("tests stop at their own share of the day, and visitors are still answered", async () => {
  const METER = counters();
  const AI = ai(async () => [200, JSON.stringify({ ...JSON.parse(envelope(SHORT)), usage: { prompt_tokens: 800, completion_tokens: 8_000 } })]);
  const ask = async (headers) => {
    const request = post(analysisBody());
    for (const [name, value] of Object.entries(headers)) request.headers.set(name, value);
    return handle(request, env({ AI, METER, ROUTES: `workers-ai:${ONE}` }), async () => assert.fail("no other provider"));
  };
  const statuses = [];
  for (let i = 0; i < 8; i += 1) statuses.push((await ask({ "x-free-assistant-test": "1" })).status);
  assert.equal(statuses[0], 200);
  assert.equal(statuses.at(-1), 429);
  assert.ok(statuses.filter((status) => status === 200).length * 225 <= TEST_NEURONS_A_DAY);
  assert.equal((await ask({})).status, 200);
});

test("the recorded relay answers like the live one and asks no model", async () => {
  const answered = await recordedRelay()(post(analysisBody()));
  assert.equal(answered.status, 200);
  assert.equal(JSON.parse((await answered.json()).choices[0].message.content).proposals.length, KEYS.length);
  const wand = await recordedRelay()(post(body()));
  assert.match((await wand.json()).choices[0].message.content, /"description"/);
  const refused = await recordedRelay("used_up")(post(analysisBody()));
  assert.equal(refused.status, 429);
  assert.match((await refused.json()).error.message, /used up for today/);
});
