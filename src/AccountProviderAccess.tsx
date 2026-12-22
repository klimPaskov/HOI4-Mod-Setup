import { useEffect, useRef, useState } from "react";
import { cancelProviderAccountLogin, logoutProviderAccount, openExternalUrlResult, openProviderAccountLink, readAiAccountResult, readPendingProviderAccount, readProviderAccountProgress, startProviderAccountLogin, waitForProviderAccountLogin } from "./lib/tauri";
import { CopyDiagnosticsButton } from "./CopyDiagnosticsButton";
import { SignInLink } from "./ui/SignInLink";
import type { AiAccountStatus, ProviderLoginProgress, WizardState } from "./types";

/** How long the helper may prepare the official client (it unpacks and
 * verifies the whole package, which a virus scanner can slow down) before the
 * card reports the attempt as stuck. */
export const SIGN_IN_PREPARE_TIMEOUT_MS = 180_000;
/** Once the client runs, how long the card waits for its sign-in page before
 * it reports the attempt as stuck. */
export const SIGN_IN_LINK_TIMEOUT_MS = 60_000;
/** After the sign-in page was found, how long before the card also shows its
 * link with Open and Copy link, for a browser that did not come up. */
export const SIGN_IN_HINT_MS = 10_000;
/** After the app opened the browser, how long it waits for the sign-in to
 * arrive before it ends the attempt with Try again. */
export const SIGN_IN_WAIT_TIMEOUT_MS = 180_000;
const PROGRESS_POLL_MS = 1_000;
/** The start of the app's message when Google refuses Gemini CLI for the
 * account (personal accounts since 18 June 2026, or one that needs a Google
 * Cloud project). No sign-in can fix either: the card offers the API key. */
export const GEMINI_ACCOUNT_REFUSED_MARKERS = ["Google stopped serving Gemini CLI for personal Google accounts", "needs a Google Cloud project (GOOGLE_CLOUD_PROJECT)"];

export function geminiAccountRefused(message: string | null | undefined): boolean {
  return Boolean(message) && GEMINI_ACCOUNT_REFUSED_MARKERS.some((marker) => message!.includes(marker));
}

