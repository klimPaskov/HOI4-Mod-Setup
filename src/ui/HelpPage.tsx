// The Help page: one place inside the app that says where to get help, shared
// by the desktop app and the web edition. It opens over the app from the
// title bar's Help and closes with Back.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ACCOUNT_COPY } from "./accounts/copy";
import { discordProblem, startDiscordLink } from "./accounts/DiscordRow";
import { useAccountServices, useAuthState, useMaybeAccountServices } from "./accounts/AccountsContext";
import { ACCOUNT_PAGE, DISCORD_INVITE, openInBrowser } from "./accounts/openUrl";
import { CommunityIcon } from "./community";
import { openChaosXChat } from "./chaosx/ChaosXChatEmbed";
import { keepFocusInside } from "./focus";
import type { ApiError } from "../accounts/client";
import "./help-page.css";
import { Icon } from "./Icon";

export const HELP_LINKS = {
  discord: DISCORD_INVITE,
  tutorials: "https://hoi4factory.app/tutorials",
  docs: "https://docs.hoi4factory.app/hoi4-agentic-setup/",
  docsHome: "https://docs.hoi4factory.app/",
  issues: "https://github.com/hoops-mccann-dev/HOI4-Mod-Setup/issues",
} as const;

/** The headings in the order the page shows them. */
export const HELP_HEADINGS = ["Get help fast", "Watch the tutorials", "Read the docs", "Copy diagnostics", "Report a problem"] as const;

/** An external link: the system browser on the desktop, a new tab on the web. */
function HelpLink({ href, children }: { href: string; children: ReactNode }) {
  return <a className="button secondary help-card-button" href={href} target="_blank" rel="noreferrer noopener" onClick={(event) => { event.preventDefault(); openInBrowser(href); }}>{children}<span className="visually-hidden"> (opens in your browser)</span></a>;
}

type HelpGlyphId = "chat" | "play" | "book" | "clipboard" | "bug";

function HelpGlyph({ id }: { id: HelpGlyphId }) {
  const names = { chat: "message", play: "play", book: "book", clipboard: "clipboard", bug: "bug" } as const;
  return <span className={`help-glyph help-glyph-${id}`} aria-hidden="true"><Icon name={names[id]} size={24} /></span>;
}

/**
 * The inline "Link Discord" row of the hero. Signed in, it starts the link;
 * signed out, it opens the account page; linked, it says with which name.
 * Mirrors GetHelp's account behaviour without its stacked button layout.
 */
function HelpDiscordRow() {
  return useMaybeAccountServices() ? <HelpDiscordRowWithAccount /> : <HelpDiscordRowView linkedName={null} onLink={async () => { openInBrowser(ACCOUNT_PAGE); return null; }} />;
}

function HelpDiscordRowWithAccount() {
  const { controller } = useAccountServices();
  const auth = useAuthState();
  const signedIn = auth.status === "signed-in";
  const linkedName = auth.status === "signed-in" ? auth.account.discord?.username ?? null : null;
  const onLink = async (): Promise<ApiError | null> => {
    if (!signedIn) { openInBrowser(ACCOUNT_PAGE); return null; }
    return startDiscordLink(controller.client, (url) => openInBrowser(url, true));
  };
  return <HelpDiscordRowView linkedName={linkedName} onLink={onLink} />;
}

function HelpDiscordRowView({ linkedName, onLink }: { linkedName: string | null; onLink: () => Promise<ApiError | null> }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const link = async () => {
    setProblem(null);
    setBusy(true);
    const error = await onLink();
    setBusy(false);
    if (error) setProblem(discordProblem(error));
  };
  return <div className="help-discord-row">
    <CommunityIcon id="discord" />
    {linkedName !== null
      ? <span className="help-discord-text">{ACCOUNT_COPY.account.discordLinked(linkedName)}</span>
      : <>
        <span className="help-discord-text">Link Discord so ChaosX Bot knows where you got stuck</span>
        <button type="button" className="help-discord-link" disabled={busy} onClick={() => void link()}>{busy ? ACCOUNT_COPY.account.discordLinking : "Link Discord"}</button>
      </>}
    {problem && <p className="account-field-error" role="alert">{problem}</p>}
  </div>;
}

/**
 * `diagnostics` is the desktop's Copy diagnostics action. The web edition has
 * none, so it passes nothing and the item is left out.
 */
export function HelpPage({ onBack, diagnostics }: { onBack: () => void; diagnostics?: ReactNode }) {
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    page.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented) onBack(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onBack]);
  return <div ref={page} className="help-overlay" role="dialog" aria-modal="true" aria-label="Help" tabIndex={-1} onKeyDown={keepFocusInside}>
    <div className="help-top">
      <button type="button" className="button secondary help-back" onClick={onBack}><Icon name="back" />Back</button>
      <span className="help-top-label">Help</span>
    </div>
    <div className="help-sheet">
      <h1 id="help-page-title" className="help-title">HOI4 Agentic Setup Help</h1>
      <section className="help-hero" aria-labelledby="help-hero-title">
        <span className="help-hero-icon"><HelpGlyph id="chat" /></span>
        <div className="help-hero-body">
          <h2 id="help-hero-title">{HELP_HEADINGS[0]}</h2>
          <p className="help-hero-line">Ask ChaosX Bot here, or ask the community in Discord. Discord is the fastest.</p>
          <div className="help-hero-actions">
            <button type="button" className="button primary help-primary" onClick={() => { openChaosXChat(); }}>Chat with ChaosX Bot</button>
            <HelpLink href={HELP_LINKS.discord}>Join the Discord server</HelpLink>
          </div>
          <HelpDiscordRow />
        </div>
      </section>
      <div className="help-grid">
        <section className="help-card" aria-labelledby="help-tutorials">
          <div className="help-card-head"><HelpGlyph id="play" /><h2 id="help-tutorials">{HELP_HEADINGS[1]}</h2></div>
          <p>Short videos that show the setup step by step.</p>
          <div className="help-card-action"><HelpLink href={HELP_LINKS.tutorials}>Open the tutorials</HelpLink></div>
        </section>
        <section className="help-card" aria-labelledby="help-docs">
          <div className="help-card-head"><HelpGlyph id="book" /><h2 id="help-docs">{HELP_HEADINGS[2]}</h2></div>
          <p>The guide for this app and the docs for every tool.</p>
          <div className="help-card-action"><HelpLink href={HELP_LINKS.docsHome}>Open the docs</HelpLink></div>
        </section>
        {diagnostics && <section className="help-card" aria-labelledby="help-diagnostics">
          <div className="help-card-head"><HelpGlyph id="clipboard" /><h2 id="help-diagnostics">{HELP_HEADINGS[3]}</h2></div>
          <p>A short report of this computer and the last run, to paste where you ask.</p>
          <div className="help-card-action">{diagnostics}</div>
        </section>}
        <section className="help-card" aria-labelledby="help-report">
          <div className="help-card-head"><HelpGlyph id="bug" /><h2 id="help-report">{HELP_HEADINGS[4]}</h2></div>
          <p>Found a bug? Tell us on GitHub.</p>
          <div className="help-card-action"><HelpLink href={HELP_LINKS.issues}>Report on GitHub</HelpLink></div>
        </section>
      </div>
    </div>
  </div>;
}
