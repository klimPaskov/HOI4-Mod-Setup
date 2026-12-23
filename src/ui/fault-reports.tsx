// "Report tool faults" (D-395): whether the mod's agent files an issue on a
// tool's GitHub page by itself when the tool fails at something that should
// work. The choice is written to the mod's .hoi4-agent/settings.json as
// report_tool_faults_automatically, through the install transaction, so
// rollback, repair and update cover it. The kit reads it in
// .tools/report_fault.py, where only an exact JSON false turns it off.

import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./Icon";
import { isTauriRuntime, projectFaultReportsStatus } from "../lib/tauri";
import { REPORT_TOOL_FAULTS_SENTENCE, REPORT_TOOL_FAULTS_TITLE } from "./usage-copy";

export { REPORT_TOOL_FAULTS_SENTENCE, REPORT_TOOL_FAULTS_TITLE } from "./usage-copy";

/** The ticked box of the setup flow, one row of the step's card with its switch on the right. Undefined means ticked. */
export function FaultReportsBox({ checked, onChange }: { checked: boolean | undefined; onChange: (checked: boolean) => void }) {
  const id = useId();
  return <label className="consent-row">
    <Icon name="bug" size={32} className="row-icon" />
    <span className="consent-copy"><strong id={`${id}-title`}>{REPORT_TOOL_FAULTS_TITLE}</strong><span id={`${id}-sentence`} className="consent-text">{REPORT_TOOL_FAULTS_SENTENCE}</span></span>
    <input className="switch" type="checkbox" checked={checked !== false} aria-labelledby={`${id}-title`} aria-describedby={`${id}-sentence`} onChange={(event) => onChange(event.target.checked)} />
  </label>;
}

/** The switch in Manage. It shows what the mod's file says now, and a change is written with the next change Manage applies. */
export function FaultReportsSetting({ projectRoot, value, onChange }: { projectRoot: string; value: boolean | undefined; onChange: (checked: boolean) => void }) {
  const [saved, setSaved] = useState<boolean>();
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => {
    if (!projectRoot || !isTauriRuntime()) return;
    let active = true;
    void projectFaultReportsStatus(projectRoot).then((current) => { if (active && current !== null) setSaved(current); });
    return () => { active = false; };
  }, [projectRoot]);
  const on = value ?? saved ?? true;
  const changed = value !== undefined && saved !== undefined && value !== saved;
  return <section className="panel usage-settings" aria-label={REPORT_TOOL_FAULTS_TITLE}>
    <button type="button" className="toggle-row" role="switch" aria-checked={on} onClick={() => latest.current(!on)}>
      <span className="toggle-copy"><strong>{REPORT_TOOL_FAULTS_TITLE}</strong><small>{REPORT_TOOL_FAULTS_SENTENCE}</small></span>
      <span className={`toggle ${on ? "on" : ""}`} aria-hidden="true"><i /></span>
    </button>
    {changed && <p className="muted" role="status">Saved in this mod when you apply this change.</p>}
  </section>;
}
