// The profile card on the account page, the same in the desktop app and the web
// edition: the avatar, the display name with an Edit control, and the avatar
// colour as ten swatches plus Automatic. A problem shows at its own field.

import { useEffect, useId, useRef, useState } from "react";
import type { Account, ApiError } from "../../accounts/client";
import { useAccountServices } from "./AccountsContext";
import { AccountMessage, TextField, describeError, useSubmit } from "./parts";
import { ACCOUNT_COPY } from "./copy";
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

export function Profile({ account }: { account: Account }) {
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
    if (result.ok) { setEditing(false); setNote(copy.nameSaved); }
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
      if (result.ok) setNote(copy.colorSaved); else showError(result.error, "avatar_color");
    } finally {
      // A refused colour goes back to the saved one.
      setPending(null);
      saving.current = false;
    }
  };

  const nameError = errors.display_name;
  const colorError = errors.avatar_color;
  return <section className="panel form-panel account-profile" aria-labelledby="account-profile">
    <h2 className="panel-title" id="account-profile">{copy.profile}</h2>
    <div className="account-profile-head">
      <Avatar account={account} color={chosen === "auto" ? automatic : chosen} />
      {editing
        ? <form className="account-form account-name-form" onSubmit={saveName.submit} noValidate>
          <TextField id={inputId} label={copy.displayName} autoComplete="nickname" value={name} onChange={setName} error={nameError} hint={copy.displayNameHint} />
          <div className="button-row account-name-actions">
            <button type="submit" className="button secondary" disabled={saveName.busy}>{saveName.busy ? copy.savingName : copy.saveName}</button>
            <button type="button" className="button secondary" onClick={() => { setErrors({}); setEditing(false); }}>{copy.cancel}</button>
          </div>
        </form>
        : <div className="account-name">
          <span className="account-name-label">{copy.displayName}</span>
          <span className="account-name-row">
            <strong className="account-name-value">{displayNameOf(account)}</strong>
            <button ref={editButton} type="button" className="button secondary account-name-edit" aria-label={copy.editNameLabel} onClick={startEdit}>{copy.editName}</button>
          </span>
          {nameError && <span className="account-field-error" role="alert">{nameError}</span>}
        </div>}
    </div>
    {note && <AccountMessage tone="success" heading={note} compact />}
    <fieldset className="account-colors" aria-describedby={colorNoteId}>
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
  </section>;
}
