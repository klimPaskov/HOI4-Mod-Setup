import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { ProjectDraft, SyncProject } from "../../accounts/client";
import { useAccountServices, useSyncStatus } from "./AccountsContext";
import { ACCOUNT_COPY } from "./copy";
import "./accounts.css";

function when(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** The fields that differ between the two versions, in words a person reads. */
function differences(local: ProjectDraft, remote: SyncProject): Array<{ label: string; mine: string; theirs: string }> {
  const copy = ACCOUNT_COPY.sync;
  const rows: Array<{ label: string; mine: string; theirs: string }> = [];
  if (local.name !== remote.name) rows.push({ label: copy.fieldName, mine: local.name, theirs: remote.name });
  if (local.mod_folder !== remote.mod_folder) rows.push({ label: copy.fieldFolder, mine: local.mod_folder, theirs: remote.mod_folder });
  if ((local.git_remote ?? "") !== (remote.git_remote ?? "")) rows.push({ label: copy.fieldRemote, mine: local.git_remote || copy.noRemote, theirs: remote.git_remote || copy.noRemote });
  if (JSON.stringify(local.config) !== JSON.stringify(remote.config)) {
    const list = (config: Record<string, unknown>) => Array.isArray(config.selectedComponents) ? (config.selectedComponents as unknown[]).join(", ") : copy.choicesDiffer;
    rows.push({ label: copy.fieldChoices, mine: list(local.config), theirs: list(remote.config) });
  }
  return rows;
}

function Choice({ label, hint, onChoose }: { label: string; hint: string; onChoose: () => void }) {
  return <div className="sync-choice">
    <button type="button" className="button secondary" onClick={onChoose}>{label}</button>
    <span className="sync-choice-hint">{hint}</span>
  </div>;
}

/** Lists what changed on two devices and lets a person pick. Mount it where SyncStatusLine's Review leads. */
export function SyncConflicts({ footer }: { footer?: ReactNode } = {}) {
  const { sync } = useAccountServices();
  useSyncStatus();
  const [, setTick] = useState(0);
  useEffect(() => sync.subscribe(() => setTick((value) => value + 1)), [sync]);
  const copy = ACCOUNT_COPY.sync;
  const projects = sync.conflicts();
  const preferences = sync.preferencesConflict();
  if (projects.length === 0 && !preferences) return footer ? <>{footer}</> : null;
  return <section className="account-screen wide" aria-labelledby="sync-conflicts-title">
    <h1 id="sync-conflicts-title">{copy.conflictsTitle}</h1>
    <p className="muted">{copy.conflictsSupporting}</p>
    {projects.map((item) => {
      const rows = differences(item.local, item.remote);
      return <section key={item.id} className="panel form-panel sync-conflict" aria-label={copy.projectLine(item.local.name)}>
        <h2 className="panel-title">{copy.projectLine(item.remote.name || item.local.name)}</h2>
        {rows.length > 0 && <table className="sync-diff">
          <thead><tr><th scope="col"><span className="visually-hidden">Setting</span></th><th scope="col">{copy.thisDevice}</th><th scope="col">{copy.otherDevice(when(item.remote.updated_at))}</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.label}><th scope="row">{row.label}</th><td>{row.mine}</td><td>{row.theirs}</td></tr>)}</tbody>
        </table>}
        <div className="sync-choices">
          <Choice label={copy.keepMine} hint={copy.keepMineHint} onChoose={() => void sync.resolve(item.id, "mine")} />
          <Choice label={copy.keepTheirs} hint={copy.keepTheirsHint} onChoose={() => void sync.resolve(item.id, "theirs")} />
          <Choice label={copy.keepBoth} hint={copy.keepBothHint(item.local.name)} onChoose={() => void sync.resolve(item.id, "both")} />
        </div>
      </section>;
    })}
    {preferences && <section className="panel form-panel sync-conflict" aria-labelledby="sync-conflict-preferences">
      <h2 className="panel-title" id="sync-conflict-preferences">{copy.preferencesName}</h2>
      <div className="sync-choices">
        <Choice label={copy.keepMine} hint={copy.keepMineHint} onChoose={() => void sync.resolvePreferences("mine")} />
        <Choice label={copy.keepTheirs} hint={copy.keepTheirsHint} onChoose={() => void sync.resolvePreferences("theirs")} />
      </div>
    </section>}
    {footer}
  </section>;
}
