// "Get help in Discord", shown on a failed or stuck step and on the Ready
// screen. It opens the Discord invite and offers to link Discord, so ChaosX Bot
// already knows where the setup stopped. Signed in, Link Discord starts the
// link; signed out, it opens the account page on hoi4factory.app.

import { useId, useState } from "react";
import { CommunityIcon } from "../community";
import type { ApiError } from "../../accounts/client";
import { useAccountServices, useAuthState, useMaybeAccountServices } from "./AccountsContext";
import { ACCOUNT_COPY } from "./copy";
import { ACCOUNT_PAGE, DISCORD_INVITE, openInBrowser } from "./openUrl";
import { discordProblem, startDiscordLink } from "./DiscordRow";

export const GET_HELP = {
  button: "Get help in Discord",
  line: "Link your Discord account so ChaosX Bot knows where you got stuck.",
  link: "Link Discord",
  /** The Link Discord card's one line, on the completion screen. */
  cardLine: "ChaosX Bot sees where you got stuck",
  linkedTitle: "Discord linked",
} as const;

type Open = (url: string, sameTab?: boolean) => void;

/** The entry for a page that may or may not have the accounts services (a test, or a build with no account server). */
export function GetHelp({ open = openInBrowser, inviteLabel = GET_HELP.button }: { open?: Open; inviteLabel?: string }) {
  return useMaybeAccountServices() ? <GetHelpWithAccount open={open} inviteLabel={inviteLabel} /> : <HelpView open={open} inviteLabel={inviteLabel} signedIn={false} linkedName={null} onLink={async () => { open(ACCOUNT_PAGE, true); return null; }} />;
}

function GetHelpWithAccount({ open, inviteLabel }: { open: Open; inviteLabel: string }) {
  const { controller } = useAccountServices();
  const auth = useAuthState();
  const signedIn = auth.status === "signed-in";
  const linkedName = auth.status === "signed-in" ? auth.account.discord?.username ?? null : null;
  const onLink = async () => {
    if (!signedIn) { open(ACCOUNT_PAGE, true); return null; }
    return startDiscordLink(controller.client, (url) => open(url, true));
  };
  return <HelpView open={open} inviteLabel={inviteLabel} signedIn={signedIn} linkedName={linkedName} onLink={onLink} />;
}

function HelpView({ open, inviteLabel, linkedName, onLink }: { open: Open; inviteLabel: string; signedIn: boolean; linkedName: string | null; onLink: () => Promise<ApiError | null> }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const link = async () => {
    setProblem(null);
    setBusy(true);
    const error = await onLink();
    setBusy(false);
    if (error) setProblem(discordProblem(error));
  };
  return <div className="discord-help" role="group" aria-label={GET_HELP.button}>
    <div className="button-row discord-help-row">
      {/* A real link to the invite, opened through the app's opener so the desktop app uses the system browser. */}
      <a className="button secondary" href={DISCORD_INVITE} target="_blank" rel="noreferrer" onClick={(event) => { event.preventDefault(); open(DISCORD_INVITE); }}>{inviteLabel}<span className="visually-hidden"> (opens in your browser)</span></a>
      {linkedName === null && <button type="button" className="button secondary" disabled={busy} onClick={() => void link()}>{busy ? ACCOUNT_COPY.account.discordLinking : GET_HELP.link}</button>}
    </div>
    {linkedName === null ? <p className="muted">{GET_HELP.line}</p> : <p className="muted">{ACCOUNT_COPY.account.discordLinked(linkedName)}</p>}
    {problem && <p className="account-field-error" role="alert">{problem}</p>}
  </div>;
}


/**
 * Link Discord as one card of the completion screen's community grid, with
 * the reason as its one line. Signed in, it starts the link; signed out, it
 * opens the account page. Once linked it says with which name.
 */
export function LinkDiscordCard({ open = openInBrowser }: { open?: Open }) {
  return useMaybeAccountServices() ? <LinkDiscordCardWithAccount open={open} /> : <LinkDiscordCardView linkedName={null} onLink={async () => { open(ACCOUNT_PAGE, true); return null; }} />;
}

function LinkDiscordCardWithAccount({ open }: { open: Open }) {
  const { controller } = useAccountServices();
  const auth = useAuthState();
  const signedIn = auth.status === "signed-in";
  const linkedName = auth.status === "signed-in" ? auth.account.discord?.username ?? null : null;
  const onLink = async () => {
    if (!signedIn) { open(ACCOUNT_PAGE, true); return null; }
    return startDiscordLink(controller.client, (url) => open(url, true));
  };
  return <LinkDiscordCardView linkedName={linkedName} onLink={onLink} />;
}

function LinkDiscordCardView({ linkedName, onLink }: { linkedName: string | null; onLink: () => Promise<ApiError | null> }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const link = async () => {
    setProblem(null);
    setBusy(true);
    const error = await onLink();
    setBusy(false);
    if (error) setProblem(discordProblem(error));
  };
  if (linkedName !== null) return <div className="community-link community-link-done" role="status">
    <CommunityIcon id="discord" />
    <span><strong>{GET_HELP.linkedTitle}</strong><small>{ACCOUNT_COPY.account.discordLinked(linkedName)}</small></span>
  </div>;
  return <button type="button" className="community-link community-link-button" disabled={busy} aria-labelledby={`${id}-title`} aria-describedby={`${id}-line`} onClick={() => void link()}>
    <CommunityIcon id="discord" />
    <span>
      <strong id={`${id}-title`}>{busy ? ACCOUNT_COPY.account.discordLinking : GET_HELP.link}</strong>
      <small id={`${id}-line`} className={problem ? "account-field-error" : undefined} role={problem ? "alert" : undefined}>{problem ?? GET_HELP.cardLine}</small>
    </span>
  </button>;
}
