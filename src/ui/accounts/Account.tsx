// The signed-in account page, the same in the desktop app and the web edition.
// It has the website's four sections in the website's order: Profile, Settings,
// Security and Your data. ACCOUNT-FIELDS.md beside this file lists every field
// with its label and API field, so the site and the app stay in step.
// Offline, every action that needs the server waits and says "Needs a connection."

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Account as AccountRecord, ProjectDraft, SessionInfo, SyncProject } from "../../accounts/client";
import { EARLY_SETUP_ID } from "../../accounts/supportState";
import { ASSISTANT_PREFERENCE } from "../../accounts/preferences";
import { MultiSelect } from "../MultiSelect";
import { readSetupDefault, setupDefaultChange as changeOf } from "../../accounts/setupDefaults";
import type { ChoiceOption, SetupDefaultField, SetupDefaultKey } from "../../accounts/setupDefaults";
import { setupDefaultAtDefault, setupDefaultChoiceToSave, setupDefaultOption, shownSetupDefault } from "../../accounts/appDefaults";
import { useAccountServices, useAuthState, useSyncStatus } from "./AccountsContext";
import { AccountMessage, LinkButton, PasswordField, TextField, describeError, useSubmit } from "./parts";
import { ACCOUNT_COPY } from "./copy";
import { deviceLabel, thisDeviceLabel } from "./device";
import type { Edition } from "./device";
import { Profile, formatDate } from "./Profile";

/** One choice of the synced setup assistant: the provider id and the name this edition shows for it. */
export type AssistantOption = ChoiceOption;

export interface AccountProps {
  /** Saves the exported data. The default downloads a JSON file in a browser. */
  saveExport?: (fileName: string, json: string) => unknown;
  /** A line under the heading, such as the sync status. */
  status?: ReactNode;
  /** Called after sign out or account deletion. */
  onSignedOut?: () => void;
  /** Which edition runs here, which names this device in the devices list. */
  edition?: Edition;
  /** The setup assistants this edition offers, for the synced Setup assistant setting. */
  assistantOptions?: AssistantOption[];
  /** The other Setup defaults this edition's install flow reads. A key the flow does not read is never passed. */
  setupDefaults?: SetupDefaultField[];
  /** Continues a synced project on this computer: the host asks for this computer's mod folder and restores the choices. */
  onContinueProject?: (project: ProjectDraft) => void | Promise<void>;
  /** The desktop app's way to its Manage area. */
  onOpenManage?: () => void;
  /** Desktop only: this computer's own settings (usage sharing), a real switch the host renders. */
  thisComputer?: ReactNode;
  /** Desktop only: the open mod's settings (fault reports), or null when no mod is open in Manage. */
  thisMod?: ReactNode;
}

