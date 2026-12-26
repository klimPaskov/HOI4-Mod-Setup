// Shared pieces of the web edition's click audit: the network stand-ins, a
// folder chooser that works in every engine, a small ZIP reader, and the
// control driver. Used by web-click-audit.spec.ts.

import type { BrowserContext, Page, Route } from "@playwright/test";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { deflateSync, inflateRawSync } from "node:zlib";
import { join } from "node:path";

export const COMMIT = "0b124ad9d3121fda5eb3cc5ff365f74a28db0f8f";
export const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST" };
const FREE_RELAY = /^https:\/\/assistant\.hoi4factory\.app\//;

/** What the stand-ins answer, switchable while a scenario runs. */
export interface Net {
  /** Anthropic, OpenRouter and the free relay: how they answer the analysis. */
  assistant: "ok" | "rate-limit" | "bad-key" | "garbage" | "down";
  /** GitHub's REST API. */
  github: "ok" | "rate-limit" | "error" | "down";
  /** raw.githubusercontent.com. */
  raw: "ok" | "missing";
  /** Raw requests wait here when set, so a download can be captured midway. */
  hold: Promise<void> | null;
  /** Requests that left the page, by host. */
  hosts: Set<string>;
  /** Count of requests to anything but the page itself. */
  outside: number;
}

const rawCache = new Map<string, { status: number; headers: Record<string, string>; body: Buffer }>();

function analysisFor(prompt: string): unknown {
  const inputSha256 = /input_sha256=([0-9a-f]{64})/.exec(prompt)![1];
  const input = JSON.parse(prompt.slice(prompt.indexOf("\ninput=") + "\ninput=".length)) as { mode: string; constraints: { requested_mod_name?: string; component_registry: { component_ids: string[] } } };
  const existing = input.mode === "existing_project_semantics";
  const name = input.constraints.requested_mod_name ?? (existing ? "Event Chain Mod" : "Iron Dawn");
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const proposal = (key: string, value: unknown) => ({ key, value, confidence: 0.9, reason: "Fits the brief.", evidence_refs: [] });
  return {
    schema_version: "1.0.0",
    analysis_id: "web-audit",
    mode: input.mode,
    input_sha256: inputSha256,
    project_summary: existing ? "An event chain mod with a crisis storyline." : "A Balkan alternate-history mod driven by events.",
    proposals: [
      proposal("display_name", name), proposal("project_id", id), proposal("script_prefix", "ecm"), proposal("primary_namespace", "ecm"),
      proposal("project_description", existing ? "A crisis told through linked events." : "Balkan nations rise in 1936."),
      proposal("descriptor_tags", ["Events"]), proposal("folder_profile", ["events", "common", "localisation/english"]),
      proposal("agents_profile", "default"), proposal("localisation_convention", "english"), proposal("documentation_convention", "markdown"),
    ],
    component_recommendations: input.constraints.component_registry.component_ids.includes("workflow.super_events")
      ? [{ component_id: "workflow.super_events", recommendation: "recommended", reason: "The mod tells its story through events." }]
      : [],
    warnings: [],
  };
}

async function answerAssistant(route: Route, net: Net): Promise<void> {
  const request = route.request();
  net.outside += 1;
  if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
  if (net.assistant === "down") return route.abort("failed");
  if (net.assistant === "rate-limit") return route.fulfill({ status: 429, headers: CORS, contentType: "application/json", body: "{}" });
  if (net.assistant === "bad-key") return route.fulfill({ status: 401, headers: CORS, contentType: "application/json", body: JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }) });
  const body = JSON.parse(request.postData() ?? "{}") as { messages?: Array<{ content: unknown }>; input?: unknown };
  const message = (body.messages ?? []).map((item) => (typeof item.content === "string" ? item.content : JSON.stringify(item.content))).find((text) => text.includes("input_sha256="));
  if (net.assistant === "garbage") {
    const text = "I could not produce JSON for this.";
    return route.fulfill(replyFor(request.url(), text));
  }
  // The description wand sends a note, not an analysis input.
  if (!message) return route.fulfill(replyFor(request.url(), JSON.stringify({ description: "A fuller description of a Balkan alternate-history mod driven by events and decisions." })));
  const analysis = analysisFor(message);
  return route.fulfill(replyFor(request.url(), JSON.stringify(analysis)));
}

