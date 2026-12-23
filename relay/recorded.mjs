// The relay with a recorded answer instead of a model: the default for every test and walk through the app.
//
// It is the real relay code, only the model is replaced, so it uses nothing of the free amount visitors share.
// In a test: `const answer = recordedRelay(); await answer(new Request(...))`, for example inside Playwright's route().
// On its own: `node relay/recorded.mjs 8790` serves it on this computer.
// Only a question about the models themselves needs a live request. It carries the header `x-free-assistant-test: 1`,
// and the live relay stops such requests at a tenth of the day.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { Meter } from "./meter.mjs";
import { handle } from "./worker.mjs";

const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");

/** `state`: "ready" answers, "used_up" refuses like a day whose free amount is gone. */
export function recordedRelay(state = "ready") {
  const toml = read("./wrangler.toml");
  const setting = (name) => toml.match(new RegExp(`^${name} = "(.*)"$`, "m"))[1];
  const stored = new Map();
  const storage = { get: async (key) => structuredClone(stored.get(key)), put: async (key, value) => void stored.set(key, structuredClone(value)), deleteAll: async () => stored.clear() };
  const counter = new Meter({ storage });
  const content = read("./recorded-answer.json");
  const env = {
    ROUTES: setting("ROUTES"),
    ALLOWED_ORIGINS: setting("ALLOWED_ORIGINS"),
    METER: { idFromName: (name) => name, get: () => ({ fetch: (url, init) => counter.fetch(new Request(url, init)) }) },
    AI: {
      run: async (model, input) => {
        if (state === "used_up") throw new Error("4006: you have used up your daily free allocation of 10,000 neurons");
        // The description wand asks for one text, the setup for all details.
        const wand = input.response_format?.json_schema?.name === "mod_description";
        return Response.json({ choices: [{ finish_reason: "stop", message: { content: wand ? JSON.stringify({ description: JSON.parse(content).project_description.value }) : content } }], usage: { prompt_tokens: 789, completion_tokens: 613 } });
      },
    },
  };
  return (request) => handle(request, env, async () => { throw new Error("a recorded relay asks nobody"); });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const answer = recordedRelay(process.argv[3]);
  createServer(async (incoming, outgoing) => {
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
    const response = await answer(new Request(`http://localhost${incoming.url}`, { method: incoming.method, headers: incoming.headers, body }));
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  }).listen(Number(process.argv[2] ?? 8790), "127.0.0.1");
}
