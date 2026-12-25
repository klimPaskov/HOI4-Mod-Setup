// The change review: what the ZIP adds, updates, restores, and removes, and
// a decision for every file the user changed. Merges are previewed before
// they can be chosen.

import type { Comparison, Decision, ExportEntry } from "../protocol";
import { Metric } from "../../ui/shared";
import { Icon } from "../../ui/Icon";

interface Props {
  entries: ExportEntry[];
  decisions: Record<string, Decision>;
  onDecision: (path: string, decision: Decision) => void;
  merged: Record<string, string>;
  mergeErrors: Record<string, string>;
  basesReady: boolean;
  onMerge: (path: string) => void;
  onCompare: (path: string) => void;
  comparison: Comparison | null;
  onCloseComparison: () => void;
  existing: boolean;
  removal: boolean;
  layout: "overlay" | "full_copy";
  onLayout: (layout: "overlay" | "full_copy") => void;
  busy: boolean;
  /** A first setup of an existing mod: its own descriptor and README are kept
   * without a decision, like the desktop's import. */
  keepOwnFiles?: boolean;
  descriptorValid?: boolean;
  /** The mod the ZIP is for, shown when a setup is made for a new mod. */
  summary?: { name: string; id: string; componentNames?: Record<string, string> };
}

/** The mod's own files, which a setup generates a stand-in for. */
const OWN_FILE_COMPONENTS = new Set(["project.descriptor", "project.readme"]);

/** Split the conflicts into the ones the user must decide and the mod's own
 * files, which stay as they are unless the user opens them and chooses. */
export function splitConflicts(entries: ExportEntry[], keepOwnFiles: boolean, descriptorValid: boolean): { decide: ExportEntry[]; own: ExportEntry[] } {
  const conflicts = entries.filter((entry) => entry.action === "conflict");
  const isOwn = (entry: ExportEntry) => keepOwnFiles && OWN_FILE_COMPONENTS.has(entry.component_id) && (entry.component_id !== "project.descriptor" || descriptorValid);
  return { decide: conflicts.filter((entry) => !isOwn(entry)), own: conflicts.filter(isOwn) };
}

const GROUPS: Array<{ action: ExportEntry["action"]; title: string; note?: string }> = [
  { action: "create", title: "New" },
  { action: "update", title: "Updated", note: "You never changed these, so they get the new version." },
  { action: "restore", title: "Restored", note: "These setup files were missing from the folder." },
  { action: "remove", title: "To delete", note: "The setup no longer uses these and you never changed them. The ZIP's change list names them." },
  { action: "release", title: "Left alone", note: "These are your own files. They stay exactly as they are; the setup does not update or delete them." },
  { action: "modified", title: "Kept as you changed them", note: "There is no newer version of these, so your changes stay." },
  { action: "unchanged", title: "Already up to date" },
];

const CHOICES: Array<{ value: Decision; label: string }> = [
  { value: "keep", label: "Keep mine" },
  { value: "replace", label: "Use the setup's version" },
  { value: "merge", label: "Merge" },
  { value: "rename", label: "Keep both" },
  { value: "skip", label: "Skip" },
];