export function AccountProviderAccess({ state, update, desktop, onUseApi }: {
  state: WizardState;
  update: (patch: Partial<WizardState>) => void;
  desktop: boolean;
  onUseApi: () => void;
}) {
  const provider = state.aiProvider;
  const label = provider === "gemini_account" ? "Gemini" : "Grok";
  const setupUrl = state.aiProfiles?.find((profile) => profile.id === provider)?.account_url ?? undefined;
  const [action, setAction] = useState<"login" | "check" | "logout" | null>(null);
  const [windowAction, setWindowAction] = useState<"login" | "logout" | null>(null);
  const [progress, setProgress] = useState<ProviderLoginProgress | null>(null);
  const [noLink, setNoLink] = useState(false);
  const [hint, setHint] = useState(false);
  const [waitTimedOut, setWaitTimedOut] = useState(false);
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

  // Every waiting stage ends: the client prepared within three minutes, its
  // link within a minute after it starts, the link offered after ten seconds
  // of waiting for the browser sign-in, and an end state after three minutes.
  // The clock of a stage starts when the stage does.
  const phase = progress?.phase ?? "starting";
  const stage = phase === "signed_in" ? "done" : phase === "link" || phase === "browser_opened" ? "waiting" : phase === "starting" ? "preparing" : "starting_client";
  useEffect(() => {
    if (windowAction !== "login") return;
    setNoLink(false); setHint(false); setWaitTimedOut(false);
    if (stage === "done") return;
    const timers = stage === "preparing" ? [setTimeout(() => setNoLink(true), SIGN_IN_PREPARE_TIMEOUT_MS)]
      : stage === "starting_client" ? [setTimeout(() => setNoLink(true), SIGN_IN_LINK_TIMEOUT_MS)]
        : [setTimeout(() => setHint(true), SIGN_IN_HINT_MS), setTimeout(() => setWaitTimedOut(true), SIGN_IN_WAIT_TIMEOUT_MS)];
    return () => timers.forEach(clearTimeout);
  }, [windowAction, stage]);

  const resetProgress = () => { setProgress(null); setNoLink(false); setHint(false); setWaitTimedOut(false); setFailure(null); setLinkNote(null); };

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
  const openLink = async () => {
    const attempt = attemptId.current;
    if (!attempt) return;
    const result = await openProviderAccountLink(provider, attempt);
    setLinkNote(result.error ? `The sign-in page could not be opened: ${result.error}` : "Opened the sign-in page in your browser.");
  };

  // Before the first sign-in the official client is not there yet. That is not a fault.
  const accountError = state.aiAccount?.error?.includes("account runtime is not prepared") ? undefined : state.aiAccount?.error;
  const signingIn = windowAction === "login";
  const site = provider === "gemini_account" ? "Google" : "xAI";
  const link = signingIn ? progress?.url ?? null : null;
  const error = failure ? failure
    : !signingIn || phase === "signed_in" ? null
      : waitTimedOut ? `Still waiting for ${site}. Finish signing in in your browser, or try again.`
        : noLink ? (stage === "preparing"
          ? `The official ${label} client did not start within ${SIGN_IN_PREPARE_TIMEOUT_MS / 60_000} minutes. A virus scanner checking its files can cause this; try again.`
          : `No sign-in page opened within ${SIGN_IN_LINK_TIMEOUT_MS / 1000} seconds.`) + (progress?.message ? ` Last message: ${progress.message}` : "")
          : null;
  const opening = `Opening ${site} sign-in in your browser…`;
  const statusText = action === "login" ? opening : action === "check" ? `Checking ${label}…` : action === "logout" ? `Opening ${label} sign-out…`
    : error ? `${label} sign-in did not finish.`
      : signingIn && phase === "signed_in" ? `Signed in to ${label}.`
        : signingIn ? opening
          : state.aiAccount?.authenticated ? `Signed in to ${label}` : accountError ?? (desktop ? "Not signed in yet" : "Not signed in yet.");
  const refusal = provider === "gemini_account" ? [failure, state.aiAccount?.error].find(geminiAccountRefused) ?? null : null;
  const signedIn = Boolean(state.aiAccount?.authenticated);
  const statusProblem = Boolean(accountError && !signingIn && !state.aiAccount?.authenticated);
  return <div className="provider-access setup-account-access" role="group" aria-label={`${label} account access`}>
    <div className={`setup-status-row${signedIn ? " is-ready" : ""}${statusProblem ? " is-problem" : ""}`}>
      <span className="setup-status-dot" aria-hidden="true" />
      <p className={statusProblem ? "setup-status-text callout review" : "setup-status-text"} role="status">{statusText}</p>
      {desktop && !refusal && <div className="setup-status-actions">
        {!signedIn && !error && <button type="button" className="button primary setup-sign-in" disabled={Boolean(action) || Boolean(windowAction) || Boolean(pendingMode)} aria-busy={action === "login" || undefined} onClick={() => void run("login")}>{windowAction === "login" ? "Sign-in window open" : windowAction === "logout" ? "Sign-out window open" : `Sign in with ${site}`}</button>}
        <button type="button" className="button secondary setup-check-again" disabled={Boolean(action)} aria-busy={action === "check" || undefined} onClick={() => void run("check")}>Check again</button>
        {signedIn && <button type="button" className="text-button" disabled={Boolean(action) || Boolean(windowAction)} onClick={() => void run("logout")}>Sign out</button>}
        {(windowAction || action === "login" || action === "logout") && <button type="button" className="text-button" onClick={() => void cancel()}>{windowAction === "logout" || action === "logout" ? "Cancel sign-out" : "Cancel sign-in"}</button>}
      </div>}
    </div>
    {!desktop && <p className="muted">Open the installed desktop app to sign in.</p>}
    {desktop && refusal && <div className="callout review" role="alert">
      <p>{refusal}</p>
      <div className="button-row">
        <button type="button" className="button secondary" onClick={onUseApi}>Use a {label} API key instead</button>
        <button type="button" className="text-button" disabled={Boolean(action)} onClick={() => void run("check")}>Check again</button>
      </div>
    </div>}
    {desktop && !refusal && <>
      {/* The client was not found (or is not ready here): a warning that says so, with where to get it and Check again above. The choice stays open either way. */}
      {state.aiAccount && !state.aiAccount.available && setupUrl && <p className="muted provider-access-get"><a className="external-link" href={setupUrl} target="_blank" rel="noreferrer noopener" onClick={(event) => { event.preventDefault(); void openExternalUrlResult(setupUrl); }}>{`Get ${label}`}<span className="visually-hidden"> (opens the official setup page)</span></a></p>}
      {signingIn && !error && !action && phase === "starting" && <p className="muted">Preparing the official {label} client. The first sign-in can take a minute.</p>}
      {error && <div className="callout review" role="alert">
        <p>{error}</p>
        <div className="button-row">
          <button type="button" className="button secondary" disabled={Boolean(action)} onClick={() => void tryAgain()}>Try again</button>
          <CopyDiagnosticsButton />
        </div>
      </div>}
      {signingIn && link && !failure && phase !== "signed_in" && (hint || waitTimedOut) && <SignInLink url={link} site={site} onOpen={() => void openLink()} note={linkNote} />}
    </>}
    {!refusal && <button type="button" className="setup-use-key" onClick={onUseApi}>Use a {label} API key instead</button>}
  </div>;
}
