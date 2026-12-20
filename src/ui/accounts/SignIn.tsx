import { useState } from "react";
import { useAccountServices } from "./AccountsContext";
import { AccountMessage, LinkButton, PasswordField, TextField, describeError, requiredError, useSubmit } from "./parts";
import { ACCOUNT_COPY } from "./copy";
import { SocialSignIn } from "./SocialSignIn";
import type { SocialAttemptFactory } from "../../accounts/social";

export interface SignInProps {
  onSignedIn?: () => void;
  onRegister?: () => void;
  onForgotPassword?: () => void;
  /** An email the person already typed on another screen. */
  initialEmail?: string;
  /** Tests pass their own Discord, Google and GitHub attempt. */
  socialAttempt?: SocialAttemptFactory;
}

export function SignIn({ onSignedIn, onRegister, onForgotPassword, initialEmail = "", socialAttempt }: SignInProps) {
  const { controller } = useAccountServices();
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const copy = ACCOUNT_COPY.signIn;
  const { busy, submit } = useSubmit(async () => {
    setTouched(true);
    setProblem(null);
    if (requiredError(email) || requiredError(password)) return;
    const result = await controller.signIn(email.trim(), password);
    if (result.ok) onSignedIn?.(); else setProblem(describeError(result.error));
  });
  return <div className="account-screen">
    <h1>{copy.title}</h1>
    <p className="muted">{copy.supporting}</p>
    <SocialSignIn onSignedIn={onSignedIn} createAttempt={socialAttempt} />
    <form className="account-form" onSubmit={submit} noValidate>
      <TextField label={ACCOUNT_COPY.email} type="email" autoComplete="email" value={email} onChange={setEmail} error={touched ? requiredError(email) : null} />
      <PasswordField label={ACCOUNT_COPY.password} autoComplete="current-password" value={password} onChange={setPassword} error={touched ? requiredError(password) : null} />
      {problem && <AccountMessage tone="error" heading={problem} compact />}
      <div className="button-row"><button type="submit" className="button primary" disabled={busy} aria-busy={busy || undefined}>{busy ? copy.busy : copy.button}</button></div>
    </form>
    <div className="account-links">
      {onForgotPassword && <LinkButton onClick={onForgotPassword}>{copy.forgot}</LinkButton>}
      {onRegister && <LinkButton onClick={onRegister}>{copy.toRegister}</LinkButton>}
    </div>
    <p className="muted">{ACCOUNT_COPY.optional}</p>
  </div>;
}
