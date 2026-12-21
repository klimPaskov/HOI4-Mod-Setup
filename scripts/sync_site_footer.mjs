// Generates the web edition's copy of the HOI4 Factory site footer from the
// site's own source files, so the two cannot drift. The sibling of
// sync_site_header.mjs.
//
//   node scripts/sync_site_footer.mjs <path to the hoi4-factory checkout>
//   node scripts/sync_site_footer.mjs <path> --check
//
// Reads deploy/site/src/_footer.html, brand-mark.png and style.css. Writes
// src/web/site-footer.generated.ts (the markup) and
// src/web/site-footer.generated.css (the footer's rules, every selector scoped
// under footer.hf-site-footer so nothing leaks into the app). The site's build
// date ({{builtnote}}) is left out, because it changes on every site build and
// says nothing about this page. --check writes nothing and exits 1 when the
// committed files differ from the source. Plain Node, no dependencies.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outTs = join(here, "..", "src", "web", "site-footer.generated.ts");
const outCss = join(here, "..", "src", "web", "site-footer.generated.css");
const SITE = "https://hoi4factory.app";
const SCOPE = "footer.hf-site-footer";

const args = process.argv.slice(2);
const check = args.includes("--check");
const rootArg = args.find((a) => !a.startsWith("--"));
const fail = (m) => { console.error(`sync_site_footer: ${m}`); process.exit(1); };
if (!rootArg) fail("usage: sync_site_footer.mjs <hoi4-factory checkout> [--check]");
const src = join(resolve(rootArg), "deploy", "site", "src");
for (const f of ["_footer.html", "style.css", "brand-mark.png"]) if (!existsSync(join(src, f))) fail(`missing ${join(src, f)}`);
const norm = (s) => s.replace(/\r\n/g, "\n");
const read = (f) => norm(readFileSync(join(src, f), "utf8"));

// ---- markup ----
const mark = `data:image/png;base64,${readFileSync(join(src, "brand-mark.png")).toString("base64")}`;
const inner = /<footer class="site">\s*([\s\S]*)\s*<\/footer>/.exec(read("_footer.html"));
if (!inner) fail("the site footer markup has no <footer class=\"site\"> element");
const html = inner[1]
  // The site build date is left out, so --check stays stable between site deploys.
  .replace(/\s*<(span|p) class="updated">\{\{builtnote\}\}<\/(span|p)>/, "")
  // Sign in opens the web edition's own Account dialog, as in the header.
  .replace(/<a href="\/signin" data-acct-out>/, '<a href="/signin" data-acct-out data-signin>')
  .replace(/src="\/brand-mark\.png"/, `src="${mark}"`)
  .replace(/href="\/(?!\/)([^"]*)"/g, `href="${SITE}/$1"`)
  // Discord opens in a new tab, so a person in the middle of a setup keeps this page.
  .replace(/href="(https:\/\/discord\.gg\/[^"]+)"(?! target=)/g, 'href="$1" target="_blank"')
  .replace(/\s+$/, "");
if (/\{\{|href="\/[^/]|src="\/[^/]/.test(html)) fail("the site footer has markup the generator does not handle");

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
// The footer's own rules, and the shared ones its markup uses.
const KEEP = [/^footer\.site\b/, /^\.wrap$/, /^\.brand(:hover| img)?$/, /^a:focus-visible$/];
const keepSel = (s) => KEEP.some((re) => re.test(s));
const scope = (s) => (s.startsWith("footer.site") ? s.replace("footer.site", SCOPE) : `${SCOPE} ${s}`);
function emit(nodes) {
  const out = [];
  for (const n of nodes) {
    if (n.at) {
      if (!/^@media\s*\(\s*max-width:\s*\d+px\s*\)$/.test(n.at)) continue;
      const kids = emit(n.children);
      if (kids.length) out.push(`${n.at.replace(/^@media/, "@container")} {\n${kids.map((k) => `  ${k}`).join("\n")}\n}`);
    } else if (n.sel === ":root") {
      out.push(`${SCOPE} { ${n.body.replace(/\s*\n\s*/g, " ")} }`);
    } else {
      const sels = n.sel.split(",").map((s) => s.trim()).filter(keepSel);
      if (sels.length) out.push(`${sels.map(scope).join(", ")} { ${n.body.replace(/\s*\n\s*/g, " ")} }`);
    }
  }
  return out;
}
const rules = emit(parse(css));
if (!rules.some((r) => r.startsWith(`${SCOPE} {`))) fail("the site style sheet has no footer rule");
const base = [
  `${SCOPE} { font-family: var(--font-body); line-height: var(--lh-body); }`,
  `${SCOPE}, ${SCOPE} *, ${SCOPE} *::before, ${SCOPE} *::after { box-sizing: border-box; }`,
  `${SCOPE} p { margin: 0; }`,
];
// In the page the footer sits in the content column, so its row lines up with
// the steps above it instead of the site's wider page width.
const fit = [
  // The full width of the scrolling area, not the 920 px content column, so the grouped columns sit in one low row as on the site.
  // The site switches layout by the viewport width. Here the footer is narrower than the viewport, so the same breakpoints are container queries on the footer.
  `${SCOPE} { width: 100%; max-width: none; margin: 32px 0 0; background: transparent; container-type: inline-size; }`,
  `${SCOPE} .wrap, ${SCOPE} .wrap.fwide { width: 100%; margin: 0; }`,
  // A slightly tighter gap between the groups, so all five fit one row from a 1440 px window beside the step rail.
  `${SCOPE} .fgroups { column-gap: var(--space-3); }`,
];
const cssOut = `/* Generated by scripts/sync_site_footer.mjs from the HOI4 Factory site source. Do not edit.\n   Every selector sits under ${SCOPE}, so the site's rules never reach the app. */\n${[...base, ...rules, ...fit].join("\n")}\n`;
const tsOut = `// Generated by scripts/sync_site_footer.mjs from the HOI4 Factory site source. Do not edit.\n// The inner markup of the site footer, with absolute links to ${SITE}.\nexport const SITE_FOOTER_HTML = ${JSON.stringify(html)};\n`;

let drift = false;
for (const [file, text] of [[outTs, tsOut], [outCss, cssOut]]) {
  if (check) {
    const now = existsSync(file) ? norm(readFileSync(file, "utf8")) : null;
    if (now !== text) { console.error(`sync_site_footer: ${file} differs from the site source. Run the script without --check.`); drift = true; }
  } else writeFileSync(file, text, { encoding: "utf8" });
}
if (check) process.exit(drift ? 1 : 0);
console.log(`wrote ${outTs} and ${outCss}`);
