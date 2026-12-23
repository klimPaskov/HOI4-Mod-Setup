// Turns the one-line messages the setup steps report into a banner: a tone, a
// plain heading that says what happened, a body that says what to do next, and
// the raw text (paths, ids, command output) kept under "Show details".

import { FREE_OFTEN, FREE_USED_UP, freeBackAt } from "./freeModels";
import type { BannerTone } from "./ui/Banner";

export interface StateMessage {
  tone: BannerTone;
  heading: string;
  body?: string;
  /** The original text when it holds paths, ids or tool output. */
  details?: string;
  /** What kind of problem this is, so a screen can offer the matching action. */
  kind?: "download" | "disk" | "permission" | "key" | "limit" | "client" | "version" | "tool" | "rollback" | "progress";
}

export interface StateMessageContext {
  /** The chosen provider's name, as the provider choice shows it. */
  assistant?: string;
  /** Whether the free assistant is the selected one. */
  freeAssistant?: boolean;
  /** Display names of installed clients the selected source version does not offer. */
  unavailableClients?: string[];
  /** False for a new setup, where no client files exist yet; true or unset for Manage. */
  maintenance?: boolean;
  /** True in the web edition: bodies then give no advice that needs the desktop app. */
  web?: boolean;
}

/** Web bodies for the kinds whose desktop advice (a folder on disk, Repair, recovery) does not apply in a browser. */
const WEB_BODIES: Partial<Record<NonNullable<StateMessage["kind"]>, string>> = {
  disk: "Your browser could not save the ZIP. Free some space where downloads go, then download it again.",
  permission: "Your browser could not read or save a file. Choose the folder again, or allow downloads for this page.",
  tool: "The ZIP still works. Install the tool on your computer before you start your coding client.",
  rollback: "Nothing was changed on your computer. You can start again.",
  progress: undefined,
};

function forWeb(described: StateMessage): StateMessage {
  const body = (described.kind && WEB_BODIES[described.kind]) ?? described.body?.replace(/\s*Recovery still works\./g, "").replace(/\s*Repair under Manage installation[^.]*\./g, "");
  return { ...described, body };
}

