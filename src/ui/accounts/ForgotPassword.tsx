import { useState } from "react";
import { useAccountServices } from "./AccountsContext";
import { AccountMessage, LinkButton, TextField, describeError, requiredError, useSubmit } from "./parts";
import { ACCOUNT_COPY } from "./copy";

export interface ForgotPasswordProps {
  /** Opens the reset screen where the person pastes the code. */
  onHaveCode?: () => void;
  onBack?: () => void;
}

type Outcome = { kind: "none" } | { kind: "sent" } | { kind: "unavailable" } | { kind: "error"; message: string };

export function ForgotPassword({ onHaveCode, onBack }: ForgotPasswordProps) {
  const { controller } = useAccountServices();
  const [email, setEmail] = useState("");
  const [touched, setTouched] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>({ kind: "none" });
  const copy = ACCOUNT_COPY.forgot;
  const { busy, submit } = useSubmit(async () => {
    setTouched(true);
    setOutcome({ kind: "none" });
    if (requiredError(email)) return;
    const result = await controller.client.requestPasswordReset(email.trim());
    if (result.ok) setOutcome({ kind: "sent" });
    // The server has no mail service yet: say so, never claim a mail went out.
    else if (result.error.kind === "mail_unavailable") setOutcome({ kind: "unavailable" });
    else setOutcome({ kind: "error", message: describeError(result.error) });
  });
  return <div className="account-screen">
    <h1>{copy.title}</h1>
    <p className="muted">{copy.supporting}</p>
    <form className="account-form" onSubmit={submit} noValidate>
      <TextField label={ACCOUNT_COPY.email} type="email" autoComplete="email" value={email} onChange={setEmail} error={touched ? requiredError(email) : null} />
      {outcome.kind === "sent" && <AccountMessage tone="success" heading={copy.sentHeading}>{copy.sent}</AccountMessage>}
      {outcome.kind === "unavailable" && <AccountMessage tone="warning" heading={copy.unavailable} />}
      {outcome.kind === "error" && <AccountMessage tone="error" heading={outcome.message} />}
      <div className="button-row"><button type="submit" className="button primary" disabled={busy} aria-busy={busy || undefined}>{busy ? copy.busy : copy.button}</button></div>
    </form>
    <div className="account-links">
      {onHaveCode && outcome.kind !== "unavailable" && <LinkButton onClick={onHaveCode}>{copy.haveCode}</LinkButton>}
      {onBack && <LinkButton onClick={onBack}>{copy.back}</LinkButton>}
    </div>
  </div>;
}
