// Layout pieces shared by the desktop app and the web edition: the step rail,
// paths with Copy, the example first message, the client checkbox card and
// the completion screen's frame. None of them calls the desktop runtime.

import { Fragment, useId, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

/** The icon of each step, by its name. Setup and Manage share them in the app and the web edition. */
const STEP_ICONS: Record<string, IconName> = {
  Project: "folder", Scan: "folderSearch", Components: "box", Workflows: "workflow", Git: "git", Install: "download", Ready: "success",
  Overview: "parts", Update: "refresh", Repair: "wrench", "Change parts": "sliders", Remove: "remove", Review: "clipboard", Conflicts: "conflict",
  Apply: "download", Result: "success", Recovery: "undo",
};

export interface RailItem { id: string; label: string }

/**
 * The one-line step position for a compact rail: "Step 3 of 5: Workflows" on
 * every step, counted from the same list the rail shows, and on the start
 * screen (which is not a step) how many steps follow.
 */
export function stepSummary(items: RailItem[], active: number): string {
  if (items.length === 0) return "";
  if (active < 0 || active >= items.length) return `Start: ${items.length} ${items.length === 1 ? "step follows" : "steps follow"}`;
  return `Step ${active + 1} of ${items.length}: ${items[active].label}`;
}

/** One page of the active step, in the short list below it. target is what a click opens. */
export interface RailPage<T extends string = string> { id: T; label: string; state: "done" | "current" | "later"; target?: T }

/**
 * The pages of the active step, in order: the ones before the current page are
 * done and open again, a later one opens only when it is in reach. A step with
 * a single page has none to show.
 */
export function railPages<T extends string>(pages: Array<{ id: T; label: string }>, current: T, opens: (id: T, index: number) => boolean): RailPage<T>[] {
  const at = pages.findIndex((page) => page.id === current);
  if (pages.length < 2 || at < 0) return [];
  return pages.map((page, index) => ({ ...page, state: index < at ? "done" : index === at ? "current" : "later", target: index !== at && opens(page.id, index) ? page.id : undefined }));
}

/**
 * The step list beside every screen. summary sits above the list (the web
 * shows "Step 3 of 6" there in its phone bar view). One fixed list per task; the active step
 * is marked, earlier steps carry a tick. footer holds the links below it.
 *
 * With onSelect, every other step is a button. The ones reachable(index)
 * allows open: earlier steps, and later steps already visited whose inputs
 * have not changed since, so Back never strands the user (a reachable later
 * step is "visited"). The rest are disabled buttons, out of the tab order,
 * with reason(index) as their tooltip and description: not reached yet,
 * changed since, or locked while something runs.
 */
export function StepRail({ home, heading, label, items, active, footer, summary, reachable, reason, onSelect, pages = [], onPage }: { /** The pages of the active step, shown unfolded below it. */ pages?: RailPage[]; onPage?: (target: string) => void; heading: string; label: string; items: RailItem[]; active: number; footer?: ReactNode; /** The desktop app's Home, above the steps. reason says why it is off right now. */ home?: { active: boolean; reason?: string; onOpen: () => void }; summary?: ReactNode; reachable?: (index: number) => boolean; reason?: (index: number) => string | undefined; onSelect?: (index: number) => void }) {
  return <nav className="phase-rail" aria-label={label}>
    {home && <button type="button" className={`rail-home${home.active ? " active" : ""}`} aria-current={home.active ? "page" : undefined} disabled={Boolean(home.reason) && !home.active} title={home.reason} onClick={home.onOpen}><Icon name="home" size={24} /><span>Home</span></button>}
    {items.length > 0 && <div className="rail-label">{heading}</div>}
    {items.length > 0 && summary && <div className="rail-summary">{summary}</div>}
    {items.length > 0 && <ol className="phase-list">
      {items.map((item, index) => {
        const isActive = index === active;
        const completed = index < active;
        const interactive = Boolean(onSelect) && !isActive;
        const open = interactive && reachable?.(index) === true;
        const visited = open && index > active;
        const why = interactive && !open ? reason?.(index) : undefined;
        const content = <><Icon name={STEP_ICONS[item.label] ?? "file"} size={24} className="phase-icon" /><span className="phase-label">{item.label}</span>{completed && <Icon name="check" className="phase-done" />}{completed && <span className="visually-hidden"> (done)</span>}{visited && <span className="visually-hidden"> (visited)</span>}</>;
        return <Fragment key={item.id}><li className={["phase-item", isActive && "active", completed && "completed", visited && "visited", open && "navigable", interactive && !open && "unavailable"].filter(Boolean).join(" ")} aria-current={isActive ? "step" : undefined}>
          {interactive
            ? <button type="button" className="phase-link" disabled={!open} title={why} onClick={() => { if (open) onSelect?.(index); }}>{content}</button>
            : content}
        </li>{isActive && pages.length > 0 && <li className="phase-pages"><ol aria-label={`Pages of ${item.label}`}>
          {pages.map((page) => <li key={page.id} className={`phase-page ${page.state}`} aria-current={page.state === "current" ? "page" : undefined}>
            {page.target
              ? <button type="button" className="phase-page-link" onClick={() => { if (page.target) onPage?.(page.target); }}>{page.label}</button>
              : <span className="phase-page-link">{page.label}</span>}
            {page.state === "done" && <><Icon name="check" /><span className="visually-hidden"> (done)</span></>}
          </li>)}
        </ol></li>}</Fragment>;
      })}
    </ol>}
    {footer && <div className="rail-footer">{footer}</div>}
  </nav>;
}

/** A path as people write it: Windows' verbatim prefix (`\\?\` and `\\?\UNC\`) is left out. */
export function displayPath(path: string): string {
  if (path.startsWith("\\\\?\\UNC\\")) return `\\\\${path.slice(8)}`;
  if (path.startsWith("\\\\?\\")) return path.slice(4);
  return path;
}

/** A path that wraps after its folder separators instead of in the middle of a name. */
export function PathText({ path: raw, className }: { path: string; className?: string }) {
  const path = displayPath(raw);
  const parts = path.split(/(?<=[\\/])/);
  // Text and break hints sit directly in the code element, so it reads (and is found) as one path.
  return <code className={["path-text", className].filter(Boolean).join(" ")} title={path}>{parts.map((part, index) => <Fragment key={index}>{part}{index < parts.length - 1 && <wbr />}</Fragment>)}</code>;
}

async function browserCopy(text: string) {
  await navigator.clipboard.writeText(text);
}

function useCopy(copyText: (text: string) => Promise<void>) {
  const [status, setStatus] = useState("");
  const copy = async (text: string) => {
    try {
      await copyText(text);
      setStatus("Copied.");
    } catch {
      setStatus("Copying was blocked. Select the text and copy it.");
    }
  };
  const live = <><span className="visually-hidden" aria-live="polite">{status}</span>{status && <small className="muted copy-status" aria-hidden="true">{status}</small>}</>;
  return { copy, live };
}

/** A path with a Copy button, for folders a person opens or pastes elsewhere. */
export function CopyablePath({ path: raw, label, copyText = browserCopy, action }: { path: string; label: string; copyText?: (text: string) => Promise<void>; action?: ReactNode }) {
  const path = displayPath(raw);
  const { copy, live } = useCopy(copyText);
  return <div className="copyable-path">
    <span className="copyable-path-label">{label}</span>
    <div className="copyable-path-row"><PathText path={path} />{action}<button type="button" className="button secondary copy-button" aria-label={`Copy ${label.toLowerCase()}`} onClick={() => void copy(path)}><Icon name="copy" />Copy</button></div>
    {live}
  </div>;
}

/** A command on its own line with a Copy button, to run in a terminal. */
export function CopyableCommand({ command, copyText = browserCopy }: { command: string; copyText?: (text: string) => Promise<void> }) {
  const { copy, live } = useCopy(copyText);
  return <div className="copyable-path">
    <div className="copyable-path-row"><code className="path-text">{command.split(" ").map((word, index) => <Fragment key={index}>{index > 0 && " "}{word.startsWith("-") ? <span className="command-option">{word}</span> : word}</Fragment>)}</code><button type="button" className="button secondary copy-button" aria-label="Copy the command" onClick={() => void copy(command)}><Icon name="copy" />Copy</button></div>
    {live}
  </div>;
}

/** A small Copy button for a short command shown just before it. */
export function CopyCommandButton({ command, label = "Copy", name = `Copy the command ${command}`, copyText = browserCopy }: { command: string; label?: string; name?: string; copyText?: (text: string) => Promise<void> }) {
  const { copy, live } = useCopy(copyText);
  return <span className="copy-command"><button type="button" className="text-button copy-command-button" aria-label={name} onClick={() => void copy(command)}>{label}</button>{live}</span>;
}

/** One example to type first; plain text, the agent reads the project instructions itself. */
export const FIRST_MESSAGE = "Read the project instructions, then add a new national focus tree for my country.";

/** The example first message with Copy. */
export function FirstMessage({ message = FIRST_MESSAGE, copyText = browserCopy }: { message?: string; copyText?: (text: string) => Promise<void> }) {
  const { copy, live } = useCopy(copyText);
  return <section className="panel first-message" aria-labelledby="first-message-title">
    <h2 id="first-message-title" className="section-label">Try this as your first message</h2>
    <div className="copyable-path-row"><p className="first-message-text">{message}</p><button type="button" className="button secondary copy-button" aria-label="Copy the first message" onClick={() => void copy(message)}><Icon name="copy" />Copy</button></div>
    {live}
  </section>;
}

/**
 * One coding client as a checkbox card, the same in Setup and Manage: ticked
 * cards are filled and outlined, the main client carries the one "Main" badge.
 * getIt is the link to get a missing client; lockedReason explains a box that
 * cannot be unticked.
 */
export function ClientCheckboxCard({ label, detail, checked, disabled, lockedReason, main, found, note, getIt, onChange }: { label: string; detail?: string; checked: boolean; disabled?: boolean; lockedReason?: string; main?: boolean; found?: boolean; note?: string; getIt?: ReactNode; onChange: (checked: boolean) => void }) {
  return <div className={`client-card coding-environment-option ${checked ? "selected" : ""}`} title={lockedReason}>
    <label className="client-card-main">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span className="client-card-copy coding-environment-copy"><strong>{label}</strong>{detail && <small>{detail}</small>}{found !== undefined && <small className={found ? "coding-environment-found" : "coding-environment-missing"}>{found ? "Found on this computer" : "Not found on this computer"}</small>}{note && <small className="coding-environment-note">{note}</small>}{lockedReason && <small className="client-card-locked">{lockedReason}</small>}</span>
      {main && <span className="status status-info">Main</span>}
    </label>
    {getIt && <span className="client-card-get">{getIt}</span>}
  </div>;
}

/**
 * The last screen's frame, in the owner's order: banner, title with the
 * success mark, the start action (the hero), the folder, the first message,
 * follow-ups, the tutorial, the community row and the readiness details.
 *
 * `start` as a function receives the title block, so the start action can put
 * its button on the same row as the title (the desktop's Open in <client>).
 * As plain content it goes under the title (the web edition's steps).
 */
export function CompletionLayout({ banner, state, title, line, beforeStart, start, folder, firstMessage, followUps, tutorial, community, details, detailsActions, celebration }: { banner?: ReactNode; state: "checking" | "pass" | "block"; title: string; line: string; beforeStart?: ReactNode; start: ReactNode | ((head: ReactNode) => ReactNode); folder?: ReactNode; firstMessage?: ReactNode; followUps?: ReactNode; tutorial?: ReactNode; community?: ReactNode; details: ReactNode; detailsActions?: ReactNode; celebration?: ReactNode }) {
  const head = <div className="completion-hero-head" aria-live="polite" aria-busy={state === "checking" || undefined}>
    <span className="completion-mark" aria-hidden="true">{state === "checking" ? "…" : state === "pass" ? <Icon name="check" size={32} /> : "!"}</span>
    <div><h2 id="completion-hero-title">{title}</h2><p>{line}</p></div>
  </div>;
  const inRow = typeof start === "function";
  return <div className="stack ready-screen">
    {celebration}
    {banner}
    {/* One green hero: the result, then how to start the agent, with no box of its own. */}
    <section className={`completion-hero ready-hero ready-banner ${state}${inRow ? " completion-hero-row" : ""}`} aria-labelledby="completion-hero-title">
      {inRow ? <div className="ready-start">{start(head)}</div> : <>
        {head}
        {beforeStart && <div className="completion-hero-before">{beforeStart}</div>}
        <div className="ready-start">{start}</div>
      </>}
      {inRow && beforeStart && <div className="completion-hero-before">{beforeStart}</div>}
    </section>
    {folder}
    {firstMessage}
    {followUps}
    {tutorial}
    {community && <section className="completion-community" aria-labelledby="ready-community-title">
      <h2 className="section-label completion-section-label" id="ready-community-title">Community</h2>
      {community}
    </section>}
    <details className="panel ready-details">
      <summary>Readiness details</summary>
      {details}
      {detailsActions && <div className="button-row ready-detail-actions">{detailsActions}</div>}
    </details>
  </div>;
}

/**
 * A long list of rows that opens on its first `initial` rows, with "Show all
 * N <noun>" below that expands it in place. The rows past `initial` stay in
 * the page, hidden, so a reader of the whole list (a test, the acceptance
 * run) still finds them.
 */
export function ExpandableList({ items, initial = 5, noun, className, label }: { items: Array<{ key: string; node: ReactNode }>; initial?: number; noun: string; className?: string; label?: string }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const extra = items.length - initial;
  return <>
    <div className={className} id={id} role="list" aria-label={label}>
      {items.map((item, index) => <div role="listitem" key={item.key} hidden={!expanded && index >= initial}>{item.node}</div>)}
    </div>
    {extra > 0 && <button type="button" className="text-button expandable-list-toggle" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>{expanded ? "Show fewer" : `Show all ${items.length} ${noun}`}</button>}
  </>;
}