export function downloadJson(fileName: string, json: string) {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function Account({ saveExport = downloadJson, status, onSignedOut, edition = "web", assistantOptions, setupDefaults, onOpenManage, onContinueProject, thisComputer, thisMod }: AccountProps) {
  const auth = useAuthState();
  if (auth.status !== "signed-in") return null;
  const fields: SetupDefaultField[] = [{ key: ASSISTANT_PREFERENCE, options: assistantOptions ?? [] }, ...(setupDefaults ?? []).filter((field) => field.key !== ASSISTANT_PREFERENCE)];
  return <AccountBody account={auth.account} saveExport={saveExport} status={status} onSignedOut={onSignedOut} edition={edition} fields={fields} onOpenManage={onOpenManage} onContinueProject={onContinueProject} thisComputer={thisComputer} thisMod={thisMod} />;
}

/** The last change on the page, which Undo puts back. */
export interface LastChange { label: string; undo: () => Promise<void> }

function AccountBody({ account, saveExport, status, onSignedOut, edition, fields, onOpenManage, onContinueProject, thisComputer, thisMod }: { onContinueProject?: (project: ProjectDraft) => void | Promise<void>; account: AccountRecord; saveExport: (name: string, json: string) => unknown; status?: ReactNode; onSignedOut?: () => void; edition: Edition; fields: SetupDefaultField[]; onOpenManage?: () => void; thisComputer?: ReactNode; thisMod?: ReactNode }) {
  const { controller, sync } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const [unreachable, setUnreachable] = useState(false);
  const syncStatus = useSyncStatus();
  // Offline: the account server did not answer, or the sync found no connection. One banner says so.
  const offline = unreachable || syncStatus.kind === "offline";
  // The lists load when the page opens and again after each sync, so a device that signed in since shows up.
  const syncedAt = syncStatus.kind === "synced" ? syncStatus.at : null;
  const [reload, setReload] = useState(0);
  const [last, setLast] = useState<LastChange | null>(null);
  const [undoing, setUndoing] = useState(false);
  const desktop = edition === "desktop";
  const sections = [
    { id: "account-profile", label: copy.profile },
    { id: "account-settings", label: copy.settings },
    ...(desktop ? [{ id: "account-computer", label: copy.thisComputer }] : []),
    { id: "account-security", label: copy.security },
    { id: "account-data", label: copy.data },
  ];
  const [current, setCurrent] = useState(sections[0].id);
  const nav = useRef<HTMLElement>(null);
  const sectionIds = sections.map((section) => section.id).join(" ");
  // The rail follows the scroll: the current section is the last one whose heading has reached the top of the window's scroller.
  useEffect(() => {
    const ids = sectionIds.split(" ");
    const measure = (scroller: Element) => {
      if (!nav.current || !scroller.contains(nav.current)) return;
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2 && scroller.scrollTop > 0) { setCurrent(ids[ids.length - 1]); return; }
      const top = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
      let next = ids[0];
      for (const id of ids) { const heading = document.getElementById(id); if (heading && heading.getBoundingClientRect().top <= top + 96) next = id; }
      setCurrent(next);
    };
    const onScroll = (event: Event) => measure(event.target instanceof Element ? event.target : document.scrollingElement ?? document.documentElement);
    // The content can move with no scroll (a note appears above, a section grows), so measure again then.
    const again = () => { const scroller = nav.current?.closest(".account-dialog") ?? document.scrollingElement; if (scroller) measure(scroller); };
    document.addEventListener("scroll", onScroll, true);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(again);
    const body = nav.current?.closest(".account-screen");
    if (body) observer?.observe(body);
    return () => { document.removeEventListener("scroll", onScroll, true); observer?.disconnect(); };
  }, [sectionIds]);

  const jump = (id: string) => {
    setCurrent(id);
    const heading = document.getElementById(id);
    heading?.scrollIntoView?.({ block: "start" });
    heading?.focus({ preventScroll: true });
  };
  const undo = async () => {
    if (!last) return;
    setUndoing(true);
    try { await last.undo(); setLast(null); } finally { setUndoing(false); }
  };

  return <div className="account-screen wide">
    <h1>{copy.title}</h1>
    {/* Offline, the banner replaces the sync line, which would say the same, and keeps its Try again. */}
    {offline
      ? <AccountMessage tone="warning" heading={ACCOUNT_COPY.sync.offline(sync.queued())}>
        <div className="account-links"><LinkButton onClick={() => { void sync.sync(); setReload((value) => value + 1); }}>{ACCOUNT_COPY.sync.tryAgain}</LinkButton></div>
      </AccountMessage>
      : status}
    {last && <div className="account-undo" role="status">
      <span>{copy.changed(last.label)}</span>
      <button type="button" className="button secondary" disabled={undoing} onClick={() => void undo()}>{copy.undo}</button>
    </div>}

    <div className="account-settings-layout">
      {/* The left rail of the settings window. On a phone it wraps above the sections. */}
      <nav ref={nav} className="account-nav" aria-label={copy.sections}>
        {sections.map((section) => <a key={section.id} href={`#${section.id}`} aria-current={current === section.id ? "true" : undefined} onClick={(event) => { event.preventDefault(); jump(section.id); }}>{section.label}</a>)}
      </nav>
      <div className="account-sections">
        <Profile account={account} offline={offline} onChanged={setLast} />
        <SetupDefaults edition={edition} fields={fields} />
        {/* One section for what does not sync: this computer's usage sharing, and the open mod's fault reports. */}
        {desktop && <section className="panel form-panel" aria-labelledby="account-computer">
          <h2 className="panel-title" id="account-computer" tabIndex={-1}>{copy.thisComputer}</h2>
          {thisComputer}
          <h3 className="account-subtitle">{copy.thisMod}</h3>
          {thisMod ?? <div className="account-verify">
            <span className="muted">{copy.noModOpen}</span>
            {onOpenManage && <button type="button" className="button secondary" onClick={onOpenManage}>{copy.openManage}</button>}
          </div>}
        </section>}
        <Security account={account} edition={edition} offline={offline} refresh={`${syncedAt}-${reload}`} onUnreachable={setUnreachable} onSignedOut={onSignedOut} />
        <YourData account={account} offline={offline} onContinueProject={onContinueProject} refresh={`${syncedAt}-${reload}`} saveExport={saveExport} onDeleted={async () => { await controller.forget(); await sync.reset(); onSignedOut?.(); }} />
      </div>
    </div>
  </div>;
}

