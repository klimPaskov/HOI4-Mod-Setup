// Community and help links. Every address comes from src/community-links.json,
// the one place to change them (the desktop app's link allowlist reads it too).

import type { MouseEvent, ReactNode } from "react";
import links from "../community-links.json";
import { Icon } from "./Icon";
import { SocialLogo } from "./accounts/SocialSignIn";

export const COMMUNITY_LINKS = links as {
  tutorialVideoUrl: string;
  readmeUrl: string;
  discord: string;
  youtube: string;
  kofi: string;
  github: string;
  /** The maintainer's referral links, wherever someone signs up: Tripo and
   * Meshy for the 3D workflow, RunPod for portraits and pictures. */
  tripoReferral: string;
  runpodReferral: string;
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
export const THIRD_PARTY_LICENSES_URL = "https://github.com/hoopsmc/HOI4-Mod-Setup/blob/main/src-tauri/resources/THIRD_PARTY_LICENSES.txt";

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
  if (id === "play") return <Icon name="play" size={24} className="community-icon" />;
  if (id === "help") return <Icon name="help" className="community-icon" />;
  if (id === "discord" || id === "github") return <SocialLogo provider={id} className="community-icon" />;
  // The services' own marks, from Simple Icons (CC0).
  const marks: Record<string, string> = {
    youtube: "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z",
    kofi: "M11.351 2.715c-2.7 0-4.986.025-6.83.26C2.078 3.285 0 5.154 0 8.61c0 3.506.182 6.13 1.585 8.493 1.584 2.701 4.233 4.182 7.662 4.182h.83c4.209 0 6.494-2.234 7.637-4a9.5 9.5 0 0 0 1.091-2.338C21.792 14.688 24 12.22 24 9.208v-.415c0-3.247-2.13-5.507-5.792-5.87-1.558-.156-2.65-.208-6.857-.208m0 1.947c4.208 0 5.09.052 6.571.182 2.624.311 4.13 1.584 4.13 4v.39c0 2.156-1.792 3.844-3.87 3.844h-.935l-.156.649c-.208 1.013-.597 1.818-1.039 2.546-.909 1.428-2.545 3.064-5.922 3.064h-.805c-2.571 0-4.831-.883-6.078-3.195-1.09-2-1.298-4.155-1.298-7.506 0-2.181.857-3.402 3.012-3.714 1.533-.233 3.559-.26 6.39-.26m6.547 2.287c-.416 0-.65.234-.65.546v2.935c0 .311.234.545.65.545 1.324 0 2.051-.754 2.051-2s-.727-2.026-2.052-2.026m-10.39.182c-1.818 0-3.013 1.48-3.013 3.142 0 1.533.858 2.857 1.949 3.897.727.701 1.87 1.429 2.649 1.896a1.47 1.47 0 0 0 1.507 0c.78-.467 1.922-1.195 2.623-1.896 1.117-1.039 1.974-2.364 1.974-3.897 0-1.662-1.247-3.142-3.039-3.142-1.065 0-1.792.545-2.338 1.298-.493-.753-1.246-1.298-2.312-1.298",
  };
  return <svg className="community-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d={marks[id]} /></svg>;
}

/** The way to a RunPod account, under every RunPod choice. */
export function RunPodSignup({ onOpen }: { onOpen?: (url: string) => void }) {
  const url = COMMUNITY_LINKS.runpodReferral;
  return <p className="referral-line">No RunPod account yet? <a className="external-link" href={url} target="_blank" rel="noreferrer noopener" onClick={onOpen && ((event) => { event.preventDefault(); onOpen(url); })}>Create one (referral link)</a></p>;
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
