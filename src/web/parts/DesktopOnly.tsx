// The one calm line the web edition shows where a step needs the desktop app:
// what needs it, and a link to get it. No warning colour and no scare words.

import type { ReactNode } from "react";
import { COMMUNITY_LINKS } from "../../ui/community";

/** The desktop app's download page, from the shared community links. */
export const DESKTOP_APP_URL = COMMUNITY_LINKS.desktopDownload;

export function DesktopAppLink({ children = "Get the desktop app" }: { children?: ReactNode }) {
  return <a className="external-link web-desktop-link" href={DESKTOP_APP_URL} target="_blank" rel="noreferrer noopener">{children}<span className="visually-hidden"> (opens the download page)</span></a>;
}

/** "<what> needs the desktop app. Get the desktop app" on one line. */
export function DesktopOnlyNote({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={["web-desktop-only", className].filter(Boolean).join(" ")}>{children} <DesktopAppLink /></p>;
}
