// Generates the web edition's copy of the HOI4 Factory site header from the
// site's own source files, so the two cannot drift.
//
//   node scripts/sync_site_header.mjs <path to the hoi4-factory checkout>
//   node scripts/sync_site_header.mjs <path> --check
//
// Reads deploy/site/src/_header.html, _icons.html, brand-mark.png and
// style.css. Writes src/web/site-header.generated.ts (the markup) and
// src/web/site-header.generated.css (the header's rules, every selector
// scoped under header.hf-site so nothing leaks into the app). --check writes
// nothing and exits 1 when the committed files differ from the source.
// Plain Node, no dependencies.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outTs = join(here, "..", "src", "web", "site-header.generated.ts");
const outCss = join(here, "..", "src", "web", "site-header.generated.css");
const SITE = "https://hoi4factory.app";
const SCOPE = "header.hf-site";

const args = process.argv.slice(2);
const check = args.includes("--check");
const rootArg = args.find((a) => !a.startsWith("--"));
const fail = (m) => { console.error(`sync_site_header: ${m}`); process.exit(1); };
if (!rootArg) fail("usage: sync_site_header.mjs <hoi4-factory checkout> [--check]");
const src = join(resolve(rootArg), "deploy", "site", "src");
for (const f of ["_header.html", "_icons.html", "style.css", "brand-mark.png"]) if (!existsSync(join(src, f))) fail(`missing ${join(src, f)}`);
const norm = (s) => s.replace(/\r\n/g, "\n");
const read = (f) => norm(readFileSync(join(src, f), "utf8"));

// ---- markup ----
const icons = read("_icons.html");
const symbol = (id) => { const m = new RegExp(`<symbol id="${id}"[\\s\\S]*?</symbol>`).exec(icons); if (!m) fail(`site icon ${id} missing`); return m[0]; };
const sprite = `<svg class="hf-sprite" width="0" height="0" aria-hidden="true" focusable="false">${symbol("i-download")}${symbol("i-menu")}${symbol("i-discord")}</svg>`;
const mark = `data:image/png;base64,${readFileSync(join(src, "brand-mark.png")).toString("base64")}`;
const header = read("_header.html");
const inner = /<header class="site">\s*([\s\S]*)\s*<\/header>/.exec(header);
if (!inner) fail("the site header markup has no <header class=\"site\"> element");
let html = inner[1]
  // The site's signed-in account menu needs its own script, which the web edition does not take: it has its own Account dialog.
  .replace(/\s*<details class="acct"[\s\S]*?<\/details>/, "")
  .replace(/\s*<li class="m-acct"[^\n]*<\/li>/, "")
  // Setup is reached from Get started, so that link is the current place.
  .replace(/\{\{cur:get-started\}\}/g, ' aria-current="page"')
  .replace(/\{\{cur:[\w-]+\}\}/g, "")
  .replace(/<a class="brand" href="\/">/, `<a class="brand" href="${SITE}/">`)
  .replace(/src="\/brand-mark\.png"/, `src="${mark}"`)
  // Sign in opens the web edition's own Account dialog; the link still works without script.
  .replace(/<a class="signin" /, '<a class="signin" data-signin ')
  .replace(/<li( class="m-signin")?><a href="\/signin">/, '<li$1><a data-signin href="/signin">')
  .replace(/href="\/(?!\/)([^"]*)"/g, `href="${SITE}/$1"`)
  // Discord opens in a new tab, so a person in the middle of a setup keeps this page.
  .replace(/href="(https:\/\/discord\.gg\/[^"]+)"/g, 'href="$1" target="_blank"')
  .replace(/\s+$/, "");
