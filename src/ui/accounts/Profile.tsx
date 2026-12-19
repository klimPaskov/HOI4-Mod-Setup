// The Profile section of the account page, the same in the desktop app and the
// web edition: the avatar, the display name with an Edit control, the email
// address with its verified state, and the avatar colour as ten swatches plus
// Automatic. A problem shows at its own field. Offline, every change waits.

import { useEffect, useId, useRef, useState } from "react";
import type { Account, ApiError } from "../../accounts/client";
import { useAccountServices } from "./AccountsContext";
import { AccountMessage, TextField, describeError, useSubmit } from "./parts";
import { ACCOUNT_COPY } from "./copy";
import { ProfilePicture } from "./ProfilePicture";

/** The last change, which the page's Undo puts back. */
export interface ProfileChangeNote { label: string; undo: () => Promise<void> }
import { AVATAR_COLORS, AVATAR_COLOR_NAMES, AVATAR_SHADES, Avatar, derivedAvatarColor, displayNameOf, isAvatarColor } from "./avatar";
import type { AvatarColor } from "./avatar";

export const DISPLAY_NAME_MAX = 80;
type ColorChoice = AvatarColor | "auto";
type ProfileField = "display_name" | "avatar_color";

/** The server's words, or a plain line while the profile route is not live yet (404). */
function profileProblem(error: ApiError): string {
  return error.status === 404 ? ACCOUNT_COPY.account.profileUnavailable : describeError(error);
}

/** The field a refused value belongs to: the one the server names, else the one being changed. */
function fieldOf(error: ApiError, changed: ProfileField): ProfileField {
  return error.field === "display_name" || error.field === "avatar_color" ? error.field : changed;
}

