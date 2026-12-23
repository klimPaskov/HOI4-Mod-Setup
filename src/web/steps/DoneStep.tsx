// After the download: how to unpack the ZIP, and the readiness checks the
// desktop's Ready screen would show, with what is still left to do.

import { useEffect, useId, useRef, useState } from "react";
import type { MouseEvent, RefObject } from "react";
import { LinkDiscordCard } from "../../ui/accounts";
import { CommunityRow, tutorialVideoUrl } from "../../ui/community";
import { AgentLaunch } from "../../ui/agent-launch";
import { TutorialCard } from "../../ui/home";
import { CompletionLayout, CopyablePath, FirstMessage } from "../../ui/layout";
import { Confetti } from "../../ui/Confetti";
import { DesktopOnlyNote } from "../parts/DesktopOnly";
import { OFFICIAL_INSTALL_PAGES } from "../../ui/clients";
import { MOD_FOLDER, TERMINAL_LINE, enterAndStartCommand, startCommand } from "../next-steps";
import type { NextStepGroup } from "../next-steps";
import type { Platform, ReadinessCheck } from "../protocol";
import { Icon, type IconName } from "../../ui/Icon";

interface Props {
  kind: "new" | "existing";
  removal: boolean;
  layout: "overlay" | "full_copy";
  projectId: string;
  folderName: string | null;
  checks: ReadinessCheck[];
  platform: Platform;
  /** Empty for a removal. */
  steps: NextStepGroup[];
  onBack: () => void;
  onDownloadAgain: () => void;
  onLauncher: (() => void) | null;
  /** Changes the system the steps and the command are written for. */
  onPlatform?: (platform: Platform) => void;
  /** The mod's name, for the heading. */
  modName: string;
  /** The main coding client, and its name. */
  clientId: string;
  clientLabel: string;
  /** The ZIP the browser saved, shown beside the Download action. */
  zipName?: string;
  zipSize?: number;
}

const CELEBRATED_PREFIX = "hoi4-setup-celebrated:";
/** Setups that already celebrated in this session, so a revisit stays calm. */
const celebrated = new Set<string>();

/** True the first time this setup finishes; false when it is shown again. */
function claimCelebration(key: string): boolean {
  if (celebrated.has(key)) return false;
  celebrated.add(key);
  try {
    if (window.sessionStorage.getItem(CELEBRATED_PREFIX + key)) return false;
    window.sessionStorage.setItem(CELEBRATED_PREFIX + key, "1");
  } catch {
    // Private browsing may refuse storage; the in-memory set still holds.
  }
  return true;
}

/** Forget which setups celebrated; for tests. */
export function resetCelebrationForTests(): void {
  for (const key of celebrated) {
    try { window.sessionStorage.removeItem(CELEBRATED_PREFIX + key); } catch { /* nothing stored */ }
  }
  celebrated.clear();
}

