// Choices about how the tools behave once the mod is set up, shown on the
// web edition's integrations step.
//
// Usage reports: the setting lives in the user's home folder
// (~/.hoi4-agent/settings.json) and its reports are sent from that computer,
// neither of which a web page can reach. Writing it into the downloaded
// project would mean nothing, because no tool reads it there. So the web
// edition shows no box and says plainly who asks for it.

import { REPORT_TOOL_FAULTS_SENTENCE, REPORT_TOOL_FAULTS_TITLE, USAGE_DATA_TITLE, USAGE_WEB_NOTE } from "../../ui/usage-copy";

/** The mod's agent settings file. Its merged content keeps every key the folder had. */
export const AGENT_SETTINGS_PATH = ".hoi4-agent/settings.json";

/**
 * "Report tool faults" (D-395), ticked by default. The choice goes into the
 * ZIP's .hoi4-agent/settings.json as report_tool_faults_automatically, merged
 * with any keys the dropped folder's file already has.
 */
export function FaultReportsChoice({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <section className="panel form-panel" aria-labelledby="fault-reports-title">
      <h2 id="fault-reports-title" className="panel-title">{REPORT_TOOL_FAULTS_TITLE}</h2>
      <label className="check-row web-top">
        <input type="checkbox" name="web-report-tool-faults" checked={checked} onChange={(event) => onChange(event.target.checked)} />
        <span><strong>{REPORT_TOOL_FAULTS_TITLE}</strong><small> {REPORT_TOOL_FAULTS_SENTENCE}</small></span>
      </label>
    </section>
  );
}

export function UsageNote() {
  return (
    <section className="panel form-panel" aria-labelledby="usage-note-title">
      <h2 id="usage-note-title" className="panel-title">{USAGE_DATA_TITLE}</h2>
      <p className="muted">{USAGE_WEB_NOTE}</p>
    </section>
  );
}
