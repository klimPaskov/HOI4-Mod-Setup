// The footer of the HOI4 Factory website, the last thing on the page when it is
// built for hoi4factory.app/setup/ (WEB_EMBEDDED=1). Its markup and styles are
// generated from the website's own footer by scripts/sync_site_footer.mjs, so
// the two cannot drift: edit the site, then run the script.

import "../site-footer.generated.css";
import { SITE_FOOTER_HTML } from "../site-footer.generated";

export function SiteFooter() {
  // The markup is generated at build from the site source, never from user input.
  return <footer className="hf-site-footer" dangerouslySetInnerHTML={{ __html: SITE_FOOTER_HTML }} />;
}