if (/\{\{|href="\/[^/]/.test(html)) fail("the site header has markup the generator does not handle");
html = `${html}\n${sprite}`;

// ---- styles ----
const css = read("style.css").replace(/\/\*[\s\S]*?\*\//g, "");
function parse(text) {
  const nodes = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf("{", i);
    if (open < 0) break;
    const head = text.slice(i, open).trim();
    let depth = 1, j = open + 1;
    while (j < text.length && depth) { if (text[j] === "{") depth++; else if (text[j] === "}") depth--; j++; }
    const body = text.slice(open + 1, j - 1);
    nodes.push(head.startsWith("@") ? { at: head, children: parse(body) } : { sel: head, body: body.trim() });
    i = j;
  }
  return nodes;
}
const KEEP = [
  /^header\.site( \.wrap)?$/, /^\.brand(:hover| img)?$/, /^nav\.main( ul| a|)(:hover|\[aria-current\])*$/, /^nav\.main a(:hover|\[aria-current\])(, nav\.main a\[aria-current\])?$/,
  /^\.hactions$/, /^\.signin(:hover)?$/, /^\.menu( summary| ul| li a)?(:hover|\[open\] summary|::-webkit-details-marker)?$/, /^\.menu summary(:hover|::-webkit-details-marker)$/,
  /^\.menu\[open\] summary$/, /^\.menu li a(:hover|\[aria-current\])$/, /^\.wrap$/, /^\.icon$/, /^\.btn(\.(primary|small|hdl))*(:hover)?$/, /^\.hdl \.btxt$/,
  /^\.hdiscord(:hover|:focus-visible| \.icon)?$/, /^\.m-discord$/, /^a:focus-visible$/, /^button:focus-visible$/, /^summary:focus-visible$/,
];
const keepSel = (s) => KEEP.some((re) => re.test(s));
const scope = (s) => (s.startsWith("header.site") ? s.replace("header.site", SCOPE) : `${SCOPE} ${s}`);
const rootRule = (n) => n.sel === ":root";
function emit(nodes, top) {
  const out = [];
  for (const n of nodes) {
    if (n.at) {
      if (!/^@media\s*\(\s*max-width:\s*\d+px\s*\)$/.test(n.at)) continue;
      const kids = emit(n.children, false);
      if (kids.length) out.push(`${n.at} {\n${kids.map((k) => `  ${k}`).join("\n")}\n}`);
    } else if (rootRule(n)) {
      out.push(`${SCOPE} { ${n.body.replace(/\s*\n\s*/g, " ")} }`);
    } else {
      const sels = n.sel.split(",").map((s) => s.trim()).filter(keepSel);
      if (sels.length) out.push(`${sels.map(scope).join(", ")} { ${n.body.replace(/\s*\n\s*/g, " ")} }`);
    }
  }
  return out;
}
const rules = emit(parse(css), true);
const base = [
  `${SCOPE} { font-family: var(--font-body); font-size: var(--fs-md); line-height: var(--lh-body); color: var(--color-text); flex: 0 0 auto; width: 100%; }`,
  `${SCOPE}, ${SCOPE} *, ${SCOPE} *::before, ${SCOPE} *::after { box-sizing: border-box; }`,
  `${SCOPE} .hf-sprite { position: absolute; }`,
  `${SCOPE} img, ${SCOPE} svg { max-width: 100%; }`,
  `${SCOPE} a { text-underline-offset: 3px; }`,
  // The app styles bare summary elements (padding, colour); the site header does not.
  `${SCOPE} summary { padding: 0; margin: 0; font-size: inherit; }`,
];
const cssOut = `/* Generated by scripts/sync_site_header.mjs from the HOI4 Factory site source. Do not edit.\n   Every selector sits under ${SCOPE}, so the site's rules never reach the app. */\n${[...base, ...rules].join("\n")}\n`;
const tsOut = `// Generated by scripts/sync_site_header.mjs from the HOI4 Factory site source. Do not edit.\n// The inner markup of the site header, with absolute links to ${SITE}.\nexport const SITE_HEADER_HTML = ${JSON.stringify(html)};\n`;

let drift = false;
for (const [file, text] of [[outTs, tsOut], [outCss, cssOut]]) {
  if (check) {
    const now = existsSync(file) ? norm(readFileSync(file, "utf8")) : null;
    if (now !== text) { console.error(`sync_site_header: ${file} differs from the site source. Run the script without --check.`); drift = true; }
  } else writeFileSync(file, text, { encoding: "utf8" });
}
if (check) process.exit(drift ? 1 : 0);
console.log(`wrote ${outTs} and ${outCss}`);
