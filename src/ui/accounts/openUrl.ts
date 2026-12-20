// Opens a page the way this edition does: the system browser in the desktop
// app, a new tab (or the same tab, for a sign-in style hand-off) on the web.

import { isTauriRuntime, openExternalUrlResult } from "../../lib/tauri";

export const DISCORD_INVITE = "https://discord.gg/rAXesGcT2t";
export const ACCOUNT_PAGE = "https://hoi4factory.app/account";

export function openInBrowser(url: string, sameTab = false): void {
  if (isTauriRuntime()) void openExternalUrlResult(url);
  else if (sameTab) window.location.assign(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}
