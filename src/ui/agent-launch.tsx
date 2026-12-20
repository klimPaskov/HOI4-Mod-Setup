// The hero action of the last screen: open the mod in the chosen coding
// client. Shared by the desktop app and the web edition. It holds no runtime
// calls: opening, copying, checking and the permission switch come in as
// callbacks, so each edition passes its own.

import { useState, type ReactNode } from "react";

export const COMMAND_PERMISSIONS_SENTENCE = "The agent runs commands on this computer without asking each time.";

export interface AgentLaunchManual {
  /** The exact command to run in a terminal in the mod folder. */
  command: string;
  folder?: string;
  /** Why the app cannot start the client itself, in one sentence. */
  reason?: string;
  /** Where to run the command, replacing the default "Open a terminal in the mod folder" line (the web names the unpacked folder). */
  line?: string;
  /** The mod folder's full path, offered as a Copy folder path button beside the command. */
  copyFolder?: string;
}

export interface AgentLaunchProps {
  clientLabel: string;
  /** Start the client. Omit when this edition cannot start one (the web). */
  onOpen?: () => void;
  pending?: boolean;
  opened?: boolean;
  /** Set while the open action must wait, with the reason shown under it. */
  disabledReason?: string;
  /** The line under the button: what pressing it does. */
  description?: string;
  /** The result of the last start, announced politely. */
  statusMessage?: string;
  /** When the client cannot be started, the same block holds the command to run. */
  manual?: AgentLaunchManual;
  /** Extra fix that goes with a start problem, such as an install link or Repair. */
  followUp?: ReactNode;
  /** Whether the client was found on this computer; undefined when not checked. */
  found?: boolean;
  /** A link to get the client, shown when it was not found. */
  getIt?: ReactNode;
  onCheckAgain?: () => void;
  checking?: boolean;
  /** Command permissions for this mod; the switch shows only with a handler. */
  permissions: boolean;
  onPermissionsChange?: (enabled: boolean) => void;
  /** A line under the switch, such as where its starting value came from. */
  permissionsNote?: ReactNode;
  /** What the mod has turned on, listed under the settings. */
  features?: string[];
  /** Copy text to the clipboard; defaults to the browser clipboard. */
  copyText?: (text: string) => Promise<void>;
}

function PermissionIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3.5 5 6.5v5c0 4.3 2.9 7.9 7 9 4.1-1.1 7-4.7 7-9v-5l-7-3Z" /><path d="M12 9v4" /><path d="M12 16.2v.1" /></svg>;
}

async function browserCopy(text: string) {
  await navigator.clipboard.writeText(text);
}

/** The command with a Copy button, in the same weight as the open button. */
export function ManualCommand({ manual, clientLabel, copyText = browserCopy }: { manual: AgentLaunchManual; clientLabel: string; copyText?: (text: string) => Promise<void> }) {
  const [status, setStatus] = useState("");
  const copy = async () => {
    try {
      await copyText(manual.command);
      setStatus("Command copied.");
    } catch {
      setStatus("Copying was blocked. Select the command and copy it.");
    }
  };
  const copyFolder = async () => {
    if (!manual.copyFolder) return;
    try {
      await copyText(manual.copyFolder);
      setStatus("Folder path copied.");
    } catch {
      setStatus("Copying was blocked. Select the command and copy it.");
    }
  };
  return <div className="agent-launch-manual">
    {manual.reason && <p className="agent-launch-line" role="status">{manual.reason}</p>}
    {/* A reason already says to run the command, so the default line would repeat it. */}
    {(manual.line || !manual.reason) && <p className="agent-launch-line">{manual.line ?? `Open a terminal in the mod folder and run this to start ${clientLabel}:`}</p>}
    {manual.folder && <p className="agent-launch-folder"><span>Mod folder</span><code title={manual.folder}>{manual.folder}</code></p>}
    <div className="agent-launch-command"><code>{manual.command}</code><button type="button" className="button primary agent-launch-copy" onClick={() => void copy()}>Copy command</button></div>
    {manual.copyFolder && <div className="agent-launch-more"><button type="button" className="button secondary" onClick={() => void copyFolder()}>Copy folder path</button></div>}
    <span className="visually-hidden" aria-live="polite">{status}</span>{status && <small className="muted" aria-hidden="true">{status}</small>}
  </div>;
}

export function AgentLaunch(props: AgentLaunchProps) {
  const { clientLabel, onOpen, pending, opened, disabledReason, statusMessage, manual, followUp, found, getIt, onCheckAgain, checking, permissions, onPermissionsChange, permissionsNote, features, copyText } = props;
  const description = props.description ?? `Opens your mod in ${clientLabel} and starts the agent.`;
  return <section className="panel agent-launch" aria-label="Start the agent">
    <div className="agent-launch-main">
      {manual
        ? <ManualCommand manual={manual} clientLabel={clientLabel} copyText={copyText} />
        : onOpen && <>
          <button type="button" className="button primary agent-launch-button" disabled={Boolean(disabledReason) || pending} aria-busy={pending || undefined} aria-describedby="agent-launch-line" onClick={onOpen}>
            {pending ? `Opening ${clientLabel}…` : opened ? `${clientLabel} opened ✓` : <>{`Open in ${clientLabel}`} <span aria-hidden="true">↗</span></>}
          </button>
          <p className="agent-launch-line" id="agent-launch-line">{disabledReason ?? description}</p>
        </>}
      {statusMessage && <p className="agent-launch-status" role="status">{statusMessage}</p>}
      {followUp}
    </div>
    <p className="agent-launch-note"><PermissionIcon /><span>{permissions ? COMMAND_PERMISSIONS_SENTENCE : "The agent asks before it runs commands in this mod."}</span></p>
    <div className="agent-launch-row">
      {found !== undefined && <p className="agent-launch-found">
        <span>{`${clientLabel}: ${found ? "found on this computer" : "not found on this computer"}.`}</span>
        {!found && getIt}
        {onCheckAgain && <button type="button" className="button secondary" disabled={checking} onClick={onCheckAgain}>{checking ? "Checking…" : "Check again"}</button>}
      </p>}
      {onPermissionsChange && <details className="agent-launch-settings">
        <summary className="button secondary">Agent settings</summary>
        <div className="agent-launch-settings-body">
          <label className="toggle-inline"><input type="checkbox" checked={permissions} onChange={(event) => onPermissionsChange(event.target.checked)} /> Command permissions</label>
          <small className="muted">{permissions ? "On: the agent works without stopping for each command. This mod only." : "Off: the agent stops and asks before it runs commands. This mod only."}</small>
          {permissionsNote}
        </div>
      </details>}
    </div>
    {features && features.length > 0 && <div className="agent-start-features"><strong>Turned on for this mod</strong><ul className="check-list">{features.map((feature) => <li key={feature}>{feature}</li>)}</ul></div>}
  </section>;
}

/** The permission sentence as one calm note with an icon; detail names where it applies. */
export function PermissionNote({ text = COMMAND_PERMISSIONS_SENTENCE, detail }: { text?: string; detail?: string }) {
  return <p className="agent-launch-note permission-note"><PermissionIcon /><span>{text}</span>{detail && <span className="permission-note-detail">{detail}</span>}</p>;
}
