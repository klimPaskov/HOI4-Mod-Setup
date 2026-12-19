// After the download: how to unpack the ZIP, and the readiness checks the
// desktop's Ready screen would show, with what is still left to do.

import { useState } from "react";
import type { MouseEvent } from "react";
import { CommunityIcon, CommunityRow, tutorialVideoUrl } from "../../ui/community";
import { DesktopOnlyNote } from "../parts/DesktopOnly";
import { MOD_FOLDER, startCommand } from "../next-steps";
import type { NextStepGroup } from "../next-steps";
import type { Platform, ReadinessCheck } from "../protocol";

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
  /** The main coding client, and its name. */
  clientId: string;
  clientLabel: string;
}

const SYMBOL: Record<ReadinessCheck["state"], string> = { pass: "✓", action: "!", info: "i" };
const STATUS: Record<ReadinessCheck["state"], string> = { pass: "status-pass", action: "status-review", info: "status-info" };
const WORD: Record<ReadinessCheck["state"], string> = { pass: "Ready", action: "To do", info: "Note" };

/** A command longer than this is shown in a block of its own that scrolls
 * sideways and has a Copy button, never broken into pills. */
const LONG_COMMAND = 36;

/** One long command, selectable, scrollable, and copyable. */
function CommandBlock({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState<"no" | "yes" | "by hand">("no");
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
    <span className="web-command-block">
      <code className="mono" tabIndex={0}>{text}</code>
      <button type="button" className="text-button" aria-label={copied === "no" ? label : undefined} onClick={copy}>{copied === "yes" ? "Copied" : copied === "by hand" ? "Selected: press Ctrl+C" : "Copy"}</button>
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

/** How many items the unpack list above the groups holds. */
function unpackCount(kind: "new" | "existing", removal: boolean, layout: "overlay" | "full_copy"): number {
  if (kind === "new") return 2;
  if (removal) return 2;
  return layout === "overlay" ? 2 : 1;
}

export default function DoneStep({ kind, removal, layout, projectId, folderName, checks, platform, steps, onBack, onDownloadAgain, onLauncher, clientId, clientLabel }: Props) {
  let next = unpackCount(kind, removal, layout) + 1;
  // The client group becomes the open-the-client panel, and "Good to know" goes last.
  const clientGroup = steps.find((group) => group.id === "client");
  const laterGroups = steps.filter((group) => group.id === "later");
  const firstGroups = steps.filter((group) => group !== clientGroup && !laterGroups.includes(group));
  const command = startCommand(platform, clientId, kind === "new" ? projectId : null);
  const toDo = checks.filter((check) => check.state === "action").length;
  const tutorial = tutorialVideoUrl();
  const groupSection = (group: NextStepGroup, numbered: boolean) => {
    const start = next;
    if (numbered) next += group.steps.length;
    const items = group.steps.map((step) => <li key={step}><StepText text={step} /></li>);
    return (
      <section key={group.id} aria-labelledby={`next-${group.id}`}>
        <h2 id={`next-${group.id}`} className="web-step-title">{group.title}</h2>
        {numbered ? <ol start={start}>{items}</ol> : <ul>{items}</ul>}
      </section>
    );
  };
  return (
    <div className="stack web-done-screen">
      <section className="panel form-panel web-done">
        {kind === "new" ? (
          <ol>
            <li>Unpack the ZIP into <span className="mono">{MOD_FOLDER[platform]}</span>.{platform === "linux" && " The .local folder is hidden: press Ctrl+H in your file manager to see it."}</li>
            <li>It contains the <span className="mono">{projectId}</span> folder and <span className="mono">{projectId}.mod</span>; keep both there.</li>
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
        )}
        {firstGroups.map((group) => groupSection(group, true))}
        {!removal && <p className="muted">The installation lock in <span className="mono">.hoi4-mod-setup/</span> records the exact source commit and every file hash, so the web edition or the desktop app can update or repair this setup later.</p>}
        <div className="button-row">
          <button type="button" className="button" onClick={onBack}>Back to review</button>
          {onLauncher && folderName && <button type="button" className="button" onClick={onLauncher}>Download launcher file</button>}
          <button type="button" className="button" onClick={onDownloadAgain}>Download again</button>
        </div>
      </section>
      {clientGroup && (
        <section className="panel form-panel web-open-client" aria-labelledby="open-client-title">
          <h2 id="open-client-title" className="panel-title">{`Open the mod in ${clientLabel}`}</h2>
          {command
            ? <>
              <p>{kind === "new" ? "Run this in a terminal. It goes to the mod folder and starts the agent there." : `Open a terminal in the mod folder and run this to start ${clientLabel} there.`}</p>
              <CommandBlock text={command} label={`Copy the command that starts ${clientLabel}`} />
            </>
            : <p>{`Open the mod folder in ${clientLabel}.`}</p>}
          {clientGroup.steps.length > 1 && <ul className="web-client-notes">{clientGroup.steps.slice(1).map((step) => <li key={step}><StepText text={step} /></li>)}</ul>}
          <DesktopOnlyNote>{`The desktop app can open ${clientLabel} in the mod for you and check its tools.`}</DesktopOnlyNote>
        </section>
      )}
      {laterGroups.length > 0 && <section className="panel form-panel web-done">{laterGroups.map((group) => groupSection(group, false))}</section>}
      {!removal && (
        <section className="completion-community" aria-labelledby="completion-community-title">
          <h2 className="section-label" id="completion-community-title">Community</h2>
          <CommunityRow />
        </section>
      )}
      {!removal && tutorial && <p className="completion-tutorial"><a className="external-link" href={tutorial} target="_blank" rel="noreferrer noopener"><CommunityIcon id="play" />Watch the video tutorial<span className="visually-hidden"> (opens in a new tab)</span></a></p>}
      {checks.length > 0 && (
        <details className="panel web-readiness">
          <summary className="details">{toDo > 0 ? `Readiness details (${toDo} to do)` : "Readiness details"}</summary>
          <ul className="web-checks">
            {checks.map((check) => (
              <li key={check.id} className="check-row web-check">
                <span className={`status ${STATUS[check.state]} web-check-state`}><span className="status-symbol" aria-hidden="true">{SYMBOL[check.state]}</span> {WORD[check.state]}</span>
                <span><strong>{check.label}</strong><span className="muted web-check-detail"> {check.detail}</span></span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
