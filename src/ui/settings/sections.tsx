// The sections of the Settings screen. Each one shows settings that exist in
// the app already, through the same state and storage the setup screens use:
// the account's synced Setup defaults, the usage report setting in the home
// folder, the open wizard's fault report choice, the updater and the client
// detection. Nothing here keeps a setting of its own.

import { useEffect, useId, useState, type ReactNode } from "react";
import { isTauriRuntime, projectFaultReportsStatus, usageDataConsent, usageDataReset, usageDataSent, usageDataStatus } from "../../lib/tauri";
import type { UsageDataStatus } from "../../lib/tauri";
import type { Account } from "../../accounts/client";
import { SETUP_DEFAULT_KEYS, readSetupDefault } from "../../accounts/setupDefaults";
import type { SetupDefaultField, SetupDefaultKey } from "../../accounts/setupDefaults";
import { setupDefaultAtDefault, setupDefaultChoiceToSave, setupDefaultOption, shownSetupDefault } from "../../accounts/appDefaults";
import { ASSISTANT_PREFERENCE } from "../../accounts/preferences";
import { useAccountServices, useAuthState, useMaybeAccountServices } from "../accounts/AccountsContext";
import { useSetupDefaultSave } from "../accounts/Account";
import { ServerAddressForm } from "../accounts/ServerAddress";
import { discordProblem, startDiscordLink } from "../accounts/DiscordRow";
import { Avatar, displayNameOf } from "../accounts/avatar";
import { ACCOUNT_COPY } from "../accounts/copy";
import { describeError, useSubmit } from "../accounts/parts";
import { openInBrowser } from "../accounts/openUrl";
import { MultiSelect } from "../MultiSelect";
import { COMMUNITY_LINKS, THIRD_PARTY_LICENSES_URL } from "../community";
import { DISCORD } from "../copy";
import { REPORT_TOOL_FAULTS_SENTENCE, REPORT_TOOL_FAULTS_TITLE, USAGE_DATA_TITLE, USAGE_SENT_FILE } from "../usage-copy";
import { SettingRow, SettingsGroup, SettingsStatus, SwitchRow } from "./SettingsScreen";
import { Icon } from "../Icon";

// ---------- Account ----------

/** Signed in or not, the account page, sign out, Discord and ChaosX Bot, and the account server. */
export function AccountSettings({ onOpenAccount, desktop }: { onOpenAccount: () => void; desktop: boolean }) {
  const services = useMaybeAccountServices();
  if (!services) return <SettingsGroup><SettingRow label="Account" help="Accounts are not available right now. Everything else in the app works without one." /></SettingsGroup>;
  return <AccountRows onOpenAccount={onOpenAccount} desktop={desktop} />;
}

function AccountRows({ onOpenAccount, desktop }: { onOpenAccount: () => void; desktop: boolean }) {
  const auth = useAuthState();
  const { controller } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const [signingOut, setSigningOut] = useState(false);
  if (auth.status === "loading") return <SettingsGroup><SettingRow label="Account" help={<span role="status">Checking your account…</span>} /></SettingsGroup>;
  if (auth.status !== "signed-in") {
    return <>
      <SettingsGroup>
        <SettingRow label="Not signed in" help={ACCOUNT_COPY.signIn.supporting} control={<button type="button" className="button primary" onClick={onOpenAccount}>Sign in</button>} />
      </SettingsGroup>
      {desktop && <SettingsGroup>
        <SettingRow stacked label={copy.server} help={controller.config.configured ? copy.serverSupporting : `${copy.serverSupporting} ${copy.serverNone}`} control={<ServerAddressForm />} />
      </SettingsGroup>}
    </>;
  }
  const account = auth.account;
  return <>
    <SettingsGroup>
      <SettingRow label={<span className="settings-account"><Avatar account={account} size="small" /><span className="settings-account-name"><strong>{displayNameOf(account)}</strong><span>{account.email}</span></span></span>}
        control={<button type="button" className="button secondary" onClick={onOpenAccount}>Open account page</button>} />
      <SettingRow label="Sign out" help="Signs out on this computer. Your projects and defaults stay in your account."
        control={<button type="button" className="button secondary" disabled={signingOut} onClick={() => { setSigningOut(true); void controller.signOut().finally(() => setSigningOut(false)); }}>{signingOut ? copy.signingOut : copy.signOut}</button>} />
    </SettingsGroup>
    <DiscordSettings account={account} />
    {desktop && <SettingsGroup>
      <SettingRow label={copy.server} help="Sign out to use another server." control={<code className="settings-value">{controller.config.url}</code>} />
    </SettingsGroup>}
  </>;
}

