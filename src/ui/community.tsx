// Community and help links. Every address comes from src/community-links.json,
// the one place to change them (the desktop app's link allowlist reads it too).

import type { MouseEvent, ReactNode } from "react";
import links from "../community-links.json";

export const COMMUNITY_LINKS = links as {
  tutorialVideoUrl: string;
  readmeUrl: string;
  discord: string;
  youtube: string;
  kofi: string;
  github: string;
  /** The maintainer's Meshy referral link, for the 3D workflow. */
  meshyReferral: string;
  /** Official download pages for the tools Setup checks before installing. */
  pythonDownload: string;
  nodeDownload: string;
  /** NodeSource, where Linux gets a Node.js that Setup accepts. */
  nodeSourceGuide: string;
  gitDownload: string;
  /** The desktop app download page, linked from the web edition. */
  desktopDownload: string;
  /** The product website, the setup guide and the app's own licence, for Settings' About section. */
  website: string;
  docs: string;
  licence: string;
  /** The published videos Home shows. The thumbnail is a file in src/ui/videos. */
  videos: VideoLink[];
};

export interface VideoLink { url: string; title: string; subtitle: string; thumbnail: string; alt: string }

/** A published video with its thumbnail resolved to a bundled address. */
export interface HomeVideo { url: string; title: string; subtitle: string; thumbnailSrc?: string; alt: string }

const THUMBNAILS = import.meta.glob("./videos/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

/** The published videos with an https address, in the order of community-links.json. */
export function homeVideos(config: { videos?: VideoLink[] } = COMMUNITY_LINKS): HomeVideo[] {
  return (config.videos ?? [])
    .filter((video) => /^https:\/\//.test(video.url?.trim() ?? "") && video.title)
    .map((video) => ({ url: video.url.trim(), title: video.title, subtitle: video.subtitle, alt: video.alt, thumbnailSrc: THUMBNAILS[`./videos/${video.thumbnail}`] }));
}

/** The published tutorial, or undefined while it is not set. */
/** The licence texts of the third-party software Setup ships, online. The desktop opens its installed copy first. */
export const THIRD_PARTY_LICENSES_URL = "https://github.com/hoops-mccann-dev/HOI4-Mod-Setup/blob/main/src-tauri/resources/THIRD_PARTY_LICENSES.txt";

export function tutorialVideoUrl(config: { tutorialVideoUrl?: string } = COMMUNITY_LINKS): string | undefined {
  const url = config.tutorialVideoUrl?.trim();
  return url && /^https:\/\//.test(url) ? url : undefined;
}

/** What ChaosX Bot is, one short line, wherever the official tools are listed. */
export const CHAOSX_BOT_LINE = "Answers modding questions in Discord";

type CommunityId = "discord" | "youtube" | "kofi" | "github";

export const COMMUNITY_ENTRIES: Array<{ id: CommunityId | "chaosx"; label: string; detail: string; /** The address in the links file, when it is not the entry's own id. */ key?: CommunityId; icon?: CommunityId }> = [
  { id: "discord", label: "Discord", detail: "Get help and share your mod" },
  // One of the official tools: the HOI4 Factory Discord bot, reached through the Discord invite.
  { id: "chaosx", label: "ChaosX Bot", detail: CHAOSX_BOT_LINE, key: "discord", icon: "discord" },
  { id: "youtube", label: "YouTube", detail: "Guides and mod showcases" },
  { id: "kofi", label: "Ko-fi", detail: "Support the project" },
  { id: "github", label: "GitHub", detail: "Source code and issues" },
];

export function CommunityIcon({ id }: { id: CommunityId | "play" | "help" }) {
  const paths: Record<string, ReactNode> = {
    discord: <><path d="M8.5 7.5c1.1-.4 2.3-.6 3.5-.6s2.4.2 3.5.6" /><path d="M7 17c1.5.8 3.2 1.2 5 1.2s3.5-.4 5-1.2" /><path d="M6.5 7.8C5 10 4.4 12.6 4.6 15.4c.8.8 1.7 1.4 2.7 1.8l1-1.6" /><path d="M17.5 7.8c1.5 2.2 2.1 4.8 1.9 7.6-.8.8-1.7 1.4-2.7 1.8l-1-1.6" /><circle cx="9.6" cy="12.6" r="1" /><circle cx="14.4" cy="12.6" r="1" /></>,
    youtube: <><rect x="3.5" y="6" width="17" height="12" rx="3.5" /><path d="m10.5 9.5 4 2.5-4 2.5v-5Z" /></>,
    kofi: <><path d="M5 8h11v5.5a4.5 4.5 0 0 1-4.5 4.5h-2A4.5 4.5 0 0 1 5 13.5V8Z" /><path d="M16 9.5h1.5a2.5 2.5 0 0 1 0 5H16" /><path d="m10.5 14-2-1.8a1.2 1.2 0 0 1 2-1.3 1.2 1.2 0 0 1 2 1.3l-2 1.8Z" /></>,
    github: <><path d="M9.5 19c-4 1.2-4-2-5.5-2.5" /><path d="M14.5 21v-3.2c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.7 4.7 0 0 0-1.3-3.2 4.3 4.3 0 0 0-.1-3.2s-1-.3-3.4 1.3a11.6 11.6 0 0 0-6.1 0C6.2 3.1 5.2 3.4 5.2 3.4a4.3 4.3 0 0 0-.1 3.2A4.7 4.7 0 0 0 3.8 9.8c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" /></>,
    play: <><circle cx="12" cy="12" r="9" /><path d="m10 8.5 5.5 3.5-5.5 3.5v-7Z" /></>,
    help: <><circle cx="12" cy="12" r="9" /><path d="M9.6 9.4a2.5 2.5 0 0 1 4.8 1c0 1.7-2.4 2.1-2.4 3.6" /><path d="M12 17h.01" /></>,
  };
  return <svg className="community-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[id]}</svg>;
}

/**
 * The labelled icon buttons for the community, one short line each. `onOpen`
 * lets the desktop app open the page in the system browser; without it the
 * link opens a new tab. `extra` is one more card placed after the Discord
 * entries (the completion screen's Link Discord), so the Discord cards share a row.
 */
export function CommunityRow({ onOpen, config = COMMUNITY_LINKS, extra }: { onOpen?: (url: string) => void; config?: Record<CommunityId, string>; extra?: ReactNode }) {
  const open = (url: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!onOpen) return;
    event.preventDefault();
    onOpen(url);
  };
  const entries = COMMUNITY_ENTRIES.filter((entry) => config[entry.key ?? entry.id as CommunityId]);
  const afterDiscord = entries.findIndex((entry) => entry.id !== "discord" && entry.id !== "chaosx");
  const cards: ReactNode[] = entries.map((entry) => {
    const url = config[entry.key ?? entry.id as CommunityId];
    return <li key={entry.id}>
      <a className="community-link" href={url} target="_blank" rel="noreferrer noopener" onClick={open(url)}>
        <CommunityIcon id={entry.icon ?? entry.id as CommunityId} />
        <span><strong>{entry.label}</strong><small>{entry.detail}</small></span>
        <span className="visually-hidden"> (opens in your browser)</span>
      </a>
    </li>;
  });
  if (extra) cards.splice(afterDiscord < 0 ? cards.length : afterDiscord, 0, <li key="extra">{extra}</li>);
  return <ul className={`community-row${extra ? " community-row-even" : ""}`} aria-label="Community">{cards}</ul>;
}
