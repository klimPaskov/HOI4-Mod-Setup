import { useState } from "react";
import { useAccountServices } from "./AccountsContext";
import { AccountMessage, LinkButton, PasswordField, TextField, describeError, requiredError, useSubmit } from "./parts";
import { ACCOUNT_COPY } from "./copy";

export interface ResetPasswordProps {
  /** The code from the email link, when the app was opened from it. Then the code field stays hidden. */
  initialToken?: string;
  onDone?: () => void;
}

export function ResetPassword({ initialToken = "", onDone }: ResetPasswordProps) {
  const { controller } = useAccountServices();
  // Opened from the link in the email: the code is already here, so the person only chooses a password.
  const fromLink = initialToken.trim() !== "";
  const [token, setToken] = useState(initialToken);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [touched, setTouched] = useState(false);
  const [passwordProblem, setPasswordProblem] = useState<string | null>(null);
  const [confirmProblem, setConfirmProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const copy = ACCOUNT_COPY.reset;
  const { busy, submit } = useSubmit(async () => {
    setTouched(true);
    setProblem(null);
    setPasswordProblem(null);
    setConfirmProblem(null);
    if (requiredError(token) || requiredError(password) || requiredError(confirm)) return;
    if ([...password].length < 10) { setPasswordProblem(ACCOUNT_COPY.register.passwordShort); return; }
    if (password !== confirm) { setConfirmProblem(copy.mismatch); return; }
    const result = await controller.client.confirmPasswordReset(token.trim(), password);
    if (result.ok) setFinished(true); else setProblem(describeError(result.error));
  });
  if (finished) {
    return <div className="account-screen">
      <h1>{copy.doneTitle}</h1>
      <p className="muted">{copy.done}</p>
      <div className="button-row account-full"><button type="button" className="button primary" onClick={() => onDone?.()}>{copy.toSignIn}</button></div>
    </div>;
  }
  return <div className="account-screen">
    <h1>{copy.title}</h1>
    <p className="muted">{fromLink ? copy.supportingFromLink : copy.supporting}</p>
    <form className="account-form" onSubmit={submit} noValidate>
      {!fromLink && <TextField label={copy.token} value={token} onChange={setToken} autoComplete="one-time-code" error={touched ? requiredError(token) : null} />}
      <PasswordField label={ACCOUNT_COPY.newPassword} name={ACCOUNT_COPY.newPasswordName} autoComplete="new-password" value={password} onChange={setPassword} hint={ACCOUNT_COPY.register.passwordRule}
        error={passwordProblem ?? (touched ? requiredError(password) : null)} />
      <PasswordField label={ACCOUNT_COPY.confirmPassword} name={ACCOUNT_COPY.confirmPasswordName} autoComplete="new-password" value={confirm} onChange={setConfirm}
        error={confirmProblem ?? (touched ? requiredError(confirm) : null)} />
      {problem && <AccountMessage tone="error" heading={problem} compact />}
      <div className="button-row"><button type="submit" className="button primary" disabled={busy} aria-busy={busy || undefined}>{busy ? copy.busy : copy.button}</button></div>
    </form>
    {onDone && <div className="account-links"><LinkButton onClick={onDone}>{copy.toSignIn}</LinkButton></div>}
  </div>;
}