/** The Discord link and the ChaosX Bot switch, through the same account calls as the account page's Discord row. */
function DiscordSettings({ account }: { account: Account }) {
  const { controller } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const linked = account.discord ?? null;
  const link = useSubmit(async () => {
    setNote(null);
    const problem = await startDiscordLink(controller.client);
    if (problem) setNote({ tone: "error", text: discordProblem(problem) });
  });
  const unlink = useSubmit(async () => {
    setNote(null);
    const result = await controller.client.unlinkDiscord();
    if (!result.ok) { setNote({ tone: "error", text: discordProblem(result.error) }); return; }
    await controller.refreshAccount();
    setNote({ tone: "success", text: copy.discordUnlinked });
  });
  const share = async (enabled: boolean) => {
    setNote(null);
    const result = await controller.client.setSupportSharing(enabled);
    if (!result.ok) { setNote({ tone: "error", text: discordProblem(result.error) }); return; }
    await controller.refreshAccount();
    setNote({ tone: "success", text: enabled ? copy.supportOn : copy.supportOff });
  };
  return <SettingsGroup title="Discord and ChaosX Bot">
    <SettingRow label={copy.discord} help={linked ? `${copy.discordLinked(linked.username)}.` : copy.discordHelp}
      control={linked
        ? <button type="button" className="button secondary" disabled={unlink.busy} onClick={() => void unlink.submit()}>{unlink.busy ? copy.discordUnlinking : copy.discordUnlink}</button>
        : <button type="button" className="button secondary" disabled={link.busy} onClick={() => void link.submit()}>{link.busy ? copy.discordLinking : copy.discordLink}</button>} />
    <SwitchRow label={copy.supportSwitch} help={linked ? copy.supportHelp : `${copy.supportHelp} ${copy.supportNeedsLink}`} checked={linked !== null && account.support_sharing === true} disabled={!linked} onChange={(enabled) => void share(enabled)}
      note={<p className="setting-help settings-note">{copy.supportShares}</p>} />
    {note && <p className={`settings-message${note.tone === "error" ? " settings-message-error" : ""}`} role="status">{note.text}</p>}
  </SettingsGroup>;
}

// ---------- Setup defaults (synced in the account) ----------

/** The account's Setup defaults for the given keys, one row each, or the way to sign in. */
/** `labels` renames a row where the account page's name would repeat the section title. */
export function DefaultsGroup({ title, keys, fields, onSignIn, labels }: { title?: string; keys: SetupDefaultKey[]; fields: SetupDefaultField[]; onSignIn: () => void; labels?: Partial<Record<SetupDefaultKey, string>> }) {
  const shown = keys.map((key) => fields.find((field) => field.key === key)).filter((field): field is SetupDefaultField => Boolean(field));
  const services = useMaybeAccountServices();
  if (shown.length === 0) return null;
  if (!services) return <SettingsGroup title={title}><SettingRow label="Defaults for new mods" help="Defaults are kept in your account, and accounts are not available right now. Each setup screen still lets you choose." /></SettingsGroup>;
  return <SignedInDefaults title={title} fields={shown} onSignIn={onSignIn} labels={labels} />;
}

