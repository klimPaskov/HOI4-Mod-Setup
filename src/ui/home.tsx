// The Home screen's pieces, shared by the desktop app and the web edition:
// the two start cards, the video tutorial card and the paired info cards.
// Nothing here calls the desktop runtime: openers come in as callbacks.

import type { MouseEvent, ReactNode } from "react";
import { ChoiceIcon } from "./shared";
import { CommunityIcon } from "./community";

export type StartMode = "new" | "existing";

export interface StartChoice { title: string; detail: string }

/** Create new mod and Import existing mod, as two pressable cards. */
export function StartCards({ mode, choices, onChoose }: { mode?: StartMode; choices: Record<StartMode, StartChoice>; onChoose: (mode: StartMode) => void }) {
  return <div className="choice-grid home-start" role="group" aria-label="How to start">
    {(["new", "existing"] as const).map((id) => <button key={id} type="button" className={`choice-card ${mode === id ? "selected" : ""}`} aria-pressed={mode === id} onClick={() => onChoose(id)}>
      <ChoiceIcon kind={id === "new" ? "plus" : "search"} /><span className="choice-radio" aria-hidden="true" /><h2>{choices[id].title}</h2><p>{choices[id].detail}</p>
    </button>)}
  </div>;
}

/**
 * The video tutorial as a 16:9 card. Until the video is published (an empty
 * tutorialVideoUrl in src/community-links.json) it shows a designed poster
 * with a Coming soon badge and nothing to press. Once set, the whole card is
 * a link that opens the video; onOpen lets the desktop app use its opener.
 */
export function TutorialCard({ url, posterSrc, onOpen }: { url?: string; posterSrc?: string; onOpen?: (url: string) => void }) {
  const poster = <span className="tutorial-poster" aria-hidden="true">
    {posterSrc && <img className="tutorial-poster-mark" src={posterSrc} alt="" />}
    <span className={url ? "tutorial-play" : "tutorial-play tutorial-play-pending"}><CommunityIcon id="play" /></span>
    {!url && <span className="tutorial-badge">Coming soon</span>}
  </span>;
  const caption = <div className="tutorial-caption">
    <h2 className="tutorial-title" id="tutorial-card-title">{url ? "Watch the video tutorial" : "Video tutorial, coming soon"}</h2>
    <span className="tutorial-line">{url ? "Your first mod from start to finish. Opens in your browser." : "A short video will walk you through your first mod."}</span>
  </div>;
  if (!url) {
    return <section className="tutorial-card tutorial-card-pending" aria-labelledby="tutorial-card-title" role="region">
      {poster}{caption}
    </section>;
  }
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!onOpen) return;
    event.preventDefault();
    onOpen(url);
  };
  return <section className="tutorial-card" aria-labelledby="tutorial-card-title" role="region">
    <a className="tutorial-link" href={url} target="_blank" rel="noreferrer noopener" onClick={open}>{poster}{caption}</a>
  </section>;
}

/**
 * One card of a pair: label, title, one line and an action, in that order, so
 * paired cards share their edges and structure. Extra content (a disclosure,
 * an alert) goes in children, inside the card.
 */
export function HomeCard({ label, title, line, action, children, className, labelId }: { label: string; title: ReactNode; line: ReactNode; action?: ReactNode; children?: ReactNode; className?: string; labelId?: string }) {
  return <section className={["panel", "home-card", className].filter(Boolean).join(" ")} aria-labelledby={labelId}>
    <span className="home-card-label" id={labelId}>{label}</span>
    <span className="home-card-title">{title}</span>
    <span className="home-card-line">{line}</span>
    {children}
    {action && <div className="home-card-action">{action}</div>}
  </section>;
}