function replyFor(url: string, text: string) {
  const anthropic = url.startsWith("https://api.anthropic.com");
  const body = anthropic
    ? { type: "message", role: "assistant", stop_reason: "end_turn", content: [{ type: "text", text }] }
    : { id: "audit", object: "chat.completion", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: text } }] };
  return { status: 200, contentType: "application/json", headers: CORS, body: JSON.stringify(body) };
}

/** Put every outside host behind a local stand-in. Mod files and keys never
 * leave the test. Raw source files are fetched once per run and kept. */
export async function stubNetwork(context: BrowserContext): Promise<Net> {
  const net: Net = { assistant: "ok", github: "ok", raw: "ok", hold: null, hosts: new Set(), outside: 0 };
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (!["127.0.0.1", "localhost"].includes(url.hostname) || url.port !== "4173") net.hosts.add(url.host);
  });
  await context.route("https://api.github.com/**", async (route) => {
    net.outside += 1;
    const url = route.request().url();
    if (net.github === "rate-limit") {
      return route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ message: "API rate limit exceeded" }), headers: { "access-control-allow-origin": "*", "access-control-expose-headers": "x-ratelimit-remaining,x-ratelimit-reset", "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 1800) } });
    }
    if (net.github === "down") return route.abort("failed");
    if (net.github === "error") return route.fulfill({ status: 500, contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } });
    const body = url.endsWith("/Agentic-HOI4-Modding") ? { default_branch: "main" } : { sha: COMMIT };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });
  });
  await context.route("https://raw.githubusercontent.com/**", async (route) => {
    net.outside += 1;
    if (net.raw === "missing") return route.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "Not Found" });
    if (net.hold) await net.hold;
    const url = route.request().url();
    let entry = rawCache.get(url);
    if (!entry) {
      // GitHub does not answer now and then. The page asks again by itself.
      const response = await route.fetch().catch(() => null);
      if (!response) return route.abort("failed");
      entry = { status: response.status(), headers: response.headers(), body: await response.body() };
      if (entry.status === 200) rawCache.set(url, entry);
    }
    return route.fulfill({ status: entry.status, headers: entry.headers, body: entry.body });
  });
  await context.route(/^https:\/\/api\.anthropic\.com\//, (route) => answerAssistant(route, net));
  await context.route(/^https:\/\/openrouter\.ai\/api\//, (route) => answerAssistant(route, net));
  await context.route(FREE_RELAY, (route) => answerAssistant(route, net));
  // Links the page opens in a new tab land on a blank stand-in.
  await context.route(/^https:\/\/(github\.com|openrouter\.ai|platform\.claude\.com|aistudio\.google\.com|console\.x\.ai|ko-fi\.com|platform\.deepseek\.com|bigmodel\.cn|docs\.ollama\.com|hoi4factory\.app)\/(?!api\/)/, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>stand-in</title><p>stand-in</p>" }));
  return net;
}

export interface TreeFile { path: string; data: Buffer }

export function readTree(root: string, prefix = ""): TreeFile[] {
  const files: TreeFile[] = [];
  for (const name of readdirSync(join(root, prefix)).sort()) {
    const relative = prefix ? `${prefix}/${name}` : name;
    if (statSync(join(root, relative)).isDirectory()) files.push(...readTree(root, relative));
    else files.push({ path: relative, data: readFileSync(join(root, relative)) });
  }
  return files;
}

/** The files of a ZIP, read from its central directory. */
export function readZip(zip: Buffer): TreeFile[] {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("Not a ZIP file.");
  const count = zip.readUInt16LE(end + 10);
  let offset = zip.readUInt32LE(end + 16);
  const files: TreeFile[] = [];
  for (let index = 0; index < count; index += 1) {
    const method = zip.readUInt16LE(offset + 10);
    const size = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extra = zip.readUInt16LE(offset + 30);
    const comment = zip.readUInt16LE(offset + 32);
    const local = zip.readUInt32LE(offset + 42);
    const path = zip.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");
    offset += 46 + nameLength + extra + comment;
    if (path.endsWith("/")) continue;
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const raw = zip.subarray(start, start + size);
    files.push({ path, data: method === 0 ? Buffer.from(raw) : inflateRawSync(raw) });
  }
  return files;
}

/** Choose a folder the way the picker reports one, in any engine. */
export async function chooseFolder(page: Page, name: string, files: TreeFile[]): Promise<void> {
  // The folder input is on the folder card the Import card opens.
  if (await page.locator("input[webkitdirectory]").count() === 0) await page.getByRole("button", { name: /Import existing mod/ }).click();
  await page.evaluate(({ folder, items }) => {
    const input = document.querySelector<HTMLInputElement>("input[webkitdirectory]")!;
    const list = items.map((item) => {
      const bytes = Uint8Array.from(atob(item.data), (character) => character.charCodeAt(0));
      const file = new File([bytes], item.path.split("/").pop()!);
      Object.defineProperty(file, "webkitRelativePath", { value: `${folder}/${item.path}` });
      return file;
    });
    Object.defineProperty(input, "files", { value: list, configurable: true });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, { folder: name, items: files.map((file) => ({ path: file.path, data: file.data.toString("base64") })) });
}

// ---------------------------------------------------------------- audit

export interface Row {
  engine: string;
  width: number;
  scenario: string;
  state: string;
  kind: string;
  label: string;
  outcome: string;
  detail?: string;
}

/** The one-pixel PNG used for image inputs. */
function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
/** A valid one-pixel PNG of the given colour. */
function pixel(red: number, green: number, blue: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, tail]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", deflateSync(Buffer.from([0, red, green, blue]))), chunk("IEND", Buffer.alloc(0))]);
}
const colour = (step: number) => pixel((40 + step * 53) % 256, (90 + step * 97) % 256, (160 + step * 29) % 256);
let pngCounter = 0;

const FLOW_NAMES = new Set(["Continue", "Back", "Download and review", "Download ZIP", "Prepare another mod", "Choose another assistant", "Fill in myself", "Try again", "Back to review"]);

/** Lines a browser prints by itself: a refused or failed request (Firefox words it as a CORS failure when the
 * scenario aborts the request) and WebKit's CSP line for Playwright's screenshot style element. */
const BROWSER_OWN_NOISE = /Failed to load resource|net::ERR_|due to access control|Fetch API cannot load|NetworkError|Load failed|status of (4|5)\d\d|Cross-Origin Request Blocked.*CORS request did not succeed|Refused to apply a stylesheet because its hash/;

export class Audit {
  readonly rows: Row[] = [];
  readonly problems: string[] = [];
  shots = 0;
  private fresh = 0;

  constructor(readonly page: Page, readonly net: Net, readonly engine: string, readonly width: number, readonly scenario: string, readonly out: string | undefined) {
    // A prompt about leaving the page is accepted so a scenario can reload.
    page.on("dialog", (dialog) => void dialog.accept());
    page.on("pageerror", (error) => this.problems.push(`pageerror: ${error.message.slice(0, 300)}`));
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const where = message.location();
      this.problems.push(`console: ${message.text().slice(0, 300)}${where.url ? ` @ ${where.url.slice(-60)}:${where.lineNumber}` : ""}`);
    });
  }

  /** What is left once the browser's own lines are removed: the console errors a
   * failed request makes the browser print, and WebKit's CSP line for the style
   * element Playwright injects to take a screenshot (once per screenshot, never
   * without one, and it only hides the text caret). */
  expectedResourceFailures(): string[] {
    return this.problems.filter((problem) => !BROWSER_OWN_NOISE.test(problem));
  }

  /** Text or a panel wider than the window is cut off by the page, however it looks in a still. */
  private async clipped(name: string): Promise<void> {
    const found = await this.page.evaluate(() => {
      const limit = window.innerWidth + 1;
      const wide = [...document.querySelectorAll<HTMLElement>(".web-shell .panel, .web-shell h1, .web-shell h2, .web-shell li, .web-shell p, .web-shell label")]
        .filter((element) => element.getClientRects().length > 0 && element.getBoundingClientRect().right > limit)
        // A list or code block that scrolls sideways on purpose (a scroller that holds no panel or heading) is not cut off.
        .filter((element) => {
          for (let parent = element.parentElement; parent && !parent.classList.contains("web-shell"); parent = parent.parentElement) {
            const overflow = getComputedStyle(parent).overflowX;
            if ((overflow === "auto" || overflow === "scroll") && parent.getBoundingClientRect().right <= limit && !parent.querySelector(".panel, h1")) return false;
          }
          return true;
        });
      return wide.slice(0, 3).map((element) => `${element.tagName.toLowerCase()} "${(element.textContent ?? "").trim().slice(0, 40)}" ends at ${Math.round(element.getBoundingClientRect().right)}`);
    });
    for (const line of found) this.problems.push(`layout: wider than the window in ${name}: ${line}`);
  }

  /** Controls a finger cannot hit reliably on a phone: under 44 px tall, listed once per
   * label and screen. They are written to the rows and reported by summarize.mjs; with
   * AUDIT_TOUCH_STRICT=1 they also fail the test. */
  readonly smallTargets: string[] = [];
  private async touch(name: string): Promise<void> {
    const found = await this.page.evaluate(() => {
      const targets = [...document.querySelectorAll<HTMLElement>(".web-shell button, .web-shell summary, .web-shell select, .web-shell textarea, .web-shell input:not([type=hidden]):not(.visually-hidden), .web-shell [role=button]")]
        .filter((element) => element.getClientRects().length > 0 && !element.closest(".visually-hidden") && !element.closest(".phase-list"));
      const small: string[] = [];
      for (const element of targets) {
        const input = element instanceof HTMLInputElement && (element.type === "checkbox" || element.type === "radio");
        // A box or radio is hit through its label row.
        const box = (input ? element.closest("label") ?? element : element).getBoundingClientRect();
        if (box.height < 43.5) small.push(`${element.tagName.toLowerCase()} "${(element.textContent || element.getAttribute("aria-label") || element.getAttribute("value") || (element as HTMLInputElement).name || "").trim().slice(0, 30)}" ${Math.round(box.height)} px`);
      }
      return small;
    });
    for (const line of found) {
      const entry = `${name}: ${line}`;
      if (!this.smallTargets.includes(entry)) this.smallTargets.push(entry);
      if (process.env.AUDIT_TOUCH_STRICT) this.problems.push(`touch: ${entry}`);
    }
  }

  async shot(name: string): Promise<void> {
    this.shots += 1;
    await this.clipped(name);
    if (this.width <= 760) await this.touch(name);
    if (!this.out) return;
    const folder = join(this.out, "shots", `${this.engine}-${this.width}`);
    mkdirSync(folder, { recursive: true });
    await this.page.waitForTimeout(250);
    await this.page.screenshot({ path: join(folder, `${this.scenario}--${String(this.shots).padStart(2, "0")}-${name}.png`) });
  }

  private row(state: string, kind: string, label: string, outcome: string, detail?: string): void {
    this.rows.push({ engine: this.engine, width: this.width, scenario: this.scenario, state, kind, label, outcome, detail });
  }

  /** Record a control the scenario clicked itself. */
  flow(state: string, label: string, kind = "button", detail?: string): void {
    this.row(state, kind, label, "ok-flow", detail);
  }

  private async fingerprint(): Promise<string> {
    return this.page.evaluate(() => {
      const root = document.querySelector(".web-shell");
      if (!root) return "none";
      const state = [...root.querySelectorAll<HTMLInputElement>("input,select,textarea")].map((element) => (element.type === "checkbox" || element.type === "radio" ? String(element.checked) : element.value)).join("|");
      const open = [...root.querySelectorAll("details")].map((details) => (details.open ? "1" : "0")).join("");
      let hash = 5381;
      const html = root.innerHTML;
      for (let index = 0; index < html.length; index += 1) hash = ((hash << 5) + hash + html.charCodeAt(index)) | 0;
      return `${html.length}:${hash}:${state}:${open}`;
    });
  }

  private async idle(): Promise<void> {
    await this.page.waitForFunction(() => !document.querySelector(".web-progress"), undefined, { timeout: 60_000 }).catch(() => undefined);
  }

  /** Tag every visible control and return what each one is. */
  private async tag(scopes: string[]): Promise<Array<{ n: number; kind: string; label: string; disabled: boolean; reason: string; flow: boolean; href: string | null; target: string | null; rel: string | null; accept: string | null; dir: boolean; multiple: boolean; readOnly: boolean }>> {
    return this.page.evaluate(({ flowNames, selector }) => {
      const win = window as unknown as { __audit?: number };
      win.__audit ??= 0;
      const visible = (element: Element) => {
        const style = getComputedStyle(element);
        if (style.visibility === "hidden" || style.display === "none") return false;
        // Inside a closed <details>, only its own summary can be reached.
        for (let parent = element.parentElement; parent; parent = parent.parentElement) {
          if (parent.tagName === "DETAILS" && !(parent as HTMLDetailsElement).open && !(element.tagName === "SUMMARY" && element.parentElement === parent)) return false;
        }
        return element.getClientRects().length > 0;
      };
      const found: Array<{ n: number; kind: string; label: string; disabled: boolean; reason: string; flow: boolean; href: string | null; target: string | null; rel: string | null; accept: string | null; dir: boolean; multiple: boolean; readOnly: boolean }> = [];
      const problem = document.querySelector(".web-problem")?.textContent?.trim() ?? "";
      const busy = Boolean(document.querySelector(".web-progress"));
      for (const element of document.querySelectorAll<HTMLElement>(selector)) {
        if (element.hasAttribute("data-audit")) continue;
        const input = element as HTMLInputElement;
        // File inputs are visually hidden inside a visible label.
        const shown = input.type === "file" ? Boolean(input.closest("label") && visible(input.closest("label")!)) : visible(element);
        if (!shown) continue;
        win.__audit! += 1;
        element.setAttribute("data-audit", String(win.__audit));
        const label = (element.getAttribute("aria-label") || (element.closest("label")?.textContent ?? "") || element.textContent || input.value || input.placeholder || "").replace(/\s+/g, " ").trim().slice(0, 90);
        const tagName = element.tagName.toLowerCase();
        const kind = tagName === "input" ? input.type : tagName === "a" ? "link" : tagName;
        const disabled = Boolean((element as HTMLButtonElement).disabled);
        let reason = "";
        if (disabled) {
          const text = element.closest("label")?.textContent ?? "";
          reason = element.getAttribute("title") || element.closest("label")?.getAttribute("title") || (/desktop|needs|only|unavailable|install|first/i.test(text) ? text.replace(/\s+/g, " ").trim().slice(0, 90) : "") || (busy ? "busy" : "") || (element.closest(".footer-actions") ? problem : "");
        }
        found.push({
          n: win.__audit!, kind, label, disabled, reason,
          // The step rail moves through the flow like Back and Continue, so the scenario drives it, not the sweep.
          flow: Boolean(element.closest(".footer-actions, .web-error-row, .phase-rail .phase-list")) || (kind === "button" && flowNames.includes(label)),
          href: element.getAttribute("href"), target: element.getAttribute("target"), rel: element.getAttribute("rel"),
          accept: element.getAttribute("accept"), dir: element.hasAttribute("webkitdirectory"), multiple: input.multiple === true,
          readOnly: (element as HTMLInputElement | HTMLTextAreaElement).readOnly === true,
        });
      }
      return found;
    }, { flowNames: [...FLOW_NAMES], selector: scopes.flatMap((scope) => ["button", "a[href]", "input", "select", "textarea", "summary"].map((tag) => `${scope} ${tag}`)).join(", ") });
  }

  /**
   * Exercise every visible control that does not move through the flow:
   * each must change something visible, open something, start a request or a
   * download, or say why it is off. Controls the page reveals while doing so
   * are exercised in later passes.
   */
  async controls(state: string, options: { scopes?: string[]; skip?: RegExp } = {}): Promise<void> {
    const scopes = options.scopes ?? [".web-shell"];
    const page = this.page;
    // React may rebuild a control the audit already exercised; it is not
    // exercised twice.
    const seen = new Set<string>();
    for (let pass = 0; pass < 4; pass += 1) {
      // Summaries last, so what they open is exercised before they close it again.
      const found = (await this.tag(scopes)).sort((left, right) => Number(left.kind === "summary") - Number(right.kind === "summary"));
      if (found.length === 0) break;
      const counts = new Map<string, number>();
      let added = 0;
      for (const control of found) {
        const base = `${control.kind}|${control.label}`;
        const occurrence = counts.get(base) ?? 0;
        counts.set(base, occurrence + 1);
        const key = `${base}|${occurrence}`;
        if (seen.has(key)) continue;
        seen.add(key);
        added += 1;
        const where = `[data-audit="${control.n}"]`;
        const locator = page.locator(where);
        const before = this.problems.length;
        if (options.skip?.test(control.label)) {
          this.row(state, control.kind, control.label, "ok-flow-listed", "left to the scenario: it changes what the screen is about");
          continue;
        }
        if (control.flow) {
          this.row(state, control.kind, control.label, control.disabled ? (control.reason ? "ok-disabled-explained" : "DISABLED-NO-REASON") : "ok-flow-listed", control.reason || undefined);
          continue;
        }
        if (control.disabled) {
          this.row(state, control.kind, control.label, control.reason ? "ok-disabled-explained" : "DISABLED-NO-REASON", control.reason || undefined);
          continue;
        }
        if (await locator.count() === 0) {
          this.row(state, control.kind, control.label, "gone", "The control left the page before it was reached.");
          continue;
        }
        // AUDIT_TRACE=1 names each control before it is touched, so a crash points at its cause.
        if (process.env.AUDIT_TRACE) console.log(`[audit] ${state}: ${control.kind} "${control.label}"`);
        try {
          await this.exercise(state, control, locator, where);
        } catch (error) {
          this.row(state, control.kind, control.label, "BLOCKED", String((error as Error).message).replace(/\s+/g, " ").slice(0, 420));
        }
        const fresh = this.problems.slice(before);
        if (fresh.length > 0 && this.rows.length > 0) {
          const last = this.rows[this.rows.length - 1];
          if (!BROWSER_OWN_NOISE.test(fresh.join(" "))) { last.outcome = `ERROR(${last.outcome})`; last.detail = fresh.join(" ; ").slice(0, 200); }
        }
      }
      if (added === 0) break;
    }
    // Leave nothing tagged, so the next state is enumerated afresh.
    await page.evaluate(() => document.querySelectorAll("[data-audit]").forEach((element) => element.removeAttribute("data-audit")));
  }

  private async exercise(state: string, control: { kind: string; label: string; href: string | null; target: string | null; rel: string | null; accept: string | null; dir: boolean; multiple: boolean; readOnly: boolean }, locator: ReturnType<Page["locator"]>, where: string): Promise<void> {
    const page = this.page;
    const { kind, label } = control;
    const timeout = { timeout: 8000 };
    const outsideBefore = this.net.outside;
    const effect = async (before: string) => {
      await this.idle();
      return (await this.fingerprint()) !== before || this.net.outside !== outsideBefore;
    };
    if (kind === "link") {
      const opens = control.target === "_blank" && /noopener/.test(control.rel ?? "");
      if (!opens) { this.row(state, kind, label, "LINK-LEAVES-APP", `href=${control.href} target=${control.target} rel=${control.rel}: it replaces the setup page`); return; }
      const popup = page.context().waitForEvent("page", { timeout: 15_000 });
      await locator.click(timeout);
      const opened = await popup;
      this.row(state, kind, label, "ok-opens-tab", opened.url().slice(0, 80));
      await opened.close();
      return;
    }
    if (kind === "file") {
      if (control.dir) { this.row(state, kind, label, "ok-flow-listed", "The folder chooser is driven by the scenario."); return; }
      const before = await this.fingerprint();
      if (control.accept?.includes("image")) await locator.setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: colour(pngCounter++) });
      else await locator.setInputFiles({ name: "notes.md", mimeType: "text/markdown", buffer: Buffer.from("# Notes\nThe mod is about the Balkans.\n") });
      await page.waitForTimeout(400);
      this.row(state, kind, label, (await effect(before)) ? "ok" : "DEAD", "file added");
      return;
    }
    if (kind === "select") {
      const current = await locator.inputValue();
      const options = await locator.locator("option").evaluateAll((items) => items.map((item) => (item as HTMLOptionElement).value));
      let changed = 0;
      for (const option of options) {
        if (option === current) continue;
        await locator.selectOption(option, timeout);
        await this.idle();
        if ((await locator.inputValue()) === option) changed += 1;
      }
      await locator.selectOption(current, timeout);
      await this.idle();
      this.row(state, kind, label, changed === Math.max(0, options.length - 1) ? "ok" : "DEAD", `${options.length} options, ${changed} chosen`);
      return;
    }
    if (kind === "text" || kind === "password" || kind === "textarea" || kind === "search" || kind === "url") {
      // A read-only field (the copy fallback holds text to select) is checked for that, not typed into.
      if (control.readOnly) {
        const text = await locator.inputValue();
        this.row(state, kind, label, text.trim() ? "ok-read-only" : "DEAD", text.trim() ? "read-only text to select" : "a read-only field with nothing in it");
        return;
      }
      const original = await locator.inputValue();
      await locator.fill(`${original}x`, timeout);
      const typed = (await locator.inputValue()) === `${original}x`;
      await locator.fill(original, timeout);
      await this.idle();
      this.row(state, kind, label, typed ? "ok" : "DEAD", "typed and restored");
      return;
    }
    if (kind === "checkbox" || kind === "radio") {
      const before = await this.fingerprint();
      const was = await locator.isChecked();
      // A radio is put back on the choice it was on, so later steps start from the defaults.
      const restore = kind === "radio" && !was ? await locator.evaluate((element) => {
        const input = element as HTMLInputElement;
        const other = [...document.querySelectorAll<HTMLInputElement>(`input[type=radio][name="${input.name}"]`)].find((item) => item.checked);
        other?.setAttribute("data-audit-restore", "1");
        return Boolean(other);
      }) : false;
      await locator.click(timeout);
      await this.idle();
      const now = await locator.isChecked();
      const outcome = kind === "checkbox" ? (now !== was ? "ok" : "DEAD") : (now ? (was ? "ok-already-chosen" : "ok") : "DEAD");
      this.row(state, kind, label, outcome, outcome === "DEAD" ? "state did not change" : undefined);
      // A ticked box goes back to how it was, so a later step still has its findings and choices.
      if (kind === "checkbox" && now !== was && (await locator.isEnabled())) {
        await locator.click(timeout);
        await this.idle();
      }
      if (restore) {
        const back = page.locator("[data-audit-restore]");
        if (!(await back.isDisabled())) await back.click(timeout);
        await back.evaluate((element) => element.removeAttribute("data-audit-restore"));
        await this.idle();
      }
      void before;
      return;
    }
    if (kind === "summary") {
      const details = locator.locator("xpath=..");
      const was = await details.evaluate((element) => (element as HTMLDetailsElement).open);
      await locator.click(timeout);
      const now = await details.evaluate((element) => (element as HTMLDetailsElement).open);
      this.row(state, kind, label, now !== was ? "ok" : "DEAD", was ? "closed" : "opened");
      return;
    }
    if (await locator.getAttribute("aria-pressed") === "true") { this.row(state, kind, label, "ok-already-chosen", "pressed"); return; }
    // A plain button: a visible change, a request, a download, or a new tab.
    const before = await this.fingerprint();
    const modal = "[role=dialog][aria-modal=true]";
    const modalBefore = await page.locator(modal).count();
    const download = page.waitForEvent("download", { timeout: 40_000 }).then(() => true, () => false);
    // A button may also open a page in a new tab (Link Discord signed out, on the web edition).
    const popup = page.context().waitForEvent("page", { timeout: 5000 }).then((opened) => opened, () => null);
    await locator.click(timeout);
    await page.waitForTimeout(150);
    // A button that opens a modal dialog (the rail's Account entry) is checked for that, and the dialog must
    // close again with Escape, so no person is left behind it. Its own screens have their own tests.
    if ((await page.locator(modal).count()) > modalBefore) {
      await page.keyboard.press("Escape");
      await this.idle();
      const stuck = (await page.locator(modal).count()) > modalBefore;
      this.row(state, kind, label, stuck ? "DIALOG-STUCK" : "ok-opens-dialog", stuck ? "the dialog did not close with Escape" : "opened a dialog that closes with Escape");
      void download;
      return;
    }
    const changed = await effect(before);
    const downloaded = changed ? false : await download;
    const opened = changed || downloaded ? null : await popup;
    if (opened) { this.row(state, kind, label, "ok-opens-tab", opened.url().slice(0, 80)); await opened.close(); return; }
    this.row(state, kind, label, changed || downloaded ? "ok" : "DEAD", downloaded ? "download" : undefined);
    void where;
  }
}

export function writeRows(out: string | undefined, audit: Audit): void {
  if (!out) return;
  mkdirSync(join(out, "rows"), { recursive: true });
  writeFileSync(join(out, "rows", `${audit.engine}-${audit.width}-${audit.scenario}.json`), JSON.stringify({ shots: audit.shots, rows: audit.rows, problems: audit.problems, smallTargets: audit.smallTargets }, null, 1));
}
