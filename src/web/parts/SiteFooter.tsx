// The footer of the HOI4 Factory website, the last thing on the page when it is
// built for hoi4factory.app/setup/ (WEB_EMBEDDED=1). Its markup and styles are
// generated from the website's own footer by scripts/sync_site_footer.mjs, so
// the two cannot drift: edit the site, then run the script.

import type { MouseEvent } from "react";
import "../site-footer.generated.css";
import { SITE_FOOTER_HTML } from "../site-footer.generated";

export function SiteFooter({ onSignIn }: { onSignIn?: () => void }) {
  // Sign in opens the web edition's own Account dialog, as the header's does.
  const click = (event: MouseEvent<HTMLElement>) => {
    const link = (event.target as HTMLElement).closest("a[data-signin]");
    if (!link || !onSignIn || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onSignIn();
  };
  // The markup is generated at build from the site source, never from user input.
  return <footer className="hf-site-footer" onClick={click} dangerouslySetInnerHTML={{ __html: SITE_FOOTER_HTML }} />;
}
