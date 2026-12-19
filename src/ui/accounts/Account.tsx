import { useCallback, useEffect, useId, useState } from "react";
import type { ReactNode } from "react";
import type { Account as AccountRecord, SessionInfo } from "../../accounts/client";
import { useAccountServices, useAuthState, useSyncStatus } from "./AccountsContext";
import { AccountMessage, LinkButton, PasswordField, TextField, describeError, useSubmit } from "./parts";
import { ACCOUNT_COPY } from "./copy";
import { deviceLabel, thisDeviceLabel } from "./device";
import type { Edition } from "./device";
import { Profile } from "./Profile";

export interface AccountProps {
  /** Saves the exported data. The default downloads a JSON file in a browser. */
  saveExport?: (fileName: string, json: string) => unknown;
  /** A line under the heading, such as the sync status. */
  status?: ReactNode;
  /** Called after sign out or account deletion. */
  onSignedOut?: () => void;
  /** Which edition runs here, which names this device in the devices list. */
  edition?: Edition;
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

export function Account({ saveExport = downloadJson, status, onSignedOut, edition = "web" }: AccountProps) {
  const auth = useAuthState();
  if (auth.status !== "signed-in") return null;
  return <AccountBody account={auth.account} email={auth.account.email} verified={auth.account.email_verified} saveExport={saveExport} status={status} onSignedOut={onSignedOut} edition={edition} />;
}

function AccountBody({ account, email, verified, saveExport, status, onSignedOut, edition }: { account: AccountRecord; email: string; verified: boolean; saveExport: (name: string, json: string) => unknown; status?: ReactNode; onSignedOut?: () => void; edition: Edition }) {
  const nameOf = (item: SessionInfo) => item.current ? thisDeviceLabel(edition) : deviceLabel(item.user_agent) ?? ACCOUNT_COPY.account.unknownDevice;
  const { controller, sync } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const [sessions, setSessions] = useState<SessionInfo[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [deviceNote, setDeviceNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const syncStatus = useSyncStatus();
  // Offline: the account server did not answer, or the sync found no connection. One banner says so.
  const offlineNow = offline || syncStatus.kind === "offline";

  const loadSessions = useCallback(async () => {
    const result = await controller.client.listSessions();
    if (result.ok) { setSessions(result.value); setOffline(false); }
    else if (result.error.kind === "network") setOffline(true);
    else await controller.noteError(result.error);
  }, [controller]);
  // The list loads when the page opens and again after each sync, so a device that signed in since shows up.
  const syncedAt = syncStatus.kind === "synced" ? syncStatus.at : null;
  useEffect(() => { void loadSessions(); }, [loadSessions, syncedAt]);

  const signOut = useSubmit(async () => {
    await controller.signOut();
    onSignedOut?.();
  });

  const revoke = async (id: string) => {
    const result = await controller.client.revokeSession(id);
    if (result.ok) { setDeviceNote({ tone: "success", text: copy.deviceEnded }); await loadSessions(); }
    else setDeviceNote({ tone: "error", text: describeError(result.error) });
  };

  return <div className="account-screen wide">
    <h1>{copy.title}</h1>
    {/* Offline, the banner replaces the sync line, which would say the same, and keeps its Try again. */}
    {offlineNow
      ? <AccountMessage tone="warning" heading={ACCOUNT_COPY.sync.offline(sync.queued())}>
        <div className="account-links"><LinkButton onClick={() => { void sync.sync(); void loadSessions(); }}>{ACCOUNT_COPY.sync.tryAgain}</LinkButton></div>
      </AccountMessage>
      : status}

    <Profile account={account} />

    <section className="panel form-panel" aria-labelledby="account-details">
      <h2 className="panel-title" id="account-details">{copy.details}</h2>
      <dl className="account-facts">
        <dt>{ACCOUNT_COPY.email}</dt><dd dir="ltr">{email}</dd>
        <dt>{copy.emailStatus}</dt><dd>{verified ? copy.verified : copy.notVerified}</dd>
      </dl>
      <div className="button-row account-actions">
        <button type="button" className="button secondary" disabled={signOut.busy} onClick={() => void signOut.submit()}>{signOut.busy ? copy.signingOut : copy.signOut}</button>
      </div>
    </section>

    <ChangePassword onChanged={loadSessions} offline={offlineNow} />

    <section className="panel form-panel" aria-labelledby="account-devices">
      <h2 className="panel-title" id="account-devices">{copy.devices}</h2>
      {deviceNote && <AccountMessage tone={deviceNote.tone} heading={deviceNote.text} />}
      {sessions && sessions.filter((item) => !item.current).length === 0 && <p className="muted">{copy.devicesNone}</p>}
      {sessions && <ul className="account-list">
        {sessions.map((item) => <li key={item.id}>
          <span>
            <strong>{nameOf(item)}</strong>{item.current && <> ({copy.thisDevice.toLowerCase()})</>}
            <br /><span className="muted">{copy.lastSeen}: {formatTime(item.last_seen_at)}</span>
          </span>
          {!item.current && <button type="button" className="button secondary" aria-label={`${copy.signOutDevice}: ${nameOf(item)}`} onClick={() => void revoke(item.id)}>{copy.signOutDevice}</button>}
        </li>)}
      </ul>}
    </section>

    <ExportAndDelete email={email} saveExport={saveExport} onDeleted={async () => { await controller.forget(); await sync.reset(); onSignedOut?.(); }} />
  </div>;
}

function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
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
    if (next !== again) { setNote({ tone: "error", text: copy.passwordMismatch }); return; }
    const result = await controller.client.changePassword(current, next);
    if (result.ok) {
      setCurrent(""); setNext(""); setAgain("");
      setNote({ tone: "success", text: copy.passwordSaved });
      await onChanged();
    } else {
      await controller.noteError(result.error);
      setNote({ tone: "error", text: describeError(result.error) });
    }
  });
  return <section className="panel form-panel" aria-labelledby="account-password">
    <h2 className="panel-title" id="account-password">{copy.password}</h2>
    <form className="account-form" onSubmit={submit} noValidate>
      {/* Each field has its own Show button at its right, as every key field in Setup does. */}
      <PasswordField label={ACCOUNT_COPY.currentPassword} name={ACCOUNT_COPY.currentPasswordName} autoComplete="current-password" value={current} onChange={setCurrent} />
      <PasswordField label={ACCOUNT_COPY.newPassword} name={ACCOUNT_COPY.newPasswordName} autoComplete="new-password" value={next} onChange={setNext} />
      <PasswordField label={ACCOUNT_COPY.confirmPassword} name={ACCOUNT_COPY.confirmPasswordName} autoComplete="new-password" value={again} onChange={setAgain} />
      {note && <AccountMessage tone={note.tone} heading={note.text} />}
      {/* A password change needs the server, so offline the button waits and says why. */}
      <div className="button-row"><button type="submit" className="button secondary" disabled={busy || offline} aria-describedby={offline ? reasonId : undefined}>{copy.passwordButton}</button></div>
      {offline && <p id={reasonId} className="muted account-reason">{copy.needsConnection}</p>}
    </form>
  </section>;
}

