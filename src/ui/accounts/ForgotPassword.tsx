import { useEffect, useState } from "react";
import { useAccountServices } from "./AccountsContext";
import { AccountMessage, LinkButton, TextField, describeError, requiredError, useSubmit } from "./parts";
import { ACCOUNT_COPY } from "./copy";

export interface ForgotPasswordProps {
  /** Opens the reset screen where the person enters the code. */
  onHaveCode?: () => void;
  onBack?: () => void;
  /** An email the person already typed on another screen. */
  initialEmail?: string;
}

type Outcome = { kind: "none" } | { kind: "sent" } | { kind: "unavailable" } | { kind: "error"; message: string };

/** Seconds before the email can be sent again, so one press never sends a stream of emails. */
export const RESEND_SECONDS = 30;

export function ForgotPassword({ onHaveCode, onBack, initialEmail = "" }: ForgotPasswordProps) {
  const { controller } = useAccountServices();
  const [email, setEmail] = useState(initialEmail);
  const [touched, setTouched] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>({ kind: "none" });
  const [wait, setWait] = useState(0);
  const copy = ACCOUNT_COPY.forgot;
  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((left) => left - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);
  const { busy, submit } = useSubmit(async () => {
    setTouched(true);
    if (requiredError(email)) return;
    const result = await controller.client.requestPasswordReset(email.trim());
    if (result.ok) { setOutcome({ kind: "sent" }); setWait(RESEND_SECONDS); }
    // The server has no email service yet: say so, never claim an email went out.
    else if (result.error.kind === "mail_unavailable") setOutcome({ kind: "unavailable" });
    else setOutcome({ kind: "error", message: describeError(result.error) });
  });
  const sent = outcome.kind === "sent";
  // Once the email is sent, the screen is the sent state: what happened and the next step, no form to fill again.
  return <div className="account-screen">
    <h1>{sent ? copy.sentHeading : copy.title}</h1>
    <p className="muted">{sent ? copy.sentTo(email.trim()) : copy.supporting}</p>
    <form className="account-form" onSubmit={submit} noValidate>
      {!sent && <TextField label={ACCOUNT_COPY.email} type="email" autoComplete="email" value={email} onChange={setEmail} error={touched ? requiredError(email) : null} />}
      {outcome.kind === "unavailable" && <AccountMessage tone="warning" heading={copy.unavailable} compact />}
      {outcome.kind === "error" && <AccountMessage tone="error" heading={outcome.message} compact />}
      {/* After the email went out, entering its code is the next step, and sending again waits a little. */}
      {sent
        ? <div className="button-row account-stack">
          {onHaveCode && <button type="button" className="button primary" onClick={onHaveCode}>{copy.enterCode}</button>}
          <button type="submit" className="button secondary" disabled={busy || wait > 0} aria-busy={busy || undefined}>{busy ? copy.busy : wait > 0 ? copy.sendAgainIn(wait) : copy.sendAgain}</button>
        </div>
        : <div className="button-row"><button type="submit" className="button primary" disabled={busy} aria-busy={busy || undefined}>{busy ? copy.busy : copy.button}</button></div>}
    </form>
    <div className="account-links">
      {onHaveCode && !sent && outcome.kind !== "unavailable" && <LinkButton onClick={onHaveCode}>{copy.haveCode}</LinkButton>}
      {onBack && <LinkButton onClick={onBack}>{copy.back}</LinkButton>}
    </div>
  </div>;
}
