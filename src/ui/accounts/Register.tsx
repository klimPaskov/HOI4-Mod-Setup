import { useState } from "react";
import { useAccountServices } from "./AccountsContext";
import { AccountMessage, LinkButton, PasswordField, TextField, describeError, requiredError, useSubmit } from "./parts";
import { ACCOUNT_COPY } from "./copy";

export interface RegisterProps {
  /** Called when the account exists and the person is signed in. */
  onDone?: () => void;
  onSignIn?: () => void;
}

export function Register({ onDone, onSignIn }: RegisterProps) {
  const { controller } = useAccountServices();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [mailSent, setMailSent] = useState(false);
  const copy = ACCOUNT_COPY.register;
  const { busy, submit } = useSubmit(async () => {
    setTouched(true);
    setProblem(null);
    if (requiredError(email) || requiredError(password)) return;
    if ([...password].length < 10) { setProblem(copy.passwordShort); return; }
    const result = await controller.signUp(email.trim(), password);
    if (!result.ok) { setProblem(describeError(result.error)); return; }
    // A "check your mail" step only when a mail really went out.
    if (result.value.verificationEmailSent === true) setMailSent(true); else onDone?.();
  });
  if (mailSent) {
    return <div className="account-screen">
      <AccountMessage tone="success" heading={copy.checkMail}>{copy.checkMailBody}</AccountMessage>
      <div className="button-row"><button type="button" className="button primary" onClick={() => onDone?.()}>{copy.continue}</button></div>
    </div>;
  }
  return <div className="account-screen">
    <h1>{copy.title}</h1>
    <p className="muted">{copy.supporting}</p>
    <form className="account-form" onSubmit={submit} noValidate>
      <TextField label={ACCOUNT_COPY.email} type="email" autoComplete="email" value={email} onChange={setEmail} error={touched ? requiredError(email) : null} />
      <PasswordField label={ACCOUNT_COPY.password} autoComplete="new-password" value={password} onChange={setPassword} error={touched ? requiredError(password) : null} hint={copy.passwordRule} />
      {problem && <AccountMessage tone="error" heading={problem} />}
      <div className="button-row"><button type="submit" className="button primary" disabled={busy} aria-busy={busy || undefined}>{busy ? copy.busy : copy.button}</button></div>
    </form>
    {onSignIn && <div className="account-links"><LinkButton onClick={onSignIn}>{copy.toSignIn}</LinkButton></div>}
    <p className="muted">{ACCOUNT_COPY.optional}</p>
  </div>;
}
