// The daily check: is every model in ROUTES still there and free, and is the OpenRouter credit untouched?
// Free models disappear without notice. The relay then skips them, so nobody would notice until the last is gone.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** The faults, one line each. `get(url, key)` answers `{ status, text }`. */
export async function checkRoutes(routes, get, { key, groqKey, local }) {
  const faults = [];
  for (const route of routes) {
    const [kind, model] = [route.slice(0, route.indexOf(":")), route.slice(route.indexOf(":") + 1).split("|")[0]];
    if (kind === "workers-ai") {
      const { status, text } = await get(`${local}/?model=${encodeURIComponent(model)}`);
      // A used-up day is no fault of the model.
      if (status !== 200 && !/neurons/i.test(text)) faults.push(`${model}: Workers AI answered ${status}: ${text.replace(/\s+/g, " ").slice(0, 200)}`);
    } else if (kind === "groq" && groqKey) {
      const { status } = await get(`https://api.groq.com/openai/v1/models/${model}`, groqKey);
      if (status !== 200) faults.push(`${model}: Groq answered ${status}`);
    } else if (kind === "openrouter") {
      const { status, text } = await get(`https://openrouter.ai/api/v1/models/${model}/endpoints`);
      const endpoints = status === 200 ? (JSON.parse(text).data?.endpoints ?? []) : [];
      if (endpoints.length === 0) faults.push(`${model}: OpenRouter has no host for it any more (${status})`);
      else if (endpoints.some(({ pricing }) => Number(pricing?.prompt) !== 0 || Number(pricing?.completion) !== 0)) faults.push(`${model}: is no longer free`);
    }
  }
  if (key) {
    const { status, text } = await get("https://openrouter.ai/api/v1/credits", key);
    const used = status === 200 ? JSON.parse(text).data?.total_usage : undefined;
    if (used !== 0) faults.push(`OpenRouter credit: used ${used ?? `unknown (${status})`}, expected 0`);
  }
  return faults;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const routes = readFileSync(new URL("./wrangler.toml", import.meta.url), "utf8").match(/^ROUTES = "(.*)"$/m)[1].split(",").map((route) => route.trim());
  const get = async (url, key) => {
    const response = await fetch(url, { headers: key ? { authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(60_000) });
    return { status: response.status, text: await response.text() };
  };
  const faults = await checkRoutes(routes, get, { key: process.env.OPENROUTER_API_KEY, groqKey: process.env.GROQ_API_KEY, local: "http://127.0.0.1:8787" });
  for (const fault of faults) console.log(`::error::${fault}`);
  if (faults.length === 0) console.log(`All ${routes.length} models answer and are free. The credit is untouched.`);
  process.exitCode = faults.length > 0 ? 1 : 0;
}