function SignedInDefaults({ title, fields, onSignIn, labels }: { title?: string; fields: SetupDefaultField[]; onSignIn: () => void; labels?: Partial<Record<SetupDefaultKey, string>> }) {
  const auth = useAuthState();
  if (auth.status !== "signed-in") {
    const names = fields.map((field) => (labels?.[field.key] ?? ACCOUNT_COPY.account.defaults[field.key].label).toLowerCase());
    return <SettingsGroup title={title}>
      <SettingRow label="Sign in to choose defaults" help={`Defaults are kept in your account. Sign in to choose a default ${listWords(names)} that every new mod starts from, on every computer. Each setup screen still lets you change them.`}
        control={<button type="button" className="button secondary" onClick={onSignIn}>Sign in</button>} />
    </SettingsGroup>;
  }
  return <SettingsGroup title={title}><DefaultRows fields={fields} labels={labels} /></SettingsGroup>;
}

function listWords(words: string[]): string {
  if (words.length < 2) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

function DefaultRows({ fields, labels }: { fields: SetupDefaultField[]; labels?: Partial<Record<SetupDefaultKey, string>> }) {
  const { save, state, busy, preferences } = useSetupDefaultSave(fields);
  return <>{fields.map((field) => <DefaultRow key={field.key} field={field} label={labels?.[field.key]} value={readSetupDefault(preferences, field.key, field.multiple)} busy={busy === field.key}
    state={state?.key === field.key ? state : null} onSave={(value) => void save(field.key, value)} />)}</>;
}

function DefaultRow({ field, label, value, busy, state, onSave }: { field: SetupDefaultField; label?: string; value: string | string[] | null; busy: boolean; state: ReturnType<typeof useSetupDefaultSave>["state"]; onSave: (value: string | string[] | null) => void }) {
  const copy = ACCOUNT_COPY.account;
  const words = copy.defaults[field.key];
  const note = "note" in words ? words.note : null;
  const id = useId();
  const labelId = `${id}-label`;
  const helpId = `${id}-help`;
  const markId = `${id}-default`;
  const defaultOption = setupDefaultOption(field.key, field.options);
  const atDefault = setupDefaultAtDefault(field, value, defaultOption);
  const stateLine = state && <span className={state.tone === "error" ? "account-field-error" : "muted account-save-state"} role="status">{state.text}
    {state.undo && <> · <button type="button" className="account-link" onClick={() => void state.undo?.()}>{copy.undo}</button></>}</span>;
  let control: ReactNode;
  if (field.multiple) {
    control = <div className="settings-default-control">
      <MultiSelect labelledBy={labelId} describedBy={helpId} options={field.options} value={Array.isArray(value) ? value : null} emptyText={copy.noneDefault} noneText={copy.noneChosen} chosenText={copy.countChosen} onChange={onSave} />
      <span className="settings-default-mark" aria-hidden="true" />
    </div>;
  } else {
    const saved = typeof value === "string" ? value : "";
    const single = shownSetupDefault(saved || null, defaultOption);
    // With an app default the select has no empty entry: choosing the default removes the key again.
    const choices = defaultOption !== null ? [...field.options] : [{ id: "", label: copy.noneDefault }, ...field.options];
    if (saved && !field.options.some((option) => option.id === saved)) choices.push({ id: saved, label: copy.assistantOther(saved) });
    const described = [helpId, atDefault && defaultOption !== null ? markId : ""].filter(Boolean).join(" ");
    control = <div className="settings-default-control">
      <select className="text-input" value={single} disabled={busy} aria-labelledby={labelId} aria-describedby={described} onChange={(event) => {
        const next = setupDefaultChoiceToSave(event.target.value, defaultOption);
        if (next === (saved || null)) return;
        onSave(next);
      }}>
        {choices.map((choice) => <option key={choice.id || "none"} value={choice.id}>{choice.label}</option>)}
      </select>
      {atDefault && defaultOption !== null
        ? <span id={markId} className="settings-default-mark">{copy.defaultMark}</span>
        : <span className="settings-default-mark" aria-hidden="true" />}
    </div>;
  }
  const help = <>
    {words.help}
    {atDefault && note && <span className="settings-default-note">{note}</span>}
    {stateLine && <> {stateLine}</>}
  </>;
  return <SettingRow label={label ?? words.label} help={help} labelId={labelId} helpId={helpId} control={<div className="settings-field">{control}</div>} />;
}

// ---------- Coding clients on this computer ----------

export interface ClientsOnComputer {
  /** The clients this edition offers, by id and name. */
  options: { id: string; label: string }[];
  /** The ids found by the last check, or undefined before one ran. */
  found?: string[];
  /** Looks again. Undefined where nothing can be checked (outside the desktop app). */
  detect?: () => Promise<void>;
}

/** Which clients the desktop app found on this computer, with Check again. */
export function ClientsOnComputerGroup({ options, found, detect }: ClientsOnComputer) {
  const [checking, setChecking] = useState(false);
  const check = async () => {
    if (!detect) return;
    setChecking(true);
    try { await detect(); } finally { setChecking(false); }
  };
  // The first visit looks once when no step has looked yet.
  useEffect(() => { if (found === undefined && detect) void check(); }, []);
  return <SettingsGroup title="On this computer">
    {[...options].sort((left, right) => Number(found?.includes(right.id) ?? false) - Number(found?.includes(left.id) ?? false)).map((option) => <SettingRow key={option.id} label={option.label}
      control={found === undefined ? <SettingsStatus label={detect ? (checking ? "Checking…" : "Not checked yet") : "Not checked yet"} tone="muted" /> : found.includes(option.id) ? <SettingsStatus label="Found" tone="pass" /> : <SettingsStatus label="Not found" tone="muted" />} />)}
    <SettingRow label="Check again" help={detect ? "Installed a client just now? Setup looks again without restarting. A portable copy or a client in another folder may not be found." : "The desktop app checks which clients this computer has."}
      control={<button type="button" className="button secondary" disabled={!detect || checking} aria-busy={checking || undefined} onClick={() => void check()}>{checking ? "Checking…" : "Check again"}</button>} />
  </SettingsGroup>;
}

// ---------- Privacy ----------

export interface PrivacySettingsProps {
  /** The usage report answer the Optional workflows step holds, undefined before it is answered there. */
  usage: boolean | undefined;
  onUsageChange: (value: boolean) => void;
  /** The fault report choice the wizard holds for the mod being set up or managed. */
  faults: boolean | undefined;
  onFaultsChange: (value: boolean) => void;
  /** The installed mod open in Manage, whose file holds its saved fault report choice. */
  faultsProjectRoot?: string;
}

/** The two lists of the improvement loop contract's paragraph (section 2), one item per line. */
export const USAGE_SENT_ITEMS = ["The kind of task, and whether it worked", "Which tool step failed, with its error code", "Counts such as retries", "Your system and agent type", "A random id you can reset", "Sometimes one generic sentence about a feature you missed, shown to you first"] as const;
export const USAGE_NEVER_ITEMS = ["Your prompts or conversations", "Your mod's files or names", "File paths", "Account names or keys"] as const;

export function PrivacySettings({ usage, onUsageChange, faults, onFaultsChange, faultsProjectRoot }: PrivacySettingsProps) {
  const desktop = isTauriRuntime();
  const [status, setStatus] = useState<UsageDataStatus>();
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string>();
  const [savedFaults, setSavedFaults] = useState<boolean>();
  useEffect(() => {
    if (!desktop) return;
    let active = true;
    void usageDataStatus().then((result) => { if (active && result.value) setStatus(result.value); });
    return () => { active = false; };
  }, [desktop]);
  useEffect(() => {
    if (!faultsProjectRoot || !desktop) return;
    let active = true;
    void projectFaultReportsStatus(faultsProjectRoot).then((current) => { if (active && current !== null) setSavedFaults(current); });
    return () => { active = false; };
  }, [faultsProjectRoot, desktop]);

  const saved = status?.share_usage_data;
  const usageOn = usage ?? saved === true;
  const setUsage = async (next: boolean) => {
    setMessage(undefined);
    if (!desktop) { onUsageChange(next); return; }
    setBusy(true);
    const result = await usageDataConsent(next);
    setBusy(false);
    if (!result.value) { setMessage(result.error ?? "The setting could not be saved."); return; }
    setStatus(result.value);
    // The Optional workflows step reads the same answer, so both show the same.
    onUsageChange(result.value.share_usage_data === true);
    setMessage(result.value.share_usage_data ? "Reports are on." : "Reports are off. Reports that were waiting were deleted.");
  };
  const usageLine = usageOn
    ? status ? `On. ${status.sent} reports sent, ${status.pending} waiting.` : "On."
    : usage === undefined && saved == null ? "Not chosen yet. Setup asks you before anything is sent." : "Off. Nothing is sent.";
  const pendingAnswer = usage !== undefined && typeof saved === "boolean" && usage !== saved;
  const toggleSent = async () => {
    if (sent !== undefined) { setSent(undefined); return; }
    const result = await usageDataSent();
    setSent(result.value ?? "");
    if (result.error) setMessage(result.error);
  };
  const resetId = async () => {
    setBusy(true);
    const result = await usageDataReset();
    setBusy(false);
    if (!result.value) { setMessage(result.error ?? "The id could not be reset."); return; }
    setMessage(result.value.old_deleted === false
      ? "You have a new id. The store did not confirm it deleted the reports of the old id. Try Reset id again later."
      : "You have a new id. Reports that were waiting were deleted, and the store deleted the reports of the old id.");
    const next = await usageDataStatus();
    if (next.value) setStatus(next.value);
  };
  const faultsOn = faults ?? savedFaults ?? true;
  const faultsChanged = faultsProjectRoot !== undefined && faults !== undefined && savedFaults !== undefined && faults !== savedFaults;

  return <>
    <SettingsGroup title="Usage reports">
      <SwitchRow label={USAGE_DATA_TITLE} help={<>Short anonymous reports about how the tools work, kept for 180 days. {usageLine}{pendingAnswer && " Your answer on the Optional workflows step is saved when you continue there."}</>} checked={usageOn} disabled={busy} onChange={(next) => void setUsage(next)} />
      <SettingRow stacked label="What is sent">
        <div className="settings-lists">
          <div><span className="settings-list-title">Sent</span><ul className="settings-list">{USAGE_SENT_ITEMS.map((item) => <li key={item}>{item}</li>)}</ul></div>
          <div><span className="settings-list-title">Never sent</span><ul className="settings-list settings-list-never">{USAGE_NEVER_ITEMS.map((item) => <li key={item}>{item}</li>)}</ul></div>
        </div>
      </SettingRow>
      <SettingRow label="Sent reports" help={<><code>{USAGE_SENT_FILE}</code> lists every report sent.</>}
        control={<button type="button" className="button secondary" disabled={!desktop} aria-expanded={sent !== undefined} onClick={() => void toggleSent()}>{sent !== undefined ? "Hide the sent-reports log" : "Open the sent-reports log"}</button>}>
        {sent !== undefined && (sent.trim() ? <pre className="usage-sent settings-log" aria-label="Reports sent">{sent}</pre> : <p className="muted">No report was sent yet.</p>)}
      </SettingRow>
      <SettingRow label="Report id" help="A new random id. Reports that wait are deleted, and the store deletes the reports of the old id."
        control={<button type="button" className="button secondary" disabled={!desktop || busy || !status?.install_id} onClick={() => void resetId()}>Reset id</button>} />
      {message && <p className="settings-message" role="status">{message}</p>}
    </SettingsGroup>
    <SettingsGroup title="Tool faults">
      <SwitchRow label={REPORT_TOOL_FAULTS_TITLE} help={<>{REPORT_TOOL_FAULTS_SENTENCE.replace("Untick to be asked first.", "Turn off to be asked first.")} {faultsProjectRoot ? "This is for the mod open in Manage; it is saved in the mod with the next change you apply." : "This is for the mod you set up next, and saved in that mod's settings."}</>}
        checked={faultsOn} onChange={onFaultsChange} note={faultsChanged ? <p className="settings-message" role="status">Saved in this mod when you apply this change.</p> : undefined} />
    </SettingsGroup>
  </>;
}

// ---------- Updates ----------

export interface UpdateSettingsProps {
  version: string;
  /** The newer version found, if any. */
  available?: string | null;
  installing: boolean;
  failed: boolean;
  /** Why Update now waits, while a step that writes files runs. */
  waitReason?: string;
  /** Looks for an update; undefined outside the desktop app. */
  onCheck?: () => Promise<"latest" | "available" | "error">;
  onInstall: () => void;
}

export function UpdateSettings({ version, available, installing, failed, waitReason, onCheck, onInstall }: UpdateSettingsProps) {
  const [check, setCheck] = useState<"idle" | "checking" | "latest" | "error">("idle");
  const run = async () => {
    if (!onCheck) return;
    setCheck("checking");
    const result = await onCheck();
    setCheck(result === "available" ? "idle" : result);
  };
  const line = installing
    ? `Installing version ${available}. The app restarts when it is done…`
    : failed ? "The update failed. The current version keeps working. Try again."
      : available ? `Version ${available} is available.${waitReason ? ` ${waitReason}` : ""}`
        : check === "checking" ? "Looking for a new version…"
          : check === "latest" ? "You have the newest version."
            : check === "error" ? "The update server could not be reached. Try again later."
              : onCheck ? "Updates are signed, and installing one restarts the app." : "The installed desktop app updates itself. This build does not.";
  return <>
    <SettingsGroup>
      <SettingRow label={`Version ${version}`} help={<span role="status">{line}</span>}
        control={available && !installing
          ? <button type="button" className="button primary" disabled={Boolean(waitReason)} onClick={onInstall}>{failed ? "Retry update" : "Update now"}</button>
          : <button type="button" className="button secondary" disabled={!onCheck || check === "checking" || installing} aria-busy={check === "checking" || undefined} onClick={() => void run()}>{check === "checking" ? "Checking…" : "Check for updates"}</button>} />
      <SettingRow label="What is new" help="The changes in each version, on GitHub."
        control={<ExternalButton href={COMMUNITY_LINKS.desktopDownload}>Release notes</ExternalButton>} />
    </SettingsGroup>
  </>;
}

// ---------- Advanced ----------

/** Copy diagnostics, and reset the account's defaults after a confirm. */
export function AdvancedSettings({ diagnostics }: { diagnostics?: ReactNode }) {
  return <>
    <SettingsGroup title="Troubleshooting">
      <SettingRow label="Diagnostics" help="A short report of this computer and the last run, to paste where you ask for help. It holds no keys or passwords." control={diagnostics ?? <span className="muted">Only in the desktop app.</span>} />
    </SettingsGroup>
    <SettingsGroup title="Reset">
      <ResetDefaultsRow />
    </SettingsGroup>
  </>;
}

/** Every Setup default except the assistant, which follows the Setup assistant section. */
export const RESETTABLE_DEFAULT_KEYS = SETUP_DEFAULT_KEYS.filter((key) => key !== ASSISTANT_PREFERENCE);

function ResetDefaultsRow() {
  const services = useMaybeAccountServices();
  if (!services) return <SettingRow label="Reset defaults for new mods" help="Defaults are kept in your account, and accounts are not available right now." />;
  return <ResetDefaultsSignedIn />;
}

function ResetDefaultsSignedIn() {
  const auth = useAuthState();
  const { sync } = useAccountServices();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  if (auth.status !== "signed-in") return <SettingRow label="Reset defaults for new mods" help="Nothing to reset: defaults are kept in your account, and you are not signed in." />;
  const reset = async () => {
    setBusy(true);
    const outcome = await sync.changePreferences({}, [...RESETTABLE_DEFAULT_KEYS]);
    setBusy(false);
    setConfirming(false);
    setMessage(typeof outcome === "string" ? outcome === "queued" ? "Defaults reset here. The change syncs when you are back online." : "Defaults reset. New mods start from Setup's own choices." : describeError(outcome));
  };
  return <SettingRow label="Reset defaults for new mods" help="Clears the clients, image generation, workflows, Git and other defaults in your account. Your projects and the setup assistant stay."
    control={!confirming && <button type="button" className="button secondary danger" onClick={() => { setMessage(undefined); setConfirming(true); }}>Reset defaults</button>}>
    {confirming && <div className="settings-confirm" role="alertdialog" aria-label="Reset defaults for new mods">
      <p>Reset every default for new mods? This cannot be undone.</p>
      <div className="button-row"><button type="button" className="button secondary danger" disabled={busy} onClick={() => void reset()}>{busy ? "Resetting…" : "Reset defaults"}</button><button type="button" className="button secondary" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button></div>
    </div>}
    {message && <p className="settings-message" role="status">{message}</p>}
  </SettingRow>;
}

// ---------- About ----------

function ExternalButton({ href, children }: { href: string; children: ReactNode }) {
  return <a className="button secondary" href={href} target="_blank" rel="noreferrer noopener" onClick={(event) => { event.preventDefault(); openInBrowser(href); }}>{children}<Icon name="external" /><span className="visually-hidden"> (opens in your browser)</span></a>;
}

export function AboutSettings({ version, icon, onOpenLicences }: { version: string; icon: string; onOpenLicences?: () => void }) {
  return <>
    <div className="settings-about">
      <img src={icon} width={56} height={56} alt="" aria-hidden="true" />
      <div><strong>HOI4 Agentic Setup</strong><span>{`Version ${version}`}</span><p>Prepares a Hearts of Iron IV mod so an AI coding agent can help you build it.</p></div>
    </div>
    <SettingsGroup title="Links">
      <SettingRow label="Website" help="Downloads, tutorials and the other HOI4 tools." control={<ExternalButton href={COMMUNITY_LINKS.website}>hoi4factory.app</ExternalButton>} />
      <SettingRow label="Setup guide" help="How each step works, and what to do when one stops." control={<ExternalButton href={COMMUNITY_LINKS.docs}>Open the guide</ExternalButton>} />
      <SettingRow label="Source code" help="The app is open source. Report a problem or follow the changes." control={<ExternalButton href={COMMUNITY_LINKS.github}>GitHub</ExternalButton>} />
      <SettingRow label="Community" help="Ask questions and share your mods." control={<ExternalButton href={DISCORD.url}>Discord</ExternalButton>} />
    </SettingsGroup>
    <SettingsGroup title="Licences">
      <SettingRow label="Licence" help="HOI4 Agentic Setup is released under the Apache License 2.0." control={<ExternalButton href={COMMUNITY_LINKS.licence}>Apache 2.0</ExternalButton>} />
      <SettingRow label="Third-party licences" help="The licences of the software that ships with the app."
        control={onOpenLicences ? <button type="button" className="button secondary" onClick={onOpenLicences}>Open</button> : <ExternalButton href={THIRD_PARTY_LICENSES_URL}>Open</ExternalButton>} />
    </SettingsGroup>
  </>;
}