export function Profile({ account, offline = false, onChanged }: { account: Account; offline?: boolean; onChanged?: (change: ProfileChangeNote) => void }) {
  const { controller } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<Partial<Record<ProfileField, string>>>({});
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState<ColorChoice | null>(null);
  const saving = useRef(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  const groupName = useId();
  const colorNoteId = useId();
  const wasEditing = useRef(false);
  const reasonId = useId();

  // Edit puts the focus in the name field, and leaving the editor puts it back on Edit.
  useEffect(() => {
    if (editing) { wasEditing.current = true; document.getElementById(inputId)?.focus(); }
    else if (wasEditing.current) { wasEditing.current = false; editButton.current?.focus(); }
  }, [editing, inputId]);

  const showError = (error: ApiError, changed: ProfileField) => setErrors({ [fieldOf(error, changed)]: profileProblem(error) });

  const startEdit = () => { setName(account.display_name ?? ""); setErrors({}); setNote(null); setEditing(true); };
  const saveName = useSubmit(async () => {
    setErrors({}); setNote(null);
    const value = name.trim();
    if (Array.from(value).length > DISPLAY_NAME_MAX) { setErrors({ display_name: copy.displayNameTooLong }); return; }
    const result = await controller.updateProfile({ display_name: value });
    if (result.ok) {
      setEditing(false); setNote(copy.nameSaved);
      const previous = account.display_name ?? "";
      onChanged?.({ label: copy.displayName, undo: async () => { const back = await controller.updateProfile({ display_name: previous }); if (back.ok) setNote(copy.nameSaved); } });
    }
    else showError(result.error, "display_name");
  });

  const chosen: ColorChoice = pending ?? (isAvatarColor(account.avatar_color) ? account.avatar_color : "auto");
  const automatic = derivedAvatarColor(account.id || account.email);
  const chooseColor = async (next: ColorChoice) => {
    if (saving.current || next === chosen) return;
    saving.current = true;
    setErrors({}); setNote(null); setPending(next);
    try {
      const result = await controller.updateProfile({ avatar_color: next === "auto" ? null : next });
      if (result.ok) {
        setNote(copy.colorSaved);
        const previous = isAvatarColor(account.avatar_color) ? account.avatar_color : null;
        onChanged?.({ label: copy.avatarColor, undo: async () => { const back = await controller.updateProfile({ avatar_color: previous }); if (back.ok) setNote(copy.colorSaved); } });
      } else showError(result.error, "avatar_color");
    } finally {
      // A refused colour goes back to the saved one.
      setPending(null);
      saving.current = false;
    }
  };

  const nameError = errors.display_name;
  const colorError = errors.avatar_color;
  return <section className="panel form-panel account-profile" aria-labelledby="account-profile">
    <h2 className="panel-title" id="account-profile" tabIndex={-1}>{copy.profile}</h2>
    <div className="account-profile-head">
      <Avatar account={account} color={chosen === "auto" ? automatic : chosen} />
      {editing
        ? <form className="account-form account-name-form" onSubmit={saveName.submit} noValidate>
          <TextField id={inputId} label={copy.displayName} autoComplete="nickname" value={name} onChange={setName} error={nameError} hint={copy.displayNameHint} />
          <div className="button-row account-name-actions">
            <button type="submit" className="button secondary" disabled={saveName.busy || offline} aria-describedby={offline ? reasonId : undefined}>{saveName.busy ? copy.savingName : copy.saveName}</button>
            <button type="button" className="button secondary" onClick={() => { setErrors({}); setEditing(false); }}>{copy.cancel}</button>
          </div>
        </form>
        : <div className="account-name">
          <span className="account-name-label">{copy.displayName}</span>
          <span className="account-name-row">
            <strong className="account-name-value">{displayNameOf(account)}</strong>
            <button ref={editButton} type="button" className="button secondary account-name-edit" aria-label={copy.editNameLabel} disabled={offline} aria-describedby={offline ? reasonId : undefined} onClick={startEdit}>{copy.editName}</button>
          </span>
          {nameError && <span className="account-field-error" role="alert">{nameError}</span>}
        </div>}
    </div>
    <ProfilePicture account={account} offline={offline} reasonId={reasonId} onSaved={(previous) => onChanged?.({ label: copy.picture, undo: async () => {
      // The picture before the change is read back at its version and sent again, or removed when there was none.
      const blob = previous != null ? await controller.client.getPicture(previous) : null;
      if (previous != null && !blob) return;
      await controller.setPicture(blob);
    } })} />
    <EmailLine account={account} offline={offline} reasonId={reasonId} />
    {note && <AccountMessage tone="success" heading={note} compact />}
    <fieldset className="account-colors" aria-describedby={colorNoteId} disabled={offline}>
      <legend className="field-label">{copy.avatarColor}</legend>
      <div className="account-swatches">
        <label className="account-swatch automatic">
          <input type="radio" name={groupName} value="auto" checked={chosen === "auto"} aria-label={copy.avatarAutomatic} onChange={() => void chooseColor("auto")} />
          <span className="account-swatch-dot" style={{ background: AVATAR_SHADES[automatic] }} aria-hidden="true" />
          <span className="account-swatch-text" aria-hidden="true">{copy.avatarAutomatic}</span>
        </label>
        {AVATAR_COLORS.map((color) => <label key={color} className="account-swatch" title={AVATAR_COLOR_NAMES[color]}>
          <input type="radio" name={groupName} value={color} checked={chosen === color} aria-label={AVATAR_COLOR_NAMES[color]} onChange={() => void chooseColor(color)} />
          <span className="account-swatch-dot" style={{ background: AVATAR_SHADES[color] }} aria-hidden="true" />
        </label>)}
      </div>
      <span id={colorNoteId} className={colorError ? "account-field-error" : "muted account-colors-hint"} role={colorError ? "alert" : undefined}>{colorError ?? copy.avatarAutomaticHint}</span>
    </fieldset>
    {offline && <p id={reasonId} className="muted account-reason">{copy.needsConnection}</p>}
  </section>;
}

export function formatDate(value: string | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

/** The email address with its verified state, the date the account was made, and, when not verified, Send the link again. */
function EmailLine({ account, offline, reasonId }: { account: Account; offline: boolean; reasonId: string }) {
  const { controller } = useAccountServices();
  const copy = ACCOUNT_COPY.account;
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const resend = useSubmit(async () => {
    setNote(null);
    const result = await controller.client.resendVerification();
    if (result.ok) {
      if (result.value.already_verified) { setNote({ tone: "success", text: copy.alreadyVerified }); await controller.refreshAccount(); }
      else setNote({ tone: "success", text: copy.resent });
      return;
    }
    await controller.noteError(result.error);
    // The server allows three emails in five minutes, so a 429 says how long to wait.
    setNote({ tone: "error", text: result.error.status === 429 ? copy.resendLimited : describeError(result.error) });
  });
  const since = formatDate(account.created_at);
  if (!account.email) return null;
  return <div className="account-email">
    <span className="account-name-label">{copy.email}</span>
    <span className="account-email-row"><span className="account-email-value" dir="ltr">{account.email}</span>
      <span className={account.email_verified ? "account-pill ok" : "account-pill warn"}>{account.email_verified ? copy.verified : copy.notVerified}</span></span>
    {since && <span className="muted account-since">{copy.memberSince(since)}</span>}
    {!account.email_verified && <div className="account-verify">
      <span>{copy.verifyNote}</span>
      <button type="button" className="button secondary" disabled={resend.busy || offline} aria-describedby={offline ? reasonId : undefined} onClick={() => void resend.submit()}>{resend.busy ? copy.resending : copy.resend}</button>
    </div>}
    {note && <AccountMessage tone={note.tone} heading={note.text} compact />}
  </div>;
}