/** A file size people can read: bytes under 1 KB, then KB and MB with no decimals past 10. */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb >= 10 ? Math.round(kb) : Math.round(kb * 10) / 10} KB`;
  const mb = kb / 1024;
  return `${mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10} MB`;
}

const SYMBOL: Record<ReadinessCheck["state"], IconName> = { pass: "check", action: "notice", info: "info" };
const STATUS: Record<ReadinessCheck["state"], string> = { pass: "status-pass", action: "status-review", info: "status-info" };
const WORD: Record<ReadinessCheck["state"], string> = { pass: "Ready", action: "To do", info: "Note" };
const SYSTEM: Record<Platform, string> = { windows: "Windows", macos: "macOS", linux: "Linux" };

/** A command longer than this is shown in a block of its own that scrolls
 * sideways and has a Copy button, never broken into pills. */
const LONG_COMMAND = 36;

/** True while the box is narrower than its text, so it scrolls sideways. Checked again when the box resizes. */
function useScrollsSideways(box: RefObject<HTMLElement | null>, text: string): boolean {
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const check = () => setScrolls(element.scrollWidth > element.clientWidth + 1);
    check();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(check);
    observer.observe(element);
    return () => observer.disconnect();
  }, [box, text]);
  return scrolls;
}

/** One long command, selectable, scrollable, and copyable. When it scrolls sideways, a line under it says so. */
export function CommandBlock({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState<"no" | "yes" | "by hand">("no");
  const box = useRef<HTMLElement>(null);
  const scrolls = useScrollsSideways(box, text);
  const hintId = useId();
  const copy = async (event: MouseEvent<HTMLButtonElement>) => {
    const code = event.currentTarget.parentElement?.querySelector("code");
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      // The browser refuses the clipboard here: select the command to copy by hand.
      if (code) window.getSelection()?.selectAllChildren(code);
      setCopied("by hand");
    }
  };
  return (
    <span className={`web-command-wrap${scrolls ? " is-scrollable" : ""}`}>
      <span className="web-command-block">
        <code ref={box} className="mono" tabIndex={0} aria-describedby={scrolls ? hintId : undefined}>{text}</code>
        <button type="button" className="button secondary web-copy" aria-label={copied === "no" ? label : undefined} onClick={copy}>{copied === "yes" ? "Copied" : copied === "by hand" ? "Selected: press Ctrl+C" : "Copy"}</button>
      </span>
      {scrolls && <span id={hintId} className="web-command-scroll-hint"><span aria-hidden="true">{"\u2194"}</span> Scroll sideways to see the whole command, or use Copy.</span>}
    </span>
  );
}

/** A step's text, with commands set apart and addresses linked. */
function StepText({ text }: { text: string }) {
  const parts = text.split("`");
  return (
    <>
      {parts.map((part, index) => {
        if (index % 2 === 1) return part.length > LONG_COMMAND ? <CommandBlock key={index} text={part} /> : <code key={index} className="mono web-command">{part}</code>;
        // A block ends its sentence, so the full stop that followed the command has no line to sit on.
        const afterBlock = index > 0 && parts[index - 1].length > LONG_COMMAND;
        return (afterBlock ? part.replace(/^[.,]\s*/, "") : part).split(/(https:\/\/[^\s]+)/).map((piece, position) => piece.startsWith("https://")
          ? <a key={`${index}-${position}`} className="external-link" href={piece} target="_blank" rel="noreferrer noopener">{piece}</a>
          : piece);
      })}
    </>
  );
}

/** The visitor's system, guessed from the browser and changeable here, since a guess can be wrong. */
function SystemSwitch({ platform, onChange }: { platform: Platform; onChange: (platform: Platform) => void }) {
  return (
    <fieldset className="web-system-switch">
      <legend className="visually-hidden">Your system</legend>
      {(["windows", "macos", "linux"] as const).map((option) => (
        <label key={option} className={option === platform ? "chosen" : undefined}>
          <input type="radio" name="web-done-system" value={option} checked={option === platform} onChange={() => onChange(option)} />
          {SYSTEM[option]}
        </label>
      ))}
    </fieldset>
  );
}

