// "Help improve these tools": the consent box of the setup flow, the switch in
// Manage, and the record of each setup run. The improvement loop contract
// (hoi4-factory docs/02-architecture/improvement-loop-contract.md, section 2)
// fixes the paragraph word for word. Nothing is written or sent before the
// user continues past the box, and the core reads the key again before every
// write and every send.

import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./Icon";
import { isTauriRuntime, usageDataConsent, usageDataRecordSetupRun, usageDataReset, usageDataSent, usageDataStatus } from "../lib/tauri";
import type { SetupRunKind, SetupRunOutcome, UsageDataStatus } from "../lib/tauri";
import { USAGE_CONFIRM_LINE, USAGE_DATA_TITLE, USAGE_PARAGRAPH_LEAD, USAGE_SENT_FILE } from "./usage-copy";

export { USAGE_CONFIRM_LINE, USAGE_DATA_TITLE, USAGE_PARAGRAPH, USAGE_PARAGRAPH_LEAD, USAGE_SENT_FILE } from "./usage-copy";

export function UsageParagraph() {
  return <p className="usage-paragraph">{USAGE_PARAGRAPH_LEAD} <code>{USAGE_SENT_FILE}</code> lists every report sent.</p>;
}

/**
 * The same paragraph, word for word, one sentence per line, so the setup step
 * shows a short list instead of a wall of text. Its opening sentence repeats
 * the row's title, so only screen readers get it again.
 */
export function UsageParagraphLines({ id }: { id?: string }) {
  const sentences = USAGE_PARAGRAPH_LEAD.split(/(?<=\.) /);
  const [opening, sent, ...rest] = sentences;
  const last = rest.pop() ?? "";
  const colon = sent.indexOf(": ");
  return <p id={id} className="usage-paragraph usage-lines">
    <span className="visually-hidden">{`${opening} `}</span>
    {colon > 0 ? <><span className="usage-line">{`${sent.slice(0, colon + 1)} `}</span><span className="usage-line usage-line-list">{`${sent.slice(colon + 2)} `}</span></> : <span className="usage-line">{`${sent} `}</span>}
    {rest.map((sentence) => <span className="usage-line" key={sentence}>{`${sentence} `}</span>)}
    <span className="usage-line">{last} <code>{USAGE_SENT_FILE}</code> lists every report sent.</span>
  </p>;
}

/** The ticked box of the setup flow, one row of the step's card with its switch on the right. `checked` undefined means not answered yet, shown ticked. */
export function UsageConsentBox({ checked, onChange }: { checked: boolean | undefined; onChange: (checked: boolean) => void }) {
  const id = useId();
  const latest = useRef({ checked, onChange });
  latest.current = { checked, onChange };
  // A person who already answered on this computer sees that answer, still to confirm by continuing.
  useEffect(() => {
    if (latest.current.checked !== undefined || !isTauriRuntime()) return;
    let active = true;
    void usageDataStatus().then((result) => {
      const saved = result.value?.share_usage_data;
      if (active && typeof saved === "boolean" && latest.current.checked === undefined) latest.current.onChange(saved);
    });
    return () => { active = false; };
  }, []);
  return <label className="consent-row">
    <Icon name="privacy" size={32} className="row-icon" />
    <span className="consent-copy"><strong id={`${id}-title`}>{USAGE_DATA_TITLE}</strong><UsageParagraphLines id={`${id}-paragraph`} /><span id={`${id}-confirm`} className="consent-text muted">{USAGE_CONFIRM_LINE}</span></span>
    <input className="switch" type="checkbox" checked={checked !== false} aria-labelledby={`${id}-title`} aria-describedby={`${id}-paragraph ${id}-confirm`} onChange={(event) => onChange(event.target.checked)} />
  </label>;
}

/** Save the answer shown in the box. Called by the setup flow when the user continues. */
export async function confirmUsageConsent(checked: boolean | undefined): Promise<void> {
  if (!isTauriRuntime()) return;
  await usageDataConsent(checked !== false);
}

/** The switch, the sent list and the reset in Manage. */
export function UsageDataSettings() {
  const [status, setStatus] = useState<UsageDataStatus>();
  const [sent, setSent] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    void usageDataStatus().then((result) => { if (active && result.value) setStatus(result.value); });
    return () => { active = false; };
  }, []);
  const on = status?.share_usage_data === true;
  const toggle = async () => {
    setBusy(true);
    const result = await usageDataConsent(!on);
    setBusy(false);
    if (result.value) {
      setStatus(result.value);
      setMessage(result.value.share_usage_data ? "Reports are on." : "Reports are off. Reports that were waiting were deleted.");
    } else {
      setMessage(result.error ?? "The setting could not be saved.");
    }
  };
  const showSent = async () => {
    const result = await usageDataSent();
    setSent(result.value ?? "");
    if (result.error) setMessage(result.error);
  };
  const reset = async () => {
    setBusy(true);
    const result = await usageDataReset();
    setBusy(false);
    if (!result.value) {
      setMessage(result.error ?? "The id could not be reset.");
      return;
    }
    setMessage(result.value.old_deleted === false
      ? "You have a new id. The store did not confirm it deleted the reports of the old id. Try Reset id again later."
      : "You have a new id. Reports that were waiting were deleted, and the store deleted the reports of the old id.");
    const next = await usageDataStatus();
    if (next.value) setStatus(next.value);
  };
  return <section className="panel usage-settings" aria-label={USAGE_DATA_TITLE}>
    <button type="button" className="toggle-row" role="switch" aria-checked={on} disabled={busy || !status} onClick={() => void toggle()}>
      <span className="toggle-copy"><strong>{USAGE_DATA_TITLE}</strong><small>{on ? `On. ${status?.sent ?? 0} reports sent, ${status?.pending ?? 0} waiting.` : "Off. Nothing is sent."}</small></span>
      <span className={`toggle ${on ? "on" : ""}`} aria-hidden="true"><i /></span>
    </button>
    <details><summary>What is sent</summary><UsageParagraph /></details>
    <div className="button-row">
      <button type="button" className="button secondary" disabled={!status} onClick={() => void showSent()}>Show what was sent</button>
      <button type="button" className="button secondary" disabled={busy || !status?.install_id} onClick={() => void reset()}>Reset id</button>
    </div>
    {sent !== undefined && (sent.trim()
      ? <pre className="usage-sent" aria-label="Reports sent">{sent}</pre>
      : <p className="muted">No report was sent yet. The list is kept in <code>{USAGE_SENT_FILE}</code>.</p>)}
    {message && <p className="muted" role="status">{message}</p>}
  </section>;
}

/** The run a finished plan was: a new setup, an update, or a repair. A removal sends nothing. */
export function setupRunKind(maintenanceMode: string | undefined): SetupRunKind | undefined {
  if (maintenanceMode === undefined) return "install";
  if (maintenanceMode === "update") return "update";
  if (maintenanceMode === "repair" || maintenanceMode === "reinstall") return "repair";
  return undefined;
}

/** Queue one record of a finished setup run. The core writes it only when the user said yes, and never fails the run. */
export function recordSetupRun(maintenanceMode: string | undefined, outcome: SetupRunOutcome, primaryEnvironment: string | undefined, startedAt: number): void {
  const run = setupRunKind(maintenanceMode);
  if (!run || !isTauriRuntime()) return;
  const durationS = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
  void usageDataRecordSetupRun({ run, outcome, primaryEnvironment: primaryEnvironment ?? "none", retries: 0, durationS }).catch(() => undefined);
}
