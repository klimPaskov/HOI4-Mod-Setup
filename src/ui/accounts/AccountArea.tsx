// The quiet way into accounts: an "Account" entry in the rail footer that
// opens one dialog holding every account screen. Signed-out use of the app
// is unchanged, and nothing asks anyone to sign in.

import { useEffect, useRef, useState } from "react";
import type { ProjectDraft } from "../../accounts/client";
import { useAccountServices, useAuthState, useMaybeAccountServices } from "./AccountsContext";
import { SignIn } from "./SignIn";
import { Register } from "./Register";
import { ForgotPassword } from "./ForgotPassword";
import { ResetPassword } from "./ResetPassword";
import { Account } from "./Account";
import type { AssistantOption } from "./Account";
import type { ReactNode } from "react";
import type { SetupDefaultField } from "../../accounts/setupDefaults";
import { SyncStatusLine } from "./SyncStatusLine";
import { SyncConflicts } from "./SyncConflicts";
import { LinkButton } from "./parts";
import { ACCOUNT_COPY } from "./copy";
import type { Edition } from "./device";
import { Avatar, displayNameOf } from "./avatar";
import "./accounts.css";
import { keepFocusInside } from "../focus";

export type AccountView = "sign-in" | "register" | "forgot" | "reset" | "account" | "conflicts";

export interface AccountAreaProps {
  /** The first screen; the default follows the sign-in state. */
  initialView?: AccountView;
  /** The token from a password-reset mail link, filled in on the Reset password screen. */
  resetToken?: string;
  /** Saves the data export. The desktop app passes its save dialog; the web downloads. */
  saveExport?: (fileName: string, json: string) => unknown;
  /** The drafts and preferences on this device, adopted into the account right after sign-in. */
  localData?: () => { drafts: ProjectDraft[]; preferences?: Record<string, unknown> };
  /** The desktop app offers the server address on sign-in and register; the web edition, served by that server, never does. */
  edition?: Edition;
  /** The setup assistants this edition offers, for the synced Setup assistant setting. */
  assistantOptions?: AssistantOption[];
  /** The desktop app opens its Manage area, where usage sharing and fault reports are set. */
  onOpenManage?: () => void;
  /** Continues a synced project on this computer (the Account window's project list). */
  onContinueProject?: (project: ProjectDraft) => void | Promise<void>;
  /** The Setup defaults this edition's install flow reads. */
  setupDefaults?: SetupDefaultField[];
  /** Desktop only: this computer's settings and the open mod's settings, as the host renders them. */
  thisComputer?: ReactNode;
  thisMod?: ReactNode;
  /** Desktop only: opens the app's Settings at the account server address. */
  onServerSettings?: () => void;
}

/** Every account screen in one place, switched by the links inside them. Needs an AccountsProvider above it. */
export function AccountArea({ initialView, resetToken, saveExport, localData, edition = "web", assistantOptions, onOpenManage, onContinueProject, setupDefaults, thisComputer, thisMod, onServerSettings }: AccountAreaProps) {
  const services = useAccountServices();
  const auth = useAuthState();
  const signedIn = auth.status === "signed-in";
  const [view, setView] = useState<AccountView>(initialView ?? (signedIn ? "account" : "sign-in"));
  // An email typed on one screen carries to the next (Register to Sign in or Forgot password).
  const [email, setEmail] = useState("");
  const goWithEmail = (next: AccountView) => (typed: string) => { setEmail(typed); setView(next); };
  const area = useRef<HTMLDivElement>(null);
  const shownView = useRef(view);
  // A new screen in the dialog puts the focus on its first field, as the dialog did when it opened.
  useEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    // The first field when the screen has one (querySelector takes the first in page order, which is the heading), else the heading.
    (area.current?.querySelector<HTMLElement>("input:not([type=checkbox])") ?? area.current?.querySelector<HTMLElement>("h1"))?.focus();
  }, [view]);
  const afterSignIn = async () => {
    const local = localData?.();
    if (local) await services.sync.adoptLocal(local.drafts, local.preferences);
    void services.sync.sync();
    setView("account");
  };
  return <div className="account-area" ref={area}>
    {view === "sign-in" && <SignIn initialEmail={email} onSignedIn={() => void afterSignIn()} onRegister={() => setView("register")} onForgotPassword={() => setView("forgot")} />}
    {view === "register" && <Register onDone={() => void afterSignIn()} onSignIn={() => setView("sign-in")} onSignInWith={goWithEmail("sign-in")} onForgotPasswordWith={goWithEmail("forgot")} />}
    {view === "forgot" && <ForgotPassword initialEmail={email} onHaveCode={() => setView("reset")} onBack={() => setView("sign-in")} />}
    {view === "reset" && <ResetPassword initialToken={resetToken} onDone={() => setView("sign-in")} />}
    {view === "account" && (signedIn ? <Account saveExport={saveExport} edition={edition} assistantOptions={assistantOptions} setupDefaults={setupDefaults} thisComputer={thisComputer} thisMod={thisMod} onOpenManage={onOpenManage} onContinueProject={onContinueProject} status={<SyncStatusLine onReview={() => setView("conflicts")} />} onSignedOut={() => setView("sign-in")} /> : <SignIn onSignedIn={() => void afterSignIn()} onRegister={() => setView("register")} onForgotPassword={() => setView("forgot")} />)}
    {view === "conflicts" && <SyncConflicts edition={edition} footer={<div className="account-links"><LinkButton onClick={() => setView("account")}>{ACCOUNT_COPY.sync.back}</LinkButton></div>} />}
    {/* The account server address lives in Settings; where a person signs in or registers, one small link leads there. */}
    {edition === "desktop" && onServerSettings && (view === "sign-in" || view === "register" || (view === "account" && !signedIn)) && !signedIn && <div className="account-links account-server-link"><LinkButton onClick={onServerSettings}>{ACCOUNT_COPY.account.serverSettings}</LinkButton></div>}
  </div>;
}