function ExportAndDelete({ email, saveExport, onDeleted }: { email: string; saveExport: (name: string, json: string) => unknown; onDeleted: () => Promise<void> }) {
  const { controller } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const [exportNote, setExportNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const [deleteProblem, setDeleteProblem] = useState<string | null>(null);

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

  const confirmed = typed.trim().toLowerCase() === email.toLowerCase() && email !== "";
  const deleting = useSubmit(async () => {
    setDeleteProblem(null);
    if (!confirmed) return;
    const result = await controller.client.deleteAccount(password ? { password } : { confirmEmail: email });
    if (result.ok) await onDeleted(); else setDeleteProblem(describeError(result.error));
  });

  return <>
    <section className="panel form-panel" aria-labelledby="account-data">
      <h2 className="panel-title" id="account-data">{copy.data}</h2>
      <p className="muted">{copy.dataSupporting}</p>
      {exportNote && <AccountMessage tone={exportNote.tone} heading={exportNote.text} />}
      <div className="button-row"><button type="button" className="button secondary" disabled={exporting.busy} onClick={() => void exporting.submit()}>{exporting.busy ? copy.exporting : copy.export}</button></div>
    </section>
    <section className="panel form-panel" aria-labelledby="account-delete">
      <h2 className="panel-title" id="account-delete">{copy.delete}</h2>
      <p className="muted">{copy.deleteSupporting}</p>
      <form className="account-form" onSubmit={deleting.submit} noValidate>
        <TextField label={copy.deleteConfirm} type="text" autoComplete="off" value={typed} onChange={setTyped} />
        <PasswordField label={copy.deletePasswordHint} autoComplete="current-password" value={password} onChange={setPassword} />
        {deleteProblem && <AccountMessage tone="error" heading={deleteProblem} />}
        <div className="button-row"><button type="submit" className="button secondary" disabled={!confirmed || deleting.busy}>{deleting.busy ? copy.deleting : copy.deleteButton}</button></div>
      </form>
    </section>
  </>;
}
