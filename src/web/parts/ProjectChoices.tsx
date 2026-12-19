// Choices about how the tools behave once the mod is set up, shown on the
// web edition's integrations step.
//
// Usage reports: the setting lives in the user's home folder
// (~/.hoi4-agent/settings.json) and its reports are sent from that computer,
// neither of which a web page can reach. Writing it into the downloaded
// project would mean nothing, because no tool reads it there. So the web
// edition shows no box and says plainly who asks for it.

import { USAGE_DATA_TITLE, USAGE_WEB_NOTE } from "../../ui/usage-copy";

export function UsageNote() {
  return (
    <section className="panel form-panel" aria-labelledby="usage-note-title">
      <h2 id="usage-note-title" className="panel-title">{USAGE_DATA_TITLE}</h2>
      <p className="muted">{USAGE_WEB_NOTE}</p>
    </section>
  );
}