const PATH_PATTERN = /(?:[A-Za-z]:[\\/]|\\\\|~\/|\/(?:Users|home|tmp|var|mnt|opt|private|Volumes|etc)\/)[^\s"'`,;()]+/g;
const ID_PATTERN = /\b(?:op|operation|transaction|plan)[ _-]?(?:id[ :]*)?[0-9a-f]{8,}\b|\b[0-9a-f]{32,64}\b/gi;

function firstSentence(text: string): { first: string; rest: string } {
  const colon = text.indexOf(": ");
  const stop = text.search(/[.!?](\s|$)/);
  // "X could not finish: reason" reads best as heading X and body reason.
  if (colon > 0 && (stop < 0 || colon < stop) && colon < 110) {
    return { first: text.slice(0, colon), rest: text.slice(colon + 2) };
  }
  if (stop < 0) return { first: text, rest: "" };
  return { first: text.slice(0, stop + 1), rest: text.slice(stop + 1).trim() };
}

function withoutRawValues(text: string): { text: string; raw: boolean } {
  let raw = false;
  const cleaned = text
    .replace(PATH_PATTERN, () => { raw = true; return "the folder shown under Show details"; })
    .replace(ID_PATTERN, () => { raw = true; return "(see details)"; });
  return { text: cleaned, raw };
}

function capitalise(text: string): string {
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : text;
}

function trimHeading(text: string): string {
  const clean = text.replace(/[.:]\s*$/, "").trim();
  return clean.length > 96 ? `${clean.slice(0, 93).trimEnd()}…` : clean;
}

/** One banner for a message a setup step reported. The exact message stays under Show details for a report. */
export function describeStateMessage(message: string, context: StateMessageContext = {}): StateMessage {
  const described = context.web ? forWeb(describe(message, context)) : describe(message, context);
  const text = message.trim();
  const shown = [described.heading, described.body].filter(Boolean).join(" ");
  return described.details || shown.replace(/[.\s]+$/, "") === text.replace(/[.\s]+$/, "") ? described : { ...described, details: text };
}

function describe(message: string, context: StateMessageContext): StateMessage {
  const text = message.trim();
  const { text: safe, raw } = withoutRawValues(text);
  const details = raw ? text : undefined;
  const assistant = context.assistant ?? "The setup assistant";

  if (/was undone and your mod is as it was/i.test(text)) {
    const rest = text.replace(/^.*?was undone and your mod is as it was\.\s*/i, "");
    return { tone: "success", kind: "rollback", heading: "Your mod is back to how it was", body: rest || "Nothing from the stopped setup is left in your mod. You can start setup again.", details };
  }
  if (context.unavailableClients?.length && /coding (?:client|environment)|client|cannot keep|not (?:in|offered by) this (?:source )?version|not offered|does not offer/i.test(text)) {
    const names = context.unavailableClients;
    if (context.maintenance === false) {
      const list = names.join(" and ");
      return { tone: "warning", kind: "client", heading: `${list} ${names.length === 1 ? "is" : "are"} not available in this version`, body: `The selected version of the kit has no files for ${list}. Choose another coding client, then prepare the changes again.`, details: text };
    }
    return {
      tone: "warning",
      kind: "client",
      heading: `This version cannot keep ${names.join(" and ")}`,
      body: `Your mod has files for ${names.join(" and ")}, but the selected version of the kit does not include ${names.length === 1 ? "that client" : "those clients"}. Choose another version under Update source, or untick ${names.length === 1 ? "it" : "them"} in Add or remove parts. Its files stay until you decide.`,
      details: text,
    };
  }
  if (/no space left|disk (?:is )?full|os error 28\b|ENOSPC|not enough (?:free )?(?:disk )?space/i.test(text)) {
    return { tone: "error", kind: "disk", heading: "Your disk is full", body: "Free some space on this drive, then try again. Setup changes nothing until there is room.", details: text };
  }
  if (/permission denied|access is denied|os error (?:5|13)\b|EACCES|EPERM|read-only file system|not allowed to write|cannot write/i.test(text)) {
    return { tone: "error", kind: "permission", heading: "Setup cannot write to this folder", body: "Another program may be using a file there, or your account may not be allowed to change it. Close your coding clients and the game, or choose a folder in your own user folder, then try again.", details: text };
  }
  if (/authentication was not accepted|invalid (?:api )?key|key (?:was )?(?:rejected|not accepted)|credential (?:was )?(?:rejected|not accepted)|credential needs attention|reconnect the setup assistant|unauthori[sz]ed|\b401\b|\b403\b/i.test(text)) {
    return { tone: "error", kind: "key", heading: "Your key or sign-in was not accepted", body: "Check that the key is copied in full and still active in your account, then connect again. Or choose the free assistant, which needs no key.", details: text };
  }
  if (FREE_USED_UP.test(text)) {
    return { tone: "warning", kind: "limit", heading: "The free assistant is used up for today", body: `Everyone shares one daily amount. ${freeBackAt()} To go on now, choose Use my own AI to connect your own account or key.`, details };
  }
  if (FREE_OFTEN.test(text)) {
    return { tone: "warning", kind: "limit", heading: "You have used your share of the free assistant", body: "Everyone gets a fair part of the day. Try again in an hour or tomorrow. To go on now, choose Use my own AI to connect your own account or key.", details };
  }
  if (/free assistant is busy/i.test(text)) {
    return { tone: "warning", kind: "limit", heading: "The free assistant is busy", body: "Wait a minute and try again. To go on now, choose Use my own AI to connect your own account or key.", details };
  }
  if (/free assistant is not available/i.test(text)) {
    return { tone: "warning", kind: "limit", heading: "The free assistant is not available right now", body: "Everyone shares one daily limit for the free model. Try again later, or choose Use my own AI to connect your own account or key.", details };
  }
  if (/usage is (?:currently )?limited|rate limit|daily limit|quota/i.test(text)) {
    return context.freeAssistant
      ? { tone: "warning", kind: "limit", heading: "The free assistant has reached today's limit", body: "Everyone shares one daily limit for the free model. Try again later, or choose Use my own AI to connect your own account or key. Recovery still works.", details }
      : { tone: "warning", kind: "limit", heading: `${assistant} has reached its usage limit`, body: "Try again when your plan allows it, or choose another assistant on the first step. Recovery still works.", details };
  }
  if (/full immutable commit SHA|(?:commit|release|revision|\bref\b|tag)[^.]*(?:not found|invalid|unknown|does not exist|could not be (?:found|resolved))|(?:not found|invalid|unknown)[^.]*(?:commit|release|revision|\bref\b|tag)/i.test(text)) {
    return { tone: "error", kind: "version", heading: "That version was not found", body: "Check the commit or release under Update source. A commit is the full 40-character code shown on GitHub. Or choose Latest verified source.", details: text };
  }
  const tool = text.match(/\b(Git|Node\.js|Python)\b[^.]*\b(?:is missing|was not found|not found|is not installed|not installed)\b/i);
  if (tool) {
    const name = tool[1].toLowerCase() === "git" ? "Git" : tool[1].toLowerCase() === "python" ? "Python" : "Node.js";
    return { tone: "warning", kind: "tool", heading: `${name} is missing`, body: firstSentence(safe).rest || `Install ${name}, then choose Check again.`, details };
  }
  if (/download|could not (?:be )?(?:fetched|fetch)|could not resolve the source|network error|timed out|source (?:is )?unavailable|installation plan is unavailable|plan is unavailable|HTTP \d{3}/i.test(text)) {
    const { first, rest } = firstSentence(safe);
    return { tone: "error", kind: "download", heading: /plan is unavailable/i.test(text) ? "The changes could not be prepared" : "The setup files could not be downloaded", body: /plan is unavailable/i.test(text) ? [capitalise(rest || first), "Choose Try again. Nothing was changed."].filter(Boolean).join(" ") : "Check your internet connection, then choose Try again. Nothing was changed.", details: details ?? text };
  }
  if (/^(?:Preparing|Running|Checking|Scan results are ready|Review returned|Review and confirm|Confirm the|Run .* and confirm)/i.test(text)) {
    const { first, rest } = firstSentence(safe);
    return { tone: "info", kind: "progress", heading: trimHeading(first), body: rest || undefined, details };
  }
  const { first, rest } = firstSentence(safe);
  const failure = /could not|did not|failed|stopped|refused|unavailable|not allowed|cannot|can't|invalid|incomplete|no longer/i.test(text);
  const guidance = /^(?:Choose|Wait|Enter|Sign in|Connect|Open|Finish|Review|Install|Update|Check|Scan|Return)/i.test(text);
  return {
    tone: failure ? "error" : guidance ? "info" : "warning",
    heading: trimHeading(capitalise(first)),
    body: rest ? capitalise(rest) : failure ? "Nothing in your mod was changed. Try again, or go Back and check the earlier step." : undefined,
    details,
  };
}