export default function DoneStep({ kind, removal, layout, projectId, folderName, checks, platform, onPlatform, steps, onBack, onDownloadAgain, onLauncher, modName, clientId, clientLabel, zipName, zipSize }: Props) {
  // One burst on the mount where this setup's ZIP becomes ready, never on a revisit.
  const [celebrate] = useState(() => !removal && claimCelebration(`${projectId || "mod"}:${zipName ?? ""}`));
  // The install steps sit in their own fold, so they count from 1.
  let next = 1;
  // The client group becomes the open-the-client panel, and "Good to know" goes last.
  const clientGroup = steps.find((group) => group.id === "client");
  const laterGroups = steps.filter((group) => group.id === "later");
  const firstGroups = steps.filter((group) => group !== clientGroup && !laterGroups.includes(group));
  const command = (kind === "new" ? enterAndStartCommand(clientId, platform, projectId) : null) ?? startCommand(clientId);
  const installPage = OFFICIAL_INSTALL_PAGES[clientId as keyof typeof OFFICIAL_INSTALL_PAGES];
  const entersFolder = kind === "new" && enterAndStartCommand(clientId, platform, projectId) !== null;
  // Claude Code's own question about the project's tools, in plain words. Other clients keep their notes.
  const clientNotes = clientGroup ? (clientId === "claude_code" ? ["Claude Code asks once whether to use the HOI4 tools. Choose Yes."] : clientGroup.steps.slice(1)) : [];
  const groupSection = (group: NextStepGroup, numbered: boolean) => {
    const start = next;
    if (numbered) next += group.steps.length;
    const items = group.steps.map((step) => <li key={step}><StepText text={step} /></li>);
    return (
      <section key={group.id} aria-labelledby={`next-${group.id}`}>
        <h3 id={`next-${group.id}`} className="web-step-title">{group.title}</h3>
        {numbered ? <ol start={start}>{items}</ol> : <ul>{items}</ul>}
      </section>
    );
  };
  const unpack = kind === "new" ? (
    <ol>
      {platform === "windows" ? <>
        <li>In Downloads, right-click <span className="mono">{projectId}.zip</span> and choose Extract All.</li>
        <li>In the window that opens, click Browse. Open Documents, then Paradox Interactive, Hearts of Iron IV and mod, and click Select Folder. The box now ends in <span className="mono">\mod</span>.</li>
        <li>Click Extract.</li>
      </> : platform === "macos" ? <>
        <li>In Downloads, double-click <span className="mono">{projectId}.zip</span>. If Downloads already shows a <span className="mono">{projectId}</span> folder, Safari unpacked it for you, so go to the next step.</li>
        <li>In Finder, press Command+Shift+G, paste <span className="mono">~/Documents/Paradox Interactive/Hearts of Iron IV/mod</span> and press Return. The mod folder opens in its own window.</li>
        <li>In Downloads, open the new <span className="mono">{projectId}</span> folder. It holds another <span className="mono">{projectId}</span> folder and <span className="mono">{projectId}.mod</span>. Drag those two into the mod window.</li>
      </> : <>
        <li>In Downloads, right-click <span className="mono">{projectId}.zip</span> and choose Extract Here.</li>
        <li>In the file manager, press Ctrl+H to show hidden folders, then open your home folder, .local, share, Paradox Interactive, Hearts of Iron IV and mod in a second window.</li>
        <li>In Downloads, open the new <span className="mono">{projectId}</span> folder. It holds another <span className="mono">{projectId}</span> folder and <span className="mono">{projectId}.mod</span>. Move those two into the mod window.</li>
      </>}
      <li>The mod folder now holds the <span className="mono">{projectId}</span> folder and <span className="mono">{projectId}.mod</span>. Keep both there.</li>
    </ol>
  ) : removal ? (
    <ol>
      <li>Back up your mod folder.</li>
      {layout === "overlay" ? <li>Delete the files listed in <span className="mono">HOI4_MOD_SETUP_CHANGES.md</span>, including <span className="mono">.hoi4-mod-setup/install.lock.json</span>.</li> : <li>Replace your mod folder with the folder in the ZIP after comparing them.</li>}
    </ol>
  ) : layout === "overlay" ? (
    <ol>
      <li>Back up your mod folder.</li>
      <li>Unpack the ZIP over it. <span className="mono">HOI4_MOD_SETUP_CHANGES.md</span> lists every file, including any to delete, and repeats the steps below.</li>
    </ol>
  ) : (
    <ol>
      <li>Unpack the ZIP next to your mod folder and compare before replacing it.</li>
    </ol>
  );
  const downloads = (
    <div className="button-row">
      <button type="button" className="button secondary" onClick={onBack}>Back to review</button>
      {onLauncher && folderName && <button type="button" className="button secondary" onClick={onLauncher}>Download launcher file</button>}
      {removal && <button type="button" className="button secondary" onClick={onDownloadAgain}>Download again</button>}
    </div>
  );
  const checkList = checks.length > 0 ? (
    <ul className="web-checks">
      {checks.map((check) => (
        <li key={check.id} className="check-row web-check">
          <span className={`status ${STATUS[check.state]} web-check-state`}><Icon name={SYMBOL[check.state]} />{WORD[check.state]}</span>
          <span><strong>{check.label}</strong><span className="muted web-check-detail"> {check.detail}</span></span>
        </li>
      ))}
    </ul>
  ) : <p className="muted web-panel-text">No checks for this ZIP.</p>;

  // A removal has nothing to open: the steps, the downloads and the checks.
  if (removal) {
    return (
      <div className="stack web-done-screen">
        <section className="panel form-panel web-done">{unpack}{downloads}</section>
        {checks.length > 0 && <details className="panel ready-details"><summary>Readiness details</summary>{checkList}</details>}
      </div>
    );
  }
  const toDo = checks.filter((check) => check.state === "action").length;
  const zipMeta = [zipName, zipSize !== undefined ? formatSize(zipSize) : null].filter(Boolean).join(" · ");
  return (
    <>
      <Confetti play={celebrate} />
      <CompletionLayout
        state="pass"
        title={`${modName || "Your mod"} is ready`}
        line="The ZIP holds the mod folder, its setup files and the install instructions."
        beforeStart={
          <>
            <div className="web-done-download">
              <button type="button" className="button primary web-download-zip" onClick={onDownloadAgain}>Download ZIP</button>
              {zipMeta && <span className="web-zip-meta">{zipMeta}</span>}
            </div>
            <p className="web-next-line"><strong>Next:</strong> {`unzip it and open it in ${clientLabel}.`}</p>
            <section className="web-done web-hero-unpack" aria-labelledby="web-unpack-title">
              <div className="web-unpack-head">
                <h3 id="web-unpack-title" className="web-step-title">{`Unpack the ZIP on ${SYSTEM[platform]}`}</h3>
                {onPlatform && <SystemSwitch platform={platform} onChange={onPlatform} />}
              </div>
              {unpack}
            </section>
          </>}
      start={<>
        {clientGroup && (
          <section className="web-open-client" aria-labelledby="open-client-title">
            <h3 id="open-client-title" className="web-step-title">{`Start ${clientLabel} in the mod`}</h3>
            {installPage && <p className="web-get-client">{`Don't have ${clientLabel} yet? `}<a className="external-link" href={installPage} target="_blank" rel="noreferrer noopener">{`Install ${clientLabel}`}<span className="visually-hidden"> (opens its install page in a new tab)</span></a></p>}
            <AgentLaunch
              clientLabel={clientLabel}
              manual={command ? { command, line: entersFolder ? `${TERMINAL_LINE[platform]} It enters the mod folder and starts ${clientLabel}.` : `${TERMINAL_LINE[platform].replace(", paste this", " in your mod folder, paste this")} It starts ${clientLabel}.` } : undefined}
              permissions={clientId === "codex"}
              followUp={<>
                {!command && <p className="agent-launch-line">{`Open the mod folder in ${clientLabel}.`}</p>}
                {clientNotes.length === 1 && <p className="agent-launch-line web-client-note"><StepText text={clientNotes[0]} /></p>}
                {clientNotes.length > 1 && <ul className="web-client-notes">{clientNotes.map((step) => <li key={step}><StepText text={step} /></li>)}</ul>}
                <DesktopOnlyNote>{`The desktop app can open ${clientLabel} in the mod for you and check its tools.`}</DesktopOnlyNote>
              </>}
            />
          </section>
        )}
      </>}
      folder={<>
        {firstGroups.length > 0 && (
          <details className="panel web-first-time">
            <summary>{`First time? Install the tools (for ${SYSTEM[platform]})`}</summary>
            <div className="web-done">
              <p className="muted">{`These steps are for ${SYSTEM[platform]}. Choose another system next to Unpack the ZIP.`}</p>
              {firstGroups.map((group) => groupSection(group, true))}
            </div>
          </details>
        )}
        {kind === "new" && projectId && <section className="panel completion-folder"><CopyablePath path={`${MOD_FOLDER[platform]}${projectId}`} label="Mod folder" /></section>}
      </>}
      firstMessage={<FirstMessage />}
      followUps={<section className="panel form-panel web-done">
        {laterGroups.map((group) => groupSection(group, false))}
        <p className="muted">The installation lock in <span className="mono">.hoi4-mod-setup/</span> records the exact source commit and every file hash, so the web edition or the desktop app can update or repair this setup later.</p>
        {downloads}
      </section>}
      tutorial={<TutorialCard url={tutorialVideoUrl()} posterSrc={`${import.meta.env.BASE_URL}icon.png`} />}
      community={<CommunityRow extra={<LinkDiscordCard />} />}
      details={<>{toDo > 0 && <p className="web-panel-text">{`${toDo} ${toDo === 1 ? "item is" : "items are"} still to do.`}</p>}{checkList}</>}
    />
    </>
  );
}