/** Why a button waits while offline, as one line under it. */
function NeedsConnection({ id, shown }: { id: string; shown: boolean }) {
  return shown ? <p id={id} className="muted account-reason">{ACCOUNT_COPY.account.needsConnection}</p> : null;
}

function ago(value: string | undefined, now = Date.now()): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const seconds = Math.round((now - date.getTime()) / 1000);
  if (seconds < 90) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// ---------- Setup defaults ----------

export type SaveState = { key: SetupDefaultKey; text: string; tone: "success" | "error" | "info"; undo?: () => Promise<void> };

/**
 * Saves one Setup default, with the Saving, Saved and Undo states the account
 * page shows. The Settings screen uses the same hook, so both save the same way.
 */
export function useSetupDefaultSave(fields: SetupDefaultField[]) {
  const { sync } = useAccountServices();
  // Follows the sync, so a value saved on another computer shows here.
  useSyncStatus();
  const copy = ACCOUNT_COPY.account;
  const [state, setState] = useState<SaveState | null>(null);
  const [busy, setBusy] = useState<SetupDefaultKey | null>(null);

  // A synced setting is saved here first and sent when the connection allows, so it never waits on the network.
  const save = async (key: SetupDefaultKey, value: string | string[] | null) => {
    const before = sync.preferences();
    const previous = readSetupDefault(before, key, fields.find((field) => field.key === key)?.multiple);
    setBusy(key);
    setState({ key, text: copy.settingsSaving, tone: "info" });
    const outcome = await sync.changePreferences(...changeOf(key, value));
    setBusy(null);
    if (typeof outcome !== "string") { setState({ key, text: describeError(outcome), tone: "error" }); return; }
    const undo = async () => {
      const back = await sync.changePreferences(...changeOf(key, previous));
      setState(typeof back === "string" ? { key, text: copy.undone, tone: "success" } : { key, text: describeError(back), tone: "error" });
    };
    setState({ key, text: outcome === "queued" ? copy.settingsQueued : copy.settingsSaved, tone: "success", undo });
  };
  return { save, state, busy, preferences: sync.preferences() };
}

function SetupDefaults({ edition, fields }: { edition: Edition; fields: SetupDefaultField[] }) {
  const { sync } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const { save, state, busy } = useSetupDefaultSave(fields);

  return <section className="panel form-panel" aria-labelledby="account-settings">
    <h2 className="panel-title" id="account-settings" tabIndex={-1}>{copy.settings}</h2>
    <p className="muted">{copy.settingsSupporting}</p>
    <div className="account-form">
      {fields.map((field) => <DefaultField key={field.key} field={field} value={readSetupDefault(sync.preferences(), field.key, field.multiple)} busy={busy === field.key}
        state={state?.key === field.key ? state : null} onSave={(value) => void save(field.key, value)} />)}
    </div>
    {edition !== "desktop" && <p className="muted account-local-settings">{copy.localSettingsWeb}</p>}
  </section>;
}

