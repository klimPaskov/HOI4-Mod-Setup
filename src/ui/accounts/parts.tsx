// Small pieces the account screens share. The message markup matches the
// shared Banner (same class names), so it looks the same once that is mounted.

import { useId, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { ApiError } from "../../accounts/client";
import { ACCOUNT_COPY } from "./copy";
import "./accounts.css";

export type MessageTone = "info" | "success" | "warning" | "error";

export function AccountMessage({ tone, heading, children }: { tone: MessageTone; heading: string; children?: ReactNode }) {
  const id = useId();
  const role = tone === "error" || tone === "warning" ? "alert" : "status";
  return <section className={`banner banner-${tone}`} role={role} aria-labelledby={id}>
    <div className="banner-copy">
      <h2 className="banner-heading" id={id}>{heading}</h2>
      {children && <div className="banner-body">{children}</div>}
    </div>
  </section>;
}

export function describeError(error: ApiError): string {
  if (error.code === "not_configured") return ACCOUNT_COPY.errors.notConfigured;
  return error.message || ACCOUNT_COPY.errors.generic;
}

export function TextField({ label, value, onChange, type = "text", autoComplete, error, hint, name, disabled }: {
  label: string; value: string; onChange: (value: string) => void; type?: "text" | "email" | "password";
  autoComplete?: string; error?: string | null; hint?: string; name?: string; disabled?: boolean;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  return <div className="field">
    <label className="field-label" htmlFor={id}>{label}</label>
    <input id={id} name={name} className="text-input" type={type} value={value} autoComplete={autoComplete} disabled={disabled}
      aria-invalid={error ? true : undefined} aria-describedby={error || hint ? noteId : undefined}
      onChange={(event) => onChange(event.target.value)} />
    {(error || hint) && <span id={noteId} className={error ? "account-field-error" : "muted"}>{error ?? hint}</span>}
  </div>;
}

/** A password field with its own "Show password" checkbox. */
export function PasswordField({ label, value, onChange, autoComplete, error }: {
  label: string; value: string; onChange: (value: string) => void; autoComplete: "current-password" | "new-password"; error?: string | null;
}) {
  const [shown, setShown] = useState(false);
  const checkId = useId();
  return <>
    <TextField label={label} value={value} onChange={onChange} type={shown ? "text" : "password"} autoComplete={autoComplete} error={error} />
    <label className="muted" htmlFor={checkId}><input id={checkId} type="checkbox" checked={shown} onChange={(event) => setShown(event.target.checked)} /> {ACCOUNT_COPY.showPassword}</label>
  </>;
}

export function LinkButton({ onClick, children }: { onClick?: () => void; children: ReactNode }) {
  return <button type="button" className="account-link" onClick={onClick}>{children}</button>;
}

/** Submits once at a time and keeps the error where the person is looking. */
export function useSubmit(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy) return;
    setBusy(true);
    try { await action(); } finally { setBusy(false); }
  };
  return { busy, submit };
}

export function requiredError(value: string): string | null {
  return value.trim() ? null : ACCOUNT_COPY.errors.required;
}
