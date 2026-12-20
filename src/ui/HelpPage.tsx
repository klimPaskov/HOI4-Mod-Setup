// The Help page: one place inside the app that says where to get help, shared
// by the desktop app and the web edition. It opens over the app from the
// title bar's Help and closes with Back.

import { useEffect, useRef, type ReactNode } from "react";
import { GetHelp } from "./accounts/GetHelp";
import { DISCORD_INVITE, openInBrowser } from "./accounts/openUrl";
import "./help-page.css";

export const HELP_LINKS = {
  discord: DISCORD_INVITE,
  tutorials: "https://hoi4factory.app/tutorials",
  docs: "https://docs.hoi4factory.app/hoi4-agentic-setup/",
  docsHome: "https://docs.hoi4factory.app/",
  issues: "https://github.com/klimPaskov/HOI4-Mod-Setup/issues",
} as const;

/** The website page with the ChaosX Bot chat open. The app embeds the chat itself in a later version. */
export const CHAOSX_CHAT_URL = "https://hoi4factory.app/?chat=open";

/** The headings in the order the page shows them. */
export const HELP_HEADINGS = ["Ask in Discord", "Watch the tutorials", "Read the docs", "Copy diagnostics", "Report a problem"] as const;

/** An external link: the system browser on the desktop, a new tab on the web. */
function HelpLink({ href, children }: { href: string; children: ReactNode }) {
  return <a className="button secondary" href={href} target="_blank" rel="noreferrer noopener" onClick={(event) => { event.preventDefault(); openInBrowser(href); }}>{children}<span className="visually-hidden"> (opens in your browser)</span></a>;
}

/**
 * `diagnostics` is the desktop's Copy diagnostics action. The web edition has
 * none, so it passes nothing and the item is left out.
 */
export function HelpPage({ onBack, diagnostics }: { onBack: () => void; diagnostics?: ReactNode }) {
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    page.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onBack(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onBack]);
  return <div className="help-page-backdrop">
    <div ref={page} className="help-page" role="dialog" aria-modal="true" aria-labelledby="help-page-title" tabIndex={-1}>
      <div className="help-page-head">
        <button type="button" className="button secondary help-page-back" onClick={onBack}>Back</button>
        <h1 id="help-page-title" className="help-page-title">Help</h1>
      </div>
      <p className="muted">Pick the way that suits you. Discord is the fastest.</p>
      <section className="help-item" aria-labelledby="help-ask">
        <h2 id="help-ask">{HELP_HEADINGS[0]}</h2>
        <p>Join the server and ask ChaosX Bot there.</p>
        <GetHelp inviteLabel="Join the Discord server" />
        <p>Or chat with ChaosX Bot on the HOI4 Factory website, with the same account.</p>
        <div className="button-row"><HelpLink href={CHAOSX_CHAT_URL}>Chat with ChaosX Bot</HelpLink></div>
      </section>
      <section className="help-item" aria-labelledby="help-tutorials">
        <h2 id="help-tutorials">{HELP_HEADINGS[1]}</h2>
        <p>Short videos that show the setup step by step.</p>
        <div className="button-row"><HelpLink href={HELP_LINKS.tutorials}>Open the tutorials</HelpLink></div>
      </section>
      <section className="help-item" aria-labelledby="help-docs">
        <h2 id="help-docs">{HELP_HEADINGS[2]}</h2>
        <p>The guide for this app, and the docs for every tool.</p>
        <div className="button-row"><HelpLink href={HELP_LINKS.docs}>Open the setup guide</HelpLink><HelpLink href={HELP_LINKS.docsHome}>Open the docs</HelpLink></div>
      </section>
      {diagnostics && <section className="help-item" aria-labelledby="help-diagnostics">
        <h2 id="help-diagnostics">{HELP_HEADINGS[3]}</h2>
        <p>Copy a short report of this computer and the last run, and paste it where you ask for help.</p>
        <p>{diagnostics}</p>
      </section>}
      <section className="help-item" aria-labelledby="help-report">
        <h2 id="help-report">{HELP_HEADINGS[4]}</h2>
        <p>Found a bug? Tell us on GitHub.</p>
        <div className="button-row"><HelpLink href={HELP_LINKS.issues}>Report on GitHub</HelpLink></div>
      </section>
    </div>
  </div>;
}