function DefaultField({ field, value, busy, state, onSave }: { field: SetupDefaultField; value: string | string[] | null; busy: boolean; state: SaveState | null; onSave: (value: string | string[] | null) => void }) {
  const copy = ACCOUNT_COPY.account;
  const words = copy.defaults[field.key];
  const note = "note" in words ? words.note : null;
  const id = useId();
  const helpId = `${id}-help`;
  const noteId = `${id}-note`;
  const markId = `${id}-default`;
  const stateId = `${id}-state`;
  const defaultOption = setupDefaultOption(field.key, field.options);
  const atDefault = setupDefaultAtDefault(field, value, defaultOption);
  const described = [helpId, atDefault && note ? noteId : "", atDefault && !field.multiple && defaultOption !== null ? markId : "", state ? stateId : ""].filter(Boolean).join(" ");
  // "Saved · Undo": the state at hint size, with Undo beside it while the change can be put back.
  const stateLine = state && <span id={stateId} className={state.tone === "error" ? "account-field-error" : "muted account-save-state"} role="status">{state.text}
    {state.undo && <> · <button type="button" className="account-link" onClick={() => void state.undo?.()}>{copy.undo}</button></>}</span>;
  const noteLine = atDefault && note ? <span id={noteId} className="muted account-default-note">{note}</span> : null;
  const mark = !field.multiple && atDefault && defaultOption !== null
    ? <span id={markId} className="account-default-mark">{copy.defaultMark}</span>
    : <span className="account-default-mark" aria-hidden="true" />;
  if (field.multiple) {
    const labelId = `${id}-label`;
    return <div className="field">
      <span className="field-label" id={labelId}>{words.label}</span>
      <div className="account-default-control">
        <MultiSelect labelledBy={labelId} describedBy={described} options={field.options} value={Array.isArray(value) ? value : null} emptyText={copy.noneDefault} noneText={copy.noneChosen} chosenText={copy.countChosen} onChange={onSave} />
        {mark}
      </div>
      <span id={helpId} className="muted">{words.help}</span>
      {noteLine}
      {stateLine}
    </div>;
  }
  const saved = typeof value === "string" ? value : "";
  const single = shownSetupDefault(saved || null, defaultOption);
  // With an app default the select has no empty entry: choosing the default removes the key again.
  const choices = defaultOption !== null ? [...field.options] : [{ id: "", label: copy.noneDefault }, ...field.options];
  if (saved && !field.options.some((option) => option.id === saved)) choices.push({ id: saved, label: copy.assistantOther(saved) });
  return <div className="field">
    <label className="field-label" htmlFor={id}>{words.label}</label>
    <div className="account-default-control">
      <select id={id} className="text-input" value={single} disabled={busy} aria-describedby={described} onChange={(event) => {
        const next = setupDefaultChoiceToSave(event.target.value, defaultOption);
        if (next === (saved || null)) return;
        onSave(next);
      }}>
        {choices.map((choice) => <option key={choice.id || "none"} value={choice.id}>{choice.label}</option>)}
      </select>
      {mark}
    </div>
    <span id={helpId} className="muted">{words.help}</span>
    {noteLine}
    {stateLine}
  </div>;
}

// ---------- Security ----------

interface SessionRow { id: string; name: string; current: boolean; line: string }