function ConflictRow({ entry, decision, merged, mergeErrors, basesReady, busy, onDecision, onMerge, onCompare, addsAgents }: { addsAgents: boolean; entry: ExportEntry; decision: Decision | undefined; merged: Record<string, string>; mergeErrors: Record<string, string>; basesReady: boolean; busy: boolean; onDecision: (path: string, decision: Decision) => void; onMerge: (path: string) => void; onCompare: (path: string) => void }) {
  const choices = CHOICES.filter((choice) => choice.value !== "merge" || entry.mergeable);
  return (
    <div className="change-row web-conflict">
      <span className="mono web-path">{entry.path}</span>
      <fieldset className="web-decision">
        <legend className="visually-hidden">{entry.path}</legend>
        {choices.map((choice) => (
          <label key={choice.value}>
            <input
              type="radio"
              name={`decision-${entry.path}`}
              checked={decision === choice.value}
              disabled={choice.value === "merge" && !merged[entry.path]}
              title={choice.value === "merge" && !merged[entry.path] ? "Choose Preview merge first to see the merged file." : undefined}
              onChange={() => onDecision(entry.path, choice.value)}
            /> {choice.label}
          </label>
        ))}
        <button type="button" className="text-button" onClick={() => onCompare(entry.path)}>Compare</button>
        {entry.mergeable && !merged[entry.path] && (
          <button type="button" className="text-button" disabled={busy || !basesReady} onClick={() => onMerge(entry.path)}>Preview merge</button>
        )}
      </fieldset>
      {entry.path === "descriptor.mod" && <p className="muted web-group-note">The setup's version is a new descriptor. It leaves out fields such as remote_file_id and replace_path.</p>}
      {(entry.path === "CLAUDE.md" || entry.path === "AGENTS.md") && decision !== "replace" && (
        <p className="muted web-group-note">
          The setup's version holds the modding instructions for your coding client. Keep mine and Skip leave them out; Keep both adds them as {entry.path.replace(".md", ".incoming.md")}.
          {entry.path === "CLAUDE.md" && addsAgents && " AGENTS.md repeats CLAUDE.md, so it is added only with the setup's version."}
        </p>
      )}
      {mergeErrors[entry.path] && <p className="web-merge-error status-review"><Icon name="notice" />{mergeErrors[entry.path]}</p>}
    </div>
  );
}

export default function ReviewStep(props: Props) {
  const { entries, decisions, onDecision, merged, mergeErrors, basesReady, onMerge, onCompare, comparison, onCloseComparison, existing, removal, layout, onLayout, busy, keepOwnFiles = false, descriptorValid = false, summary } = props;
  const { decide, own } = splitConflicts(entries, keepOwnFiles, descriptorValid);
  const count = (action: ExportEntry["action"]) => entries.filter((entry) => entry.action === action).length;
  // A new mod has nothing to update, skip, or decide, so those tiles stay out.
  const fresh = !existing && !removal;
  const updated = count("update") + count("restore");
  const skipped = count("unchanged") + count("modified") + count("release") + own.length;
  const writes = entries.filter((entry) => entry.action === "create" || entry.action === "update" || entry.action === "restore");
  // The components whose files go into the ZIP, by their names.
  const nameOf = (id: string) => componentName(id, summary?.componentNames);
  const chosenComponents = [...new Set(writes.map((entry) => entry.component_id))].sort((left, right) => nameOf(left).localeCompare(nameOf(right)));
  // A new mod's files are all new, and the summary already counts them: the file list joins it.
  const onlyNew = summary !== undefined && fresh && updated === 0 && skipped === 0 && decide.length === 0 && count("remove") === 0;
  const allFiles = (
    <details className="manifest-details">
      <summary className="details">All files ({entries.length})</summary>
      <ul className="web-file-list">
        {entries.map((entry) => <li key={entry.path}><span className="mono">{entry.path}</span> <span className="muted">{entry.action} · {formatBytes(entry.size)}</span></li>)}
      </ul>
    </details>
  );
  const row = (entry: ExportEntry) => <ConflictRow key={entry.path} entry={entry} decision={decisions[entry.path]} merged={merged} mergeErrors={mergeErrors} basesReady={basesReady} busy={busy} onDecision={onDecision} onMerge={onMerge} onCompare={onCompare} addsAgents={entries.some((item) => item.path === "AGENTS.md" && item.action === "create")} />;
  return (
    <div className="stack">
      {/* The desktop's change review tiles, from the same component. */}
      {summary && (
        <section className="panel identity-summary web-review-summary" aria-label="What the ZIP holds">
          <dl className="identity-summary-facts">
            <div><dt>Mod</dt><dd>{summary.name} <span className="mono">({summary.id})</span></dd></div>
            <div><dt>Files in the ZIP</dt><dd>{writes.length.toLocaleString()} files, {formatBytes(writes.reduce((total, entry) => total + entry.size, 0))}</dd></div>
            <div>
              <dt>Setup components</dt>
              <dd>
                <details className="web-component-names">
                  <summary className="details">{chosenComponents.length} {chosenComponents.length === 1 ? "component" : "components"}</summary>
                  <ul>{chosenComponents.map((id) => <li key={id}>{nameOf(id)}</li>)}</ul>
                </details>
              </dd>
            </div>
            {onlyNew && <div><dt>File list</dt><dd>{allFiles}</dd></div>}
          </dl>
        </section>
      )}
      {!onlyNew && <div className="metric-grid web-metrics">
        <Metric label="Create" value={String(count("create"))} tone="pass" />
        {(updated > 0 || !fresh) && <Metric label="Update" value={String(updated)} tone="info" />}
        {count("remove") > 0 && <Metric label="Delete" value={String(count("remove"))} tone="review" />}
        {(skipped > 0 || !fresh) && <Metric label="Skip" value={String(skipped)} tone="review" />}
        {(decide.length > 0 || !fresh) && <Metric label="Conflicts" value={String(decide.length)} tone={decide.length > 0 ? "block" : "pass"} />}
      </div>}
      {!onlyNew && <section className="panel web-review-files">
        {/* What the two tiles mean, in one line each. The kept files are listed once, below. */}
        {(skipped > 0 || decide.length > 0) && (
          <ul className="web-counts">
            {skipped > 0 && <li><strong>Skip:</strong> {skipped === 1 ? "1 file already in your mod stays as it is." : `${skipped} files already in your mod stay as they are.`}</li>}
            {decide.length > 0 && <li><strong>Conflicts:</strong> {decide.length === 1 ? "1 file differs" : `${decide.length} files differ`} from the setup's version. Choose for each one.</li>}
          </ul>
        )}
        {decide.map(row)}
        {own.length > 0 && (
          <details className="manifest-details">
            <summary className="details">Your own files, kept as they are ({own.length})</summary>
            <p className="muted web-group-note">Your folder already has {own.map((entry) => entry.path).join(" and ")}, so {own.length === 1 ? "it stays" : "they stay"} exactly as {own.length === 1 ? "it is" : "they are"}. Change the choice only if you want the setup's version instead.</p>
            {own.map(row)}
          </details>
        )}        {comparison && <ComparisonView comparison={comparison} onClose={onCloseComparison} />}
        {GROUPS.filter((group) => group.action !== "create" && group.action !== "unchanged" && count(group.action) > 0).map((group) => (
          <details key={group.action} className="manifest-details">
            <summary className="details">{group.title} ({count(group.action)})</summary>
            {group.note && <p className="muted web-group-note">{group.note}</p>}
            <ul className="web-file-list">
              {entries.filter((entry) => entry.action === group.action).map((entry) => <li key={entry.path}><span className="mono">{entry.path}</span></li>)}
            </ul>
          </details>
        ))}
        {allFiles}
      </section>}
      {existing && (
        <fieldset className="panel update-source-options" aria-labelledby="zip-contents-title">
          <h2 className="update-source-title" id="zip-contents-title">ZIP contents</h2>
          <label className="radio-row"><input type="radio" name="layout" checked={layout === "overlay"} onChange={() => onLayout("overlay")} /> {removal ? "Only the change list, naming the files to delete" : "Only new and changed files, to copy over your folder"}</label>
          <label className="radio-row"><input type="radio" name="layout" checked={layout === "full_copy"} onChange={() => onLayout("full_copy")} /> {removal ? "A full copy of the mod without the setup files" : "A full copy of the mod with the setup included"}</label>
        </fieldset>
      )}
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function ComparisonView({ comparison, onClose }: { comparison: Comparison; onClose: () => void }) {
  return (
    <section className="web-compare" aria-label={`Comparison of ${comparison.path}`}>
      <div className="proposal-heading">
        <strong className="mono">{comparison.path}</strong>
        <button type="button" className="text-button" onClick={onClose}>Close</button>
      </div>
      {comparison.binary ? <p className="muted">This file is binary and cannot be shown.</p> : (
        <div className={`web-compare-grid${comparison.merged ? " three" : ""}`}>
          <div><div className="field-label">Yours</div><pre>{comparison.local ?? ""}</pre></div>
          <div><div className="field-label">Incoming</div><pre>{comparison.incoming ?? ""}</pre></div>
          {comparison.merged && <div><div className="field-label">Merged</div><pre>{comparison.merged}</pre></div>}
        </div>
      )}
    </section>
  );
}

/** Files Setup writes itself have no entry in the kit's component list. */
const GENERATED_COMPONENT_NAMES: Record<string, string> = {
  "project.descriptor": "Mod descriptor",
  "project.state": "Setup record",
  "project.thumbnail": "Thumbnail",
  "project.readme": "README",
  "project.visual_direction": "Visual direction notes",
  "project.context_reference": "Your context documents",
  "image_generation.config": "Image generator settings",
  "image_generation.project_config": "Image generation project settings",
  "image_generation.guidance": "Image generation guide",
  "git.ignore": "Git ignore rules",
  "codex.config": "Codex settings",
  "runtime.opencode.config": "OpenCode settings",
};

/** A component's name for the reader, never a raw id. */
export function componentName(id: string, names?: Record<string, string>): string {
  const known = names?.[id] ?? GENERATED_COMPONENT_NAMES[id];
  if (known) return known;
  const words = id.replace(/[._]+/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : id;
}
