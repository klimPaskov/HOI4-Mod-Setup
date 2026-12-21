// The top bar of the HOI4 Factory website, used in place of Setup's own title
// bar when the page is built for hoi4factory.app/setup/ (WEB_EMBEDDED=1).
// Its markup and styles are generated from the website's own header by
// scripts/sync_site_header.mjs, so the two cannot drift: edit the site, then
// run the script. "Sign in" opens this page's own Account dialog.

import type { MouseEvent } from "react";
import "../site-header.generated.css";
import { SITE_HEADER_HTML } from "../site-header.generated";

/** True in the HOI4 Factory website build. */
export function webEmbedded(): boolean {
  return import.meta.env.VITE_WEB_EMBEDDED === "1";
}

export function SiteBar({ onSignIn }: { onSignIn: () => void }) {
  const click = (event: MouseEvent<HTMLElement>) => {
    const link = (event.target as HTMLElement).closest("a[data-signin]");
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // The phone menu closes, so the dialog does not open over it.
    link.closest("details")?.removeAttribute("open");
    onSignIn();
  };
  // The markup is generated at build from the site source, never from user input.
  return <header className="hf-site" onClick={click} dangerouslySetInnerHTML={{ __html: SITE_HEADER_HTML }} />;
}
