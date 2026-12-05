// After the download: how to unpack the ZIP, and the readiness checks the
// desktop's Ready screen would show, with what is still left to do.

import { useState } from "react";
import type { MouseEvent } from "react";
import { MOD_FOLDER } from "../next-steps";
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
}

const SYMBOL: Record<ReadinessCheck["state"], string> = { pass: "✓", action: "!", info: "i" };
const STATUS: Record<ReadinessCheck["state"], string> = { pass: "status-pass", action: "status-review", info: "status-info" };
const WORD: Record<ReadinessCheck["state"], string> = { pass: "Ready", action: "To do", info: "Note" };

/** A command longer than this is shown in a block of its own that scrolls
 * sideways and has a Copy button, never broken into pills. */
const LONG_COMMAND = 36;

/** One long command, selectable, scrollable, and copyable. */
function CommandBlock({ text }: { text: string }) {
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
      <button type="button" className="text-button" onClick={copy}>{copied === "yes" ? "Copied" : copied === "by hand" ? "Selected: press Ctrl+C" : "Copy"}</button>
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

export default function DoneStep({ kind, removal, layout, projectId, folderName, checks, platform, steps, onBack, onDownloadAgain, onLauncher }: Props) {
  let next = unpackCount(kind, removal, layout) + 1;
  return (
    <div className="stack">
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
        {steps.map((group) => {
          const start = next;
          next += group.steps.length;
          return (
            <section key={group.id} aria-labelledby={`next-${group.id}`}>
              <h2 id={`next-${group.id}`} className="web-step-title">{group.title}</h2>
              <ol start={start}>
                {group.steps.map((step) => <li key={step}><StepText text={step} /></li>)}
              </ol>
            </section>
          );
        })}
        {!removal && <p className="muted">The installation lock in <span className="mono">.hoi4-mod-setup/</span> records the exact source commit and every file hash, so the web edition or the desktop app can update or repair this setup later.</p>}
        <div className="button-row">
          <button type="button" className="button" onClick={onBack}>Back to review</button>
          {onLauncher && folderName && <button type="button" className="button" onClick={onLauncher}>Download launcher file</button>}
          <button type="button" className="button" onClick={onDownloadAgain}>Download again</button>
        </div>
      </section>
      {checks.length > 0 && (
        <section className="panel" aria-labelledby="checks-title">
          <h2 id="checks-title" className="panel-title">Checks</h2>
          <ul className="web-checks">
            {checks.map((check) => (
              <li key={check.id} className="check-row web-check">
                <span className={`status ${STATUS[check.state]} web-check-state`}><span className="status-symbol" aria-hidden="true">{SYMBOL[check.state]}</span> {WORD[check.state]}</span>
                <span><strong>{check.label}</strong><span className="muted web-check-detail"> {check.detail}</span></span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