/**
 * The rail footer entry: "Account" when signed out, the avatar and the display
 * name when signed in, and the sync line's conflict state as a quiet mark. It opens the
 * account dialog; Escape or Close returns to the same screen.
 */
export function AccountEntry(props: AccountAreaProps & { className?: string; startOpen?: boolean; openRequest?: number }) {
  const services = useMaybeAccountServices();
  if (!services) return null;
  return <AccountEntryInner {...props} />;
}

function AccountEntryInner({ className, startOpen = false, openRequest = 0, onOpenManage, ...area }: AccountAreaProps & { className?: string; startOpen?: boolean; openRequest?: number }) {
  const auth = useAuthState();
  const { sync } = useAccountServices();
  // startOpen: the page was opened from a link (the web edition's password reset or ?signin=1).
  const [open, setOpen] = useState(startOpen);
  // openRequest: another part of the page (the website's Sign in link) asks for the dialog; each new number opens it.
  useEffect(() => { if (openRequest > 0) setOpen(true); }, [openRequest]);
  const dialog = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (!open) return;
    // Opening the dialog syncs, so the devices list and the sync line are current.
    if (auth.status === "signed-in") void sync.sync();
    // The first field takes the focus (on Sign in the email address, below the Discord, Google and GitHub buttons), else the first button, else the dialog itself.
    const first = dialog.current?.querySelector<HTMLElement>(".account-area input:not([type=checkbox])") ?? dialog.current?.querySelector<HTMLElement>(".account-area button");
    (first ?? dialog.current)?.focus();
    // One press closes one window: the chat on top, or an open list, takes the key first.
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented) setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  // Focus goes back to the entry only when the dialog closes, never on the first render.
  useEffect(() => {
    if (open) wasOpen.current = true;
    else if (wasOpen.current) { wasOpen.current = false; opener.current?.focus({ preventScroll: true }); }
  }, [open]);
  // Signed in, the entry names the account as every other place does: its display name, and the email address on hover.
  const signedIn = auth.status === "signed-in" && auth.account.email ? auth.account : null;
  const label = signedIn ? displayNameOf(signedIn) || "Account" : "Account";
  return <>
    <button ref={opener} type="button" className={["rail-link", "account-entry", className].filter(Boolean).join(" ")} aria-haspopup="dialog" title={signedIn ? signedIn.email : undefined} onClick={() => setOpen(true)}>
      {/* Signed in, the rail shows the same avatar as the account page. */}
      {signedIn
        ? <Avatar account={signedIn} size="small" />
        : <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 20c1.5-3.5 4.4-5 8-5s6.5 1.5 8 5" /></svg>}
      <span>{label}</span>
    </button>
    {open && <div className="account-dialog-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <div ref={dialog} className="account-dialog" role="dialog" aria-modal="true" aria-label="Account" tabIndex={-1} onKeyDown={keepFocusInside}>
        <div className="account-dialog-head"><span className="section-label">Account</span><button type="button" className="account-dialog-close" aria-label="Close" onClick={() => setOpen(false)}><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg></button></div>
        {/* The first screen follows the sign-in state, so it waits until that is known (a page opened at ?signin=1 opens before it is). */}
        {auth.status === "loading" ? <p className="muted account-loading" role="status">Checking your account…</p> : <AccountArea {...area} onContinueProject={area.onContinueProject ? (project) => { setOpen(false); return area.onContinueProject?.(project); } : undefined} onOpenManage={onOpenManage ? () => { setOpen(false); onOpenManage(); } : undefined} onServerSettings={area.onServerSettings ? () => { setOpen(false); area.onServerSettings?.(); } : undefined} />}
      </div>
    </div>}
  </>;
}
