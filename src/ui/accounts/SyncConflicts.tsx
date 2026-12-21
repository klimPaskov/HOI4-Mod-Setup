import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { ProjectDraft, SyncProject } from "../../accounts/client";
import { componentName } from "../../accounts/componentNames";
import { useAccountServices, useSyncStatus } from "./AccountsContext";
import { ACCOUNT_COPY } from "./copy";
import { thisDeviceLabel } from "./device";
import type { Edition } from "./device";
import "./accounts.css";

function when(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  // A no-break space keeps the time and its AM or PM on one line.
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).replace(/\s(?=[AP]M\b)/i, "\u00a0");
}

type Row = { label: string; mine: ReactNode; theirs: ReactNode };

/** One template on both cards: the count, and the names on request. The summary row is the whole control. */
function ComponentList({ ids }: { ids: string[] }) {
  const copy = ACCOUNT_COPY.sync;
  const [open, setOpen] = useState(false);
  const names = ids.map(componentName);
  if (names.length === 0) return <>{copy.noComponents}</>;
  return <details className="sync-list" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>{copy.componentCount(names.length)}, <span className="sync-list-show">{open ? copy.hideList : copy.showList}</span></summary>
    <ul>{names.map((name, index) => <li key={`${name}-${index}`}>{name}</li>)}</ul>
  </details>;
}

/** The fields that differ between the two versions, in words a person reads. */
function differences(local: ProjectDraft, remote: SyncProject): Row[] {
  const copy = ACCOUNT_COPY.sync;
  const rows: Row[] = [];
  if (local.name !== remote.name) rows.push({ label: copy.fieldName, mine: local.name, theirs: remote.name });
  if (local.mod_folder !== remote.mod_folder) rows.push({ label: copy.fieldFolder, mine: local.mod_folder, theirs: remote.mod_folder });
  if ((local.git_remote ?? "") !== (remote.git_remote ?? "")) rows.push({ label: copy.fieldRemote, mine: local.git_remote || copy.noRemote, theirs: remote.git_remote || copy.noRemote });
  if (JSON.stringify(local.config) !== JSON.stringify(remote.config)) {
    const list = (config: Record<string, unknown>): ReactNode => Array.isArray(config.selectedComponents) ? <ComponentList ids={(config.selectedComponents as unknown[]).map(String)} /> : copy.choicesDiffer;
    rows.push({ label: copy.fieldChoices, mine: list(local.config), theirs: list(remote.config) });
  }
  return rows;
}

/** One version of the project as a card, so two versions sit side by side or stack on a narrow screen. */
function VersionCard({ title, rows, side }: { title: string; rows: Row[]; side: "mine" | "theirs" }) {
  // Both cards share the rows of one grid, so each field sits level with the same field on the other card.
  return <section className="sync-version" aria-label={title} style={{ gridRow: `span ${rows.length + 1}` }}>
    <h3 className="sync-version-title">{title}</h3>
    <dl>{rows.map((row) => <div key={row.label} className="sync-field"><dt>{row.label}</dt><dd>{row[side]}</dd></div>)}</dl>
  </section>;
}

function Choice({ label, hint, onChoose }: { label: string; hint: string; onChoose: () => void }) {
  return <div className="sync-choice">
    <button type="button" className="button secondary" onClick={onChoose}>{label}</button>
    <span className="sync-choice-hint">{hint}</span>
  </div>;
}

/** Lists what changed on two devices and lets a person pick. Mount it where SyncStatusLine's Review leads. */
export function SyncConflicts({ footer, edition = "web" }: { footer?: ReactNode; edition?: Edition } = {}) {
  const { sync } = useAccountServices();
  useSyncStatus();
  const [, setTick] = useState(0);
  useEffect(() => sync.subscribe(() => setTick((value) => value + 1)), [sync]);
  const copy = ACCOUNT_COPY.sync;
  // The kept copy is named after this device, so it reads right on the other device too.
  const device = thisDeviceLabel(edition);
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
        {rows.length > 0 && <div className="sync-versions">
          <VersionCard title={copy.thisDevice(when(item.localChangedAt))} rows={rows} side="mine" />
          <VersionCard title={copy.otherDevice(when(item.remote.updated_at))} rows={rows} side="theirs" />
        </div>}
        <div className="sync-choices">
          <Choice label={copy.keepMine} hint={copy.keepMineHint} onChoose={() => void sync.resolve(item.id, "mine")} />
          <Choice label={copy.keepTheirs} hint={copy.keepTheirsHint} onChoose={() => void sync.resolve(item.id, "theirs")} />
          <Choice label={copy.keepBoth} hint={copy.keepBothHint(item.local.name, device)} onChoose={() => void sync.resolve(item.id, "both", device)} />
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
