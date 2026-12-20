import { useEffect, useRef, useState } from "react";
import { cancelProviderAccountLogin, logoutProviderAccount, openProviderAccountLink, readAiAccountResult, readPendingProviderAccount, readProviderAccountProgress, startProviderAccountLogin, waitForProviderAccountLogin } from "./lib/tauri";
import type { AiAccountStatus, ProviderLoginProgress, WizardState } from "./types";

/** How long the card waits, once the provider program has started, for the
 * browser to open or a sign-in link to appear before it reports the attempt
 * as stuck. */
export const SIGN_IN_LINK_TIMEOUT_MS = 10_000;
/** How long the helper may take to open its window and check the provider
 * program before it has started it. */
export const SIGN_IN_PREPARE_TIMEOUT_MS = 60_000;
const PROGRESS_POLL_MS = 1_000;

export function AccountProviderAccess({ state, update, desktop, onUseApi }: {
  state: WizardState;
  update: (patch: Partial<WizardState>) => void;
  desktop: boolean;
  onUseApi: () => void;
}) {
  const provider = state.aiProvider;
  const label = provider === "gemini_account" ? "Gemini" : "Grok";
  const [action, setAction] = useState<"login" | "check" | "logout" | null>(null);
  const [windowAction, setWindowAction] = useState<"login" | "logout" | null>(null);
  const [progress, setProgress] = useState<ProviderLoginProgress | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [linkNote, setLinkNote] = useState<string | null>(null);
  const generation = useRef(0);
  const attemptId = useRef<string | null>(null);
  const pendingMode = state.aiAccount?.auth_mode === "provider_login_pending" ? "login"
    : state.aiAccount?.auth_mode === "provider_logout_pending" ? "logout" : null;
  useEffect(() => () => {
    generation.current += 1;
    if (attemptId.current) void cancelProviderAccountLogin(provider, attemptId.current);
  }, [provider]);
  useEffect(() => {
    if (!pendingMode || attemptId.current) return;
    let active = true;
    void readPendingProviderAccount(provider).then((result) => {
      if (!active) return;
      if (result.value) { attemptId.current = result.value; setWindowAction(pendingMode); }
      else if (result.error) update({ transactionError: result.error });
    });
    return () => { active = false; };
  }, [provider, pendingMode]);

  // Follow the sign-in helper: its link, whether the browser opened, and
  // every failure. The card never waits silently on a helper that is stuck.
  useEffect(() => {
    const attempt = attemptId.current;
    if (windowAction !== "login" || !attempt) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const result = await readProviderAccountProgress(provider, attempt);
      if (!active || attemptId.current !== attempt) return;
      if (result.value) {
        const next = result.value;
        setProgress(next);
        if (next.phase === "failed") {
          setFailure(next.message ?? `${label} sign-in stopped.`);
          return;
        }
        if (next.phase === "completed") {
          attemptId.current = null;
          setWindowAction(null);
          void run("check");
          return;
        }
      } else if (result.error) {
        setFailure(result.error);
        return;
      }
      timer = setTimeout(() => void poll(), PROGRESS_POLL_MS);
    };
    void poll();
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [windowAction, provider]);

  // Each phase has its own time limit, counted from when it began, so a slow
  // but moving helper is never reported as stuck.
  const phase = progress?.phase ?? "starting";
  useEffect(() => {
    if (windowAction !== "login") return;
    setTimedOut(false);
    const preparing = phase === "starting" || phase === "console_open";
    const deadline = setTimeout(() => setTimedOut(true), preparing ? SIGN_IN_PREPARE_TIMEOUT_MS : SIGN_IN_LINK_TIMEOUT_MS);
    return () => clearTimeout(deadline);
  }, [windowAction, phase]);

  const resetProgress = () => { setProgress(null); setTimedOut(false); setFailure(null); setLinkNote(null); };

  const run = async (next: "login" | "check" | "logout") => {
    if (action) return;
    const request = ++generation.current;
    setAction(next);
    if (next !== "check") resetProgress();
    update({ transactionError: undefined });
    try {
      let result;
      if (next === "check") {
        result = await readAiAccountResult(provider, state.aiModel, state.aiReasoningEffort, "");
      } else {
        const reserved = await (next === "login" ? startProviderAccountLogin(provider) : logoutProviderAccount(provider));
        if (request !== generation.current) {
          if (reserved.value) void cancelProviderAccountLogin(provider, reserved.value);
          return;
        }
        if (!reserved.value) {
          update({ transactionError: reserved.error ?? "The sign-in window could not be prepared." });
          return;
        }
        attemptId.current = reserved.value;
        result = await waitForProviderAccountLogin(provider, reserved.value);
      }
      if (request !== generation.current) return;
      const account = result.value as AiAccountStatus | null | undefined;
      update({ aiAccount: account ?? null, transactionError: result.error,
        codexAnalysis: undefined, codexAnalysisRecord: undefined, maintenanceCodexAnalysisRecord: undefined });
      if (account) {
        const pending = account.auth_mode === "provider_login_pending" ? "login"
          : account.auth_mode === "provider_logout_pending" ? "logout" : null;
        setWindowAction(pending);
        if (!pending) attemptId.current = null;
      } else if (next !== "check") {
        // The attempt failed before its window opened: say so on the card.
        attemptId.current = null;
        setWindowAction(null);
        setFailure(result.error ?? `${label} sign-in could not be prepared.`);
      }
    } finally {
      if (request === generation.current) setAction(null);
    }
  };
  const cancel = async () => {
    ++generation.current;
    const currentAttempt = attemptId.current;
    const result = currentAttempt ? await cancelProviderAccountLogin(provider, currentAttempt) : { error: undefined };
    setAction(null);
    if (!result.error) { setWindowAction(null); attemptId.current = null; resetProgress(); }
    update({ transactionError: result.error });
  };
  const tryAgain = async () => {
    const currentAttempt = attemptId.current;
    if (currentAttempt) await cancelProviderAccountLogin(provider, currentAttempt);
    attemptId.current = null;
    setWindowAction(null);
    await run("login");
  };
  const link = windowAction === "login" ? progress?.url ?? null : null;
  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setLinkNote("Link copied.");
    } catch {
      setLinkNote("The link could not be copied. Select it and copy it by hand.");
    }
  };
  const openLink = async () => {
    const attempt = attemptId.current;
    if (!attempt) return;
    const result = await openProviderAccountLink(provider, attempt);
    setLinkNote(result.error ? `The link could not be opened: ${result.error}` : "Opened the sign-in page in your browser.");
  };

  const signingIn = windowAction === "login";
  const preparing = phase === "starting" || phase === "console_open";
  const stuck = signingIn && !failure && !link && timedOut && (progress?.capture ?? false)
    && phase !== "browser_opened" && phase !== "signed_in";
  const stuckText = preparing
    ? `The ${label} sign-in window did not start within ${SIGN_IN_PREPARE_TIMEOUT_MS / 1000} seconds.`
    : `No sign-in link appeared within ${SIGN_IN_LINK_TIMEOUT_MS / 1000} seconds.`;
  const error = failure ? failure
    : stuck ? `${stuckText}${progress?.message ? ` Last message: ${progress.message}` : ""}`
      : null;
  const opening = `Opening a sign-in window for ${label}…`;
  const statusText = action === "login" ? opening : action === "check" ? `Checking ${label}…` : action === "logout" ? `Opening ${label} sign-out…`
    : error ? `${label} sign-in did not start.`
      : signingIn && progress?.phase === "signed_in" ? `Signed in. Close the ${label} window, then choose Check again.`
        : signingIn && progress?.phase === "browser_opened" ? `A browser page opened for ${label} sign-in. Finish there, then choose Check again.`
          : signingIn && link ? `If no browser page opened, open the ${label} sign-in link.`
            : signingIn && progress?.capture === false ? state.aiAccount?.error ?? opening
              : signingIn && phase === "console_open" ? `Checking the ${label} program…`
                : signingIn && phase === "cli_started" ? `Starting ${label} sign-in…`
                  : signingIn ? opening
              : state.aiAccount?.authenticated ? `Signed in to ${label}` : state.aiAccount?.error ?? `Checking ${label} access…`;
  return <div className="provider-access" role="group" aria-label={`${label} account access`}>
    <p className="muted">Sign-in is handled by the official {label} client.</p>
    {!desktop && <p className="muted">Open the installed desktop app to sign in.</p>}
    {desktop && <>
      <p className={state.aiAccount?.error && !signingIn ? "callout review" : "muted"} role="status">{statusText}</p>
      {signingIn && progress?.capture && !error && phase !== "signed_in" && <p className="muted">A console window may open. You do not need it.</p>}
      {error && <div className="callout review" role="alert">
        <p>{error}</p>
        <p className="muted">Copy diagnostics includes the details.</p>
        <button type="button" className="button secondary" disabled={Boolean(action)} onClick={() => void tryAgain()}>Try again</button>
      </div>}
      {link && !error && <div className="provider-access-link" role="group" aria-label={`${label} sign-in link`}>
        <input type="text" readOnly value={link} aria-label="Sign-in link" onFocus={(event) => event.currentTarget.select()} />
        <div className="button-row">
          <button type="button" className="button secondary" onClick={() => void copyLink()}>Copy link</button>
          <button type="button" className="button secondary" onClick={() => void openLink()}>Open link</button>
        </div>
        {linkNote && <p className="muted" role="note">{linkNote}</p>}
      </div>}
      <div className="button-row">
        {!state.aiAccount?.authenticated && !error && <button type="button" className="button secondary" disabled={Boolean(action) || Boolean(windowAction) || Boolean(pendingMode)} aria-busy={action === "login" || undefined} onClick={() => void run("login")}>{windowAction === "login" ? "Sign-in window open" : windowAction === "logout" ? "Sign-out window open" : `Sign in to ${label}`}</button>}
        <button type="button" className="text-button" disabled={Boolean(action)} aria-busy={action === "check" || undefined} onClick={() => void run("check")}>Check again</button>
        {state.aiAccount?.authenticated && <button type="button" className="text-button" disabled={Boolean(action) || Boolean(windowAction)} onClick={() => void run("logout")}>Sign out</button>}
        {(windowAction || action === "login" || action === "logout") && <button type="button" className="text-button" onClick={() => void cancel()}>{windowAction === "logout" || action === "logout" ? "Cancel sign-out" : "Cancel sign-in"}</button>}
      </div>
    </>}
    <button type="button" className="text-button" onClick={onUseApi}>Use a {label} API key instead</button>
  </div>;
}
