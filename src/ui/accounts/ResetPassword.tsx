import { useState } from "react";
import { useAccountServices } from "./AccountsContext";
import { AccountMessage, LinkButton, PasswordField, TextField, describeError, requiredError, useSubmit } from "./parts";
import { ACCOUNT_COPY } from "./copy";

export interface ResetPasswordProps {
  /** The code from the mail link, when the app was opened from it. The person can also paste it. */
  initialToken?: string;
  onDone?: () => void;
}

export function ResetPassword({ initialToken = "", onDone }: ResetPasswordProps) {
  const { controller } = useAccountServices();
  const [token, setToken] = useState(initialToken);
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const copy = ACCOUNT_COPY.reset;
  const { busy, submit } = useSubmit(async () => {
    setTouched(true);
    setProblem(null);
    if (requiredError(token) || requiredError(password)) return;
    const result = await controller.client.confirmPasswordReset(token.trim(), password);
    if (result.ok) setFinished(true); else setProblem(describeError(result.error));
  });
  if (finished) {
    return <div className="account-screen">
      <AccountMessage tone="success" heading={copy.done} />
      <div className="button-row"><button type="button" className="button primary" onClick={() => onDone?.()}>{copy.toSignIn}</button></div>
    </div>;
  }
  return <div className="account-screen">
    <h1>{copy.title}</h1>
    <p className="muted">{copy.supporting}</p>
    <form className="account-form" onSubmit={submit} noValidate>
      <TextField label={copy.token} value={token} onChange={setToken} autoComplete="off" error={touched ? requiredError(token) : null} />
      <PasswordField label={ACCOUNT_COPY.newPassword} autoComplete="new-password" value={password} onChange={setPassword} error={touched ? requiredError(password) : null} />
      {problem && <AccountMessage tone="error" heading={problem} />}
      <div className="button-row"><button type="submit" className="button primary" disabled={busy} aria-busy={busy || undefined}>{busy ? copy.busy : copy.button}</button></div>
    </form>
    {onDone && <div className="account-links"><LinkButton onClick={onDone}>{copy.toSignIn}</LinkButton></div>}
  </div>;
}