function Security({ account, edition, offline, refresh, onUnreachable, onSignedOut }: { account: AccountRecord; edition: Edition; offline: boolean; refresh: string; onUnreachable: (value: boolean) => void; onSignedOut?: () => void }) {
  const { controller } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const [sessions, setSessions] = useState<SessionInfo[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [deviceNote, setDeviceNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const reasonId = useId();

  const loadSessions = useCallback(async () => {
    const result = await controller.client.listSessions();
    if (result.ok) { setSessions(result.value); setProblem(null); onUnreachable(false); }
    else if (result.error.kind === "network") onUnreachable(true);
    else { await controller.noteError(result.error); setProblem(copy.devicesUnavailable); }
  }, [controller, onUnreachable, copy.devicesUnavailable]);
  useEffect(() => { void loadSessions(); }, [loadSessions, refresh]);

  const nameOf = (item: SessionInfo) => item.current ? thisDeviceLabel(edition) : deviceLabel(item.user_agent) ?? copy.unknownDevice;
  // This device is always listed, so it can sign out even when the list cannot load.
  const listed = sessions ?? [];
  const rows: SessionRow[] = listed.map((item) => ({ id: item.id, name: nameOf(item), current: item.current, line: copy.sessionLine(formatDate(item.created_at), item.current ? "" : ago(item.last_seen_at), item.current) }));
  if (!rows.some((row) => row.current)) rows.unshift({ id: "", name: thisDeviceLabel(edition), current: true, line: copy.sessionLine("", "", true) });
  rows.sort((a, b) => Number(b.current) - Number(a.current));

  const signOutHere = useSubmit(async () => {
    // Signs out here even when the server cannot be reached.
    await controller.signOut();
    onSignedOut?.();
  });
  const signOutAll = useSubmit(async () => {
    setDeviceNote(null);
    const result = await controller.signOutEverywhere();
    if (result.ok) onSignedOut?.();
    else setDeviceNote({ tone: "error", text: describeError(result.error) });
  });
  const [ending, setEnding] = useState<string | null>(null);
  const revoke = async (id: string) => {
    setEnding(id); setDeviceNote(null);
    const result = await controller.client.revokeSession(id);
    setEnding(null);
    // 404: that session had already ended.
    if (result.ok || result.error.status === 404) { setDeviceNote({ tone: "success", text: copy.deviceEnded }); await loadSessions(); }
    else { await controller.noteError(result.error); setDeviceNote({ tone: "error", text: describeError(result.error) }); }
  };

  return <section className="panel form-panel" aria-labelledby="account-security">
    <h2 className="panel-title" id="account-security" tabIndex={-1}>{copy.security}</h2>
    <h3 className="account-subtitle">{copy.password}</h3>
    {account.has_password === false
      ? <p className="muted">{copy.noPassword}</p>
      : <ChangePassword onChanged={loadSessions} offline={offline} />}

    <h3 className="account-subtitle">{copy.devices}</h3>
    {deviceNote && <AccountMessage tone={deviceNote.tone} heading={deviceNote.text} compact />}
    {problem && <AccountMessage tone="error" heading={problem} compact />}
    <ul className="account-list">
      {rows.map((row) => {
        const busy = row.current ? signOutHere.busy : ending === row.id;
        // Signing out this device works offline. Ending another device needs the server.
        const waits = !row.current && offline;
        return <li key={row.id || "this-device"}>
          <span className="account-row-text">
            <strong>{row.name}</strong>{row.current && <span className="account-pill ok">{copy.thisDevice}</span>}
            {row.line && <span className="muted account-row-line">{row.line}</span>}
          </span>
          <button type="button" className="button secondary" disabled={busy || waits} aria-describedby={waits ? reasonId : undefined} aria-label={copy.signOutLabel(row.name, row.current)}
            onClick={() => void (row.current ? signOutHere.submit() : revoke(row.id))}>{busy ? copy.signingOut : copy.signOut}</button>
        </li>;
      })}
    </ul>
    {sessions && sessions.filter((item) => !item.current).length === 0 && <p className="muted">{copy.devicesNone}</p>}
    <div className="button-row account-actions">
      <button type="button" className="button secondary" disabled={signOutAll.busy || offline} aria-describedby={offline ? reasonId : undefined} onClick={() => void signOutAll.submit()}>{signOutAll.busy ? copy.signingOut : copy.signOutEverywhere}</button>
    </div>
    <NeedsConnection id={reasonId} shown={offline} />
  </section>;
}

function ChangePassword({ onChanged, offline }: { onChanged: () => Promise<void>; offline: boolean }) {
  const { controller } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const reasonId = useId();
  const { busy, submit } = useSubmit(async () => {
    setNote(null);
    if (offline) return;
    if (!current || !next || !again) { setNote({ tone: "error", text: copy.passwordMissing }); return; }
    if (Array.from(next).length < 10) { setNote({ tone: "error", text: copy.passwordShort }); return; }
    if (next !== again) { setNote({ tone: "error", text: copy.passwordMismatch }); return; }
    const result = await controller.client.changePassword(current, next);
    setCurrent(""); setNext(""); setAgain("");
    if (result.ok) {
      setNote({ tone: "success", text: copy.passwordSaved });
      await onChanged();
    } else {
      await controller.noteError(result.error);
      setNote({ tone: "error", text: describeError(result.error) });
    }
  });
  return <form className="account-form" onSubmit={submit} noValidate aria-label={copy.password}>
    {/* Each field has its own Show button at its right, as every key field in Setup does. */}
    <PasswordField label={copy.currentPassword} name={ACCOUNT_COPY.currentPasswordName} autoComplete="current-password" value={current} onChange={setCurrent} />
    <PasswordField label={copy.newPassword} name={ACCOUNT_COPY.newPasswordName} autoComplete="new-password" value={next} onChange={setNext} />
    <PasswordField label={ACCOUNT_COPY.confirmPassword} name={ACCOUNT_COPY.confirmPasswordName} autoComplete="new-password" value={again} onChange={setAgain} />
    {note && <AccountMessage tone={note.tone} heading={note.text} compact />}
    {/* A password change needs the server, so offline the button waits and says why. */}
    <div className="button-row"><button type="submit" className="button secondary" disabled={busy || offline} aria-describedby={offline ? reasonId : undefined}>{copy.passwordButton}</button></div>
    <NeedsConnection id={reasonId} shown={offline} />
  </form>;
}

// ---------- Your data ----------

type ProjectsState = { kind: "loading" } | { kind: "server"; projects: SyncProject[] } | { kind: "local"; projects: ProjectDraft[] } | { kind: "error" };

function YourData({ account, offline, refresh, saveExport, onDeleted, onContinueProject }: { account: AccountRecord; offline: boolean; onContinueProject?: (project: ProjectDraft) => void | Promise<void>; refresh: string; saveExport: (name: string, json: string) => unknown; onDeleted: () => Promise<void> }) {
  const { controller, sync } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const [projects, setProjects] = useState<ProjectsState>({ kind: "loading" });
  const [exportNote, setExportNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const reasonId = useId();

  useEffect(() => {
    let live = true;
    void controller.client.listProjects().then(async (result) => {
      if (!live) return;
      if (result.ok) setProjects({ kind: "server", projects: result.value.filter((project) => project.id !== EARLY_SETUP_ID) });
      // Offline, the list is this computer's copy of the synced projects.
      else if (result.error.kind === "network") setProjects({ kind: "local", projects: sync.projects() });
      else { await controller.noteError(result.error); if (live) setProjects({ kind: "error" }); }
    }, () => { if (live) setProjects({ kind: "error" }); });
    return () => { live = false; };
  }, [controller, sync, refresh]);

  const exporting = useSubmit(async () => {
    setExportNote(null);
    const result = await controller.client.exportAccount();
    if (!result.ok) { setExportNote({ tone: "error", text: describeError(result.error) }); return; }
    // A save dialog that was cancelled answers false: nothing was saved, so no note.
    try {
      if (await saveExport("hoi4-account-export.json", JSON.stringify(result.value, null, 2)) === false) return;
    } catch (error) {
      setExportNote({ tone: "error", text: error instanceof Error ? error.message : String(error) });
      return;
    }
    setExportNote({ tone: "success", text: copy.exported });
  });

  const list = projects.kind === "server" || projects.kind === "local" ? projects.projects : [];
  return <section className="panel form-panel" aria-labelledby="account-data">
    <h2 className="panel-title" id="account-data" tabIndex={-1}>{copy.data}</h2>
    <h3 className="account-subtitle">{copy.projects}</h3>
    {projects.kind === "local" && <p className="muted">{copy.projectsLocal}</p>}
    {projects.kind === "error" && <AccountMessage tone="error" heading={copy.projectsUnavailable} compact />}
    {list.length > 0 && <ul className="account-list">
      {list.map((project) => <li key={project.id}>
        <span className="account-row-text">
          <strong>{project.name || copy.unnamedProject}</strong>
          <span className="muted account-row-line">{copy.projectLine(project.mod_folder, ago((project as Partial<SyncProject>).updated_at))}</span>
        </span>
        {onContinueProject && <button type="button" className="button secondary" aria-label={copy.continueHereLabel(project.name || copy.unnamedProject)} onClick={() => void onContinueProject(project)}>{copy.continueHere}</button>}
      </li>)}
    </ul>}
    {onContinueProject && list.length > 0 && <p className="muted">{copy.continueNote}</p>}
    {(projects.kind === "server" || projects.kind === "local") && list.length === 0 && <p className="muted">{copy.projectsNone}</p>}

    <h3 className="account-subtitle">{copy.exportTitle}</h3>
    <p className="muted">{copy.dataSupporting}</p>
    {exportNote && <AccountMessage tone={exportNote.tone} heading={exportNote.text} compact />}
    <div className="button-row account-actions"><button type="button" className="button secondary" disabled={exporting.busy || offline} aria-describedby={offline ? reasonId : undefined} onClick={() => void exporting.submit()}>{exporting.busy ? copy.exporting : copy.export}</button></div>

    <h3 className="account-subtitle">{copy.delete}</h3>
    <p className="muted">{copy.deleteSupporting}</p>
    <DeleteAccount account={account} offline={offline} reasonId={reasonId} onDeleted={onDeleted} />
    <NeedsConnection id={reasonId} shown={offline} />
  </section>;
}

function DeleteAccount({ account, offline, reasonId, onDeleted }: { account: AccountRecord; offline: boolean; reasonId: string; onDeleted: () => Promise<void> }) {
  const { controller } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const wasOpen = useRef(false);
  const needsPassword = account.has_password !== false;
  const email = account.email;
  const confirmed = email !== "" && typed.trim().toLowerCase() === email.toLowerCase();

  // Opening puts the focus in the email field, and Cancel puts it back on the button that opened it.
  useEffect(() => {
    if (open) { wasOpen.current = true; form.current?.querySelector<HTMLInputElement>("input")?.focus(); }
    else if (wasOpen.current) { wasOpen.current = false; opener.current?.focus(); }
  }, [open]);

  const deleting = useSubmit(async () => {
    setProblem(null);
    if (!confirmed || offline) return;
    if (needsPassword && !password) { setProblem(copy.deletePasswordMissing); return; }
    const result = await controller.client.deleteAccount(needsPassword ? { password } : { confirmEmail: email });
    setPassword("");
    if (result.ok) await onDeleted();
    else setProblem(describeError(result.error));
  });
  const cancel = () => { setOpen(false); setTyped(""); setPassword(""); setProblem(null); };

  if (!open) return <div className="button-row account-actions"><button ref={opener} type="button" className="button secondary danger" disabled={offline} aria-describedby={offline ? reasonId : undefined} onClick={() => setOpen(true)}>{copy.deleteOpen}</button></div>;
  return <form ref={form} className="account-form account-delete" onSubmit={deleting.submit} noValidate aria-label={copy.delete}>
    <p><strong>{copy.deleteSure}</strong> {copy.deleteConfirmLine}</p>
    <TextField label={copy.deleteEmail} type="email" autoComplete="off" value={typed} onChange={setTyped} />
    {needsPassword && <PasswordField label={copy.deletePassword} autoComplete="current-password" value={password} onChange={setPassword} />}
    {problem && <AccountMessage tone="error" heading={problem} compact />}
    <div className="button-row account-actions">
      <button type="submit" className="button secondary danger" disabled={!confirmed || deleting.busy || offline} aria-describedby={offline ? reasonId : undefined}>{deleting.busy ? copy.deleting : copy.deleteButton}</button>
      <button type="button" className="button secondary" onClick={cancel}>{copy.cancel}</button>
    </div>
  </form>;
}
