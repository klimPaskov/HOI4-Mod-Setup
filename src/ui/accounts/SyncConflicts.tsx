import { useEffect, useState } from "react";
import { useAccountServices, useSyncStatus } from "./AccountsContext";
import { ACCOUNT_COPY } from "./copy";
import "./accounts.css";

/** Lists what changed on two devices and lets a person pick. Mount it where SyncStatusLine's Review leads. */
export function SyncConflicts() {
  const { sync } = useAccountServices();
  useSyncStatus();
  const [, setTick] = useState(0);
  useEffect(() => sync.subscribe(() => setTick((value) => value + 1)), [sync]);
  const copy = ACCOUNT_COPY.sync;
  const projects = sync.conflicts();
  const preferences = sync.preferencesConflict();
  if (projects.length === 0 && !preferences) return null;
  return <section className="panel form-panel account-screen wide" aria-labelledby="sync-conflicts-title">
    <h2 className="panel-title" id="sync-conflicts-title">{copy.conflictsTitle}</h2>
    <p className="muted">{copy.conflictsSupporting}</p>
    <ul className="account-list">
      {projects.map((item) => <li key={item.id}>
        <strong>{copy.projectLine(item.local.name)}</strong>
        <span className="button-row">
          <button type="button" className="button secondary" onClick={() => void sync.resolve(item.id, "mine")}>{copy.keepMine}</button>
          <button type="button" className="button secondary" onClick={() => void sync.resolve(item.id, "theirs")}>{copy.keepTheirs}</button>
          <button type="button" className="button secondary" onClick={() => void sync.resolve(item.id, "both")}>{copy.keepBoth}</button>
        </span>
      </li>)}
      {preferences && <li>
        <strong>{copy.preferencesName}</strong>
        <span className="button-row">
          <button type="button" className="button secondary" onClick={() => void sync.resolvePreferences("mine")}>{copy.keepMine}</button>
          <button type="button" className="button secondary" onClick={() => void sync.resolvePreferences("theirs")}>{copy.keepTheirs}</button>
        </span>
      </li>}
    </ul>
  </section>;
}
