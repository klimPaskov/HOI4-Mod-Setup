// Renders every screen and state of the app as a 1280x820 PNG and builds a
// contact sheet. Headless browser only: no desktop app is started.
//
//   node scripts/capture_all_screens.mjs [--out <dir>] [--before <dir>] [--strict]
//
// Writes <out>/<NN>-<state>.png, <out>/index.json, <out>/contact-sheet.html
// and <out>/contact-sheet.png. With --before <dir> (an earlier output folder),
// each cell shows the old picture beside the new one. layout-report.json lists
// the layout findings of every state (rules in tests/capture/layout-rules.ts);
// --strict exits non-zero when there is any finding.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const out = resolve(root, option("--out") ?? "test-results/screens");
const beforeOption = option("--before");
const before = beforeOption ? resolve(root, beforeOption) : undefined;
if (before && !existsSync(join(before, "index.json"))) {
  console.error(`--before ${before} has no index.json. Pass the folder of an earlier capture run.`);
  process.exit(2);
}

if (before && before === out) {
  console.error("--before must be a different folder from --out, because a run empties its output folder first.");
  process.exit(2);
}
// The folder is ours alone: refuse to empty anything that could be the repository.
const inside = relative(root, out);
if (!inside || inside.startsWith("..") || resolve(out) === root || !basename(out)) {
  console.error(`Refusing to use ${out} as the output folder: it must be a folder inside the repository.`);
  process.exit(2);
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const run = spawnSync(process.execPath, [require.resolve("@playwright/test/cli"), "test", "--config", "playwright.capture.config.ts"], {
  cwd: root,
  stdio: "inherit",
  windowsHide: true,
  env: { ...process.env, HOI4_CAPTURE_DIR: out },
});
if (run.error) throw run.error;

// The web edition is captured from its build in dist-web/ (pnpm web:build).
let webRun;
if (existsSync(join(root, "dist-web", "index.html")) && !args.includes("--no-web")) {
  webRun = spawnSync(process.execPath, [require.resolve("@playwright/test/cli"), "test", "--config", "playwright.capture-web.config.ts"], {
    cwd: root, stdio: "inherit", windowsHide: true, env: { ...process.env, HOI4_CAPTURE_DIR: out },
  });
  if (webRun.error) throw webRun.error;
} else {
  console.log("Web edition not captured: dist-web/ is missing (run pnpm web:build) or --no-web was given.");
}

const partsDir = join(out, ".parts");
const allEntries = existsSync(partsDir)
  ? readdirSync(partsDir).filter((name) => name.endsWith(".json")).sort().map((name) => JSON.parse(readFileSync(join(partsDir, name), "utf8")))
  : [];
const entries = allEntries.filter((entry) => entry.edition !== "web");
const webEntries = allEntries.filter((entry) => entry.edition === "web");
rmSync(partsDir, { recursive: true, force: true });
const RULES = ["card-row", "heading-row", "text-style", "loose-text"];
const perState = [...entries, ...webEntries].filter((entry) => entry.file).map((entry) => ({ number: entry.number, state: entry.id, findings: entry.layout ?? [] }));
const summary = Object.fromEntries(RULES.map((rule) => [rule, perState.reduce((sum, state) => sum + state.findings.filter((finding) => finding.rule === rule).length, 0)]));
const total = Object.values(summary).reduce((sum, count) => sum + count, 0);
const layoutReport = {
  total,
  summary,
  perState: perState.map((state) => ({ ...state, counts: Object.fromEntries(RULES.map((rule) => [rule, state.findings.filter((finding) => finding.rule === rule).length])) })),
};
writeFileSync(join(out, "layout-report.json"), `${JSON.stringify(layoutReport, null, 2)}\n`);
const lines = [`Layout findings: ${total} (${RULES.map((rule) => `${rule} ${summary[rule]}`).join(", ")})`];
const summaryFile = process.env.GITHUB_STEP_SUMMARY;
if (summaryFile) {
  const rows = layoutReport.perState.filter((state) => state.findings.length).map((state) => `| ${state.number} ${state.state} | ${RULES.map((rule) => state.counts[rule]).join(" | ")} |`);
  appendFileSync(summaryFile, `### Screens\n\n${perState.length} screens captured. Layout findings: **${total}** (report only until it reaches zero).\n\n| Rule | Count |\n|---|---|\n${RULES.map((rule) => `| ${rule} | ${summary[rule]} |`).join("\n")}\n\n${rows.length ? `| State | ${RULES.join(" | ")} |\n|---|${RULES.map(() => "---").join("|")}|\n${rows.join("\n")}\n` : ""}`);
}
const index = {
  viewport: { width: 1280, height: 820 },
  generated: new Date().toISOString(),
  layoutFindings: total,
  captured: entries.filter((entry) => entry.file).length,
  skipped: entries.filter((entry) => entry.skipped).length,
  // The web states the web edition cannot have are skips too, so they count.
  webSkipped: webEntries.filter((entry) => entry.skipped).length,
  web: webEntries.map((entry) => ({ number: entry.number, state: entry.id, pairedWith: entry.pair, file: entry.file, skipped: entry.skipped, width: entry.width ?? null, height: entry.height ?? null })),
  states: entries.map((entry) => ({ number: entry.number, state: entry.id, scenario: entry.scenario, file: entry.file, skipped: entry.skipped, title: entry.title ?? null, edition: "desktop", group: entry.group ?? null, scale: entry.scale ?? 1 })),
};
writeFileSync(join(out, "index.json"), `${JSON.stringify(index, null, 2)}\n`);

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const oldFiles = new Map();
if (before) {
  for (const state of JSON.parse(readFileSync(join(before, "index.json"), "utf8")).states) {
    if (state.file) oldFiles.set(state.state, join(before, state.file));
  }
}
const webFor = (state) => webEntries.filter((entry) => entry.pair === state.state);
const webCells = (state) => webFor(state).map((entry) => entry.file
  ? `<div class="side"><span>Web ${entry.width}px</span><img src="${escape(entry.file)}" alt="${escape(entry.id)}"></div>`
  : `<div class="side"><span>Web</span><div class="skip">${escape(entry.skipped)}</div></div>`).join("");
const cell = (state) => {
  const label = `<figcaption>${state.group ? `${escape(state.group)} � ` : ""}${escape(state.number)} ${escape(state.state)}${state.scale > 1 ? ` (${state.scale}x)` : ""}</figcaption>`;
  const now = state.file ? `<img src="${escape(state.file)}" alt="${escape(state.state)}">` : `<div class="skip">Skipped: ${escape(state.skipped)}</div>`;
  const web = webCells(state);
  if (!before) return web ? `<figure class="pair web"><div class="side"><span>Desktop</span>${now}</div>${web}${label}</figure>` : `<figure>${now}${label}</figure>`;
  const old = oldFiles.get(state.state);
  const oldCell = old ? `<img src="${escape(pathToFileURL(old).href)}" alt="before">` : `<div class="skip">No earlier picture</div>`;
  return `<figure class="pair"><div class="side"><span>Before</span>${oldCell}</div><div class="side"><span>Now</span>${now}</div>${web}${label}</figure>`;
};
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Screens</title><style>
body{margin:0;padding:16px;font:13px/1.3 system-ui,sans-serif;background:#1b1d21;color:#e8e8e8}
h1{font-size:16px;margin:0 0 12px}
main{display:grid;grid-template-columns:repeat(${before ? 2 : 4},1fr);gap:14px}
figure{margin:0;background:#26292e;border:1px solid #3a3e45;padding:8px;border-radius:4px}
figure img{width:100%;display:block;border:1px solid #444}
figcaption{margin-top:6px;font-weight:600;word-break:break-all}
.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));gap:8px}.pair figcaption{grid-column:1/-1}.web{grid-column:span 2}img[alt$="-narrow"]{width:auto;max-width:100%}.side img{max-height:620px;object-fit:contain;object-position:top left}
.side span{display:block;font-size:11px;color:#9aa;margin-bottom:3px}
.skip{aspect-ratio:1280/820;display:flex;align-items:center;justify-content:center;text-align:center;padding:10px;border:1px dashed #666;color:#bbb;font-size:12px}
</style></head><body><h1>${index.captured} screens captured, ${index.skipped} skipped on the desktop and ${index.webSkipped} on the web, at 1280x820</h1><main>${index.states.map(cell).join("")}</main></body></html>`;
writeFileSync(join(out, "contact-sheet.html"), html);

const { chromium } = require("@playwright/test");
const browser = await chromium.launch(process.env.HOI4_TEST_BROWSER_PATH ? { executablePath: process.env.HOI4_TEST_BROWSER_PATH } : {});
try {
  const page = await browser.newPage({ viewport: { width: before ? 2400 : 2000, height: 1200 } });
  await page.goto(pathToFileURL(join(out, "contact-sheet.html")).href);
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
  await page.screenshot({ path: join(out, "contact-sheet.png"), fullPage: true });
} finally {
  await browser.close();
}
console.log(`Captured ${index.captured}, skipped ${index.skipped} on the desktop and ${index.webSkipped} on the web. Output: ${out}`);
console.log(lines.join("\n"));
if (args.includes("--strict") && total > 0) {
  console.error(`--strict: ${total} layout findings. See ${join(out, "layout-report.json")}.`);
  process.exit(1);
}
process.exit((run.status ?? 1) || (webRun?.status ?? 0));
