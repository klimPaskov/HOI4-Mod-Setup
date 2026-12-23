// The Home screen's pieces, shared by the desktop app and the web edition:
// the two start cards, the Videos section and the paired info cards.
// Nothing here calls the desktop runtime: openers come in as callbacks.

import type { MouseEvent, ReactNode } from "react";
import { ChoiceIcon } from "./shared";
import { Icon, type IconName } from "./Icon";
import { CommunityIcon, homeVideos, type HomeVideo } from "./community";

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
 * Home's Videos section: the published videos as a row of three cards
 * (src/community-links.json `videos`). Once the tutorial is published
 * (`tutorialVideoUrl`), it comes first as one large 16:9 card above the row.
 * Every card is a link that opens the video in the browser; onOpen lets the
 * desktop app use its opener.
 */
export function TutorialCard({ url, posterSrc, onOpen, videos = homeVideos() }: { url?: string; posterSrc?: string; onOpen?: (url: string) => void; videos?: HomeVideo[] }) {
  const open = (target: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!onOpen) return;
    event.preventDefault();
    onOpen(target);
  };
  if (!url && videos.length === 0) return null;
  return <section className="home-videos" aria-labelledby="home-videos-title">
    <h2 className="home-videos-title" id="home-videos-title">Videos</h2>
    {url && <div className="tutorial-card">
      <a className="tutorial-link" href={url} target="_blank" rel="noreferrer noopener" onClick={open(url)}>
        <span className="tutorial-poster" aria-hidden="true">
          {posterSrc && <img className="tutorial-poster-mark" src={posterSrc} alt="" />}
          <span className="tutorial-play"><CommunityIcon id="play" /></span>
        </span>
        <span className="tutorial-caption">
          <span className="tutorial-title" id="tutorial-card-title">Watch the video tutorial</span>
          <span className="tutorial-line">Your first mod from start to finish. Opens in your browser.</span>
        </span>
      </a>
    </div>}
    {videos.length > 0 && <ul className="video-row" aria-label="Published videos">
      {videos.map((video) => <li key={video.url}>
        <a className="video-card" href={video.url} target="_blank" rel="noreferrer noopener" onClick={open(video.url)}>
          <span className="video-thumb">
            {video.thumbnailSrc && <img src={video.thumbnailSrc} alt={video.alt} width={640} height={360} loading="lazy" decoding="async" />}
            <span className="video-play" aria-hidden="true"><CommunityIcon id="play" /></span>
          </span>
          <span className="video-text">
            <span className="video-title">{video.title}</span>
            <span className="video-subtitle">{video.subtitle}</span>
          </span>
          <span className="visually-hidden"> (opens in your browser)</span>
        </a>
      </li>)}
    </ul>}
  </section>;
}

/**
 * One card of a pair: label, title, one line and an action, in that order, so
 * paired cards share their edges and structure. Extra content (a disclosure,
 * an alert) goes in children, inside the card.
 */
export function HomeCard({ icon, label, title, line, action, children, className, labelId }: { /** An icon to the left of the words. */ icon?: IconName; label: string; title: ReactNode; line: ReactNode; action?: ReactNode; children?: ReactNode; className?: string; labelId?: string }) {
  return <section className={["panel", "home-card", className].filter(Boolean).join(" ")} aria-labelledby={labelId}>
    {icon && <Icon name={icon} size={32} className="home-card-icon" />}
    <span className="home-card-label" id={labelId}>{label}</span>
    <span className="home-card-title">{title}</span>
    <span className="home-card-line">{line}</span>
    {children}
    {action && <div className="home-card-action">{action}</div>}
  </section>;
}
