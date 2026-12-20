import { useState } from "react";
import { useAccountServices } from "./AccountsContext";
import { AccountMessage, LinkButton, PasswordField, TextField, describeError, requiredError, useSubmit } from "./parts";
import { ACCOUNT_COPY } from "./copy";
import { SocialSignIn } from "./SocialSignIn";
import type { SocialAttemptFactory } from "../../accounts/social";

export interface RegisterProps {
  /** Called when the account exists and the person is signed in. */
  onDone?: () => void;
  onSignIn?: () => void;
  /** When the email already has an account: sign in, keeping the typed email. */
  onSignInWith?: (email: string) => void;
  /** When the email already has an account: reset its password, keeping the typed email. */
  onForgotPasswordWith?: (email: string) => void;
  /** Tests pass their own Discord, Google and GitHub attempt. */
  socialAttempt?: SocialAttemptFactory;
}

export function Register({ onDone, onSignIn, onSignInWith, onForgotPasswordWith, socialAttempt }: RegisterProps) {
  const { controller } = useAccountServices();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  // A problem with one field shows under that field, with a red border.
  const [emailProblem, setEmailProblem] = useState<string | null>(null);
  const [emailTaken, setEmailTaken] = useState(false);
  const [passwordProblem, setPasswordProblem] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [mailSent, setMailSent] = useState(false);
  const copy = ACCOUNT_COPY.register;
  const { busy, submit } = useSubmit(async () => {
    setTouched(true);
    setProblem(null);
    setEmailProblem(null);
    setPasswordProblem(null);
    setEmailTaken(false);
    if (requiredError(email) || requiredError(password)) return;
    if ([...password].length < 10) { setPasswordProblem(copy.passwordShort); return; }
    const result = await controller.signUp(email.trim(), password);
    if (!result.ok) {
      if (result.error.code === "email_taken" || result.error.code === "invalid_email") setEmailProblem(describeError(result.error));
      if (result.error.code === "email_taken") setEmailTaken(true);
      else if (result.error.code.startsWith("password") || result.error.code === "weak_password") setPasswordProblem(describeError(result.error));
      else setProblem(describeError(result.error));
      return;
    }
    // A "check your mail" step only when a mail really went out.
    if (result.value.verificationEmailSent === true) setMailSent(true); else onDone?.();
  });
  if (mailSent) {
    return <div className="account-screen">
      <h1>{copy.created}</h1>
      <p className="muted">{copy.createdSignedIn} {copy.checkMailBody}</p>
      <div className="button-row account-full"><button type="button" className="button primary" onClick={() => onDone?.()}>{copy.continue}</button></div>
    </div>;
  }
  return <div className="account-screen">
    <h1>{copy.title}</h1>
    <p className="muted">{copy.supporting}</p>
    <SocialSignIn onSignedIn={onDone} createAttempt={socialAttempt} />
    <form className="account-form" onSubmit={submit} noValidate>
      <TextField label={ACCOUNT_COPY.email} type="email" autoComplete="email" value={email} onChange={setEmail} error={emailProblem ?? (touched ? requiredError(email) : null)} />
      <PasswordField label={ACCOUNT_COPY.password} autoComplete="new-password" value={password} onChange={setPassword} error={passwordProblem ?? (touched ? requiredError(password) : null)} hint={copy.passwordRule} />
      {problem && <AccountMessage tone="error" heading={problem} compact />}
      <div className="button-row"><button type="submit" className="button primary" disabled={busy} aria-busy={busy || undefined}>{busy ? copy.busy : copy.button}</button></div>
    </form>
    {/* The email already has an account: the way on is signing in with it, or resetting its password. */}
    {emailTaken && (onSignInWith || onForgotPasswordWith)
      ? <div className="account-links">
        {onSignInWith && <LinkButton onClick={() => onSignInWith(email.trim())}>{copy.signInInstead}</LinkButton>}
        {onForgotPasswordWith && <LinkButton onClick={() => onForgotPasswordWith(email.trim())}>{ACCOUNT_COPY.signIn.forgot}</LinkButton>}
      </div>
      : onSignIn && <div className="account-links"><LinkButton onClick={onSignIn}>{copy.toSignIn}</LinkButton></div>}
    <p className="muted">{ACCOUNT_COPY.optional}</p>
  </div>;
}
