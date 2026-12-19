// The top bar of the HOI4 Factory website, used in place of Setup's own title
// bar when the page is built for hoi4factory.app/setup/ (WEB_EMBEDDED=1). It
// follows the site header's look: the mark and name on the left, the site's
// main links on the right with Setup marked as the current page, and a menu on
// narrow screens.

/** True in the HOI4 Factory website build. */
export function webEmbedded(): boolean {
  return import.meta.env.VITE_WEB_EMBEDDED === "1";
}

/** The site's own pages. Paths are on the same host as this page. */
export const SITE_LINKS = [
  { label: "Get started", href: "/#get-started" },
  { label: "Downloads", href: "/downloads.html" },
  { label: "Docs", href: "https://docs.hoi4factory.app" },
] as const;

function Links({ setupHref }: { setupHref: string }) {
  return <>
    {SITE_LINKS.map((link) => <li key={link.label}><a href={link.href}>{link.label}</a></li>)}
    <li><a href={setupHref} aria-current="page">Setup</a></li>
  </>;
}

export function SiteBar() {
  const setupHref = import.meta.env.BASE_URL;
  return (
    <header className="site-bar">
      <a className="site-bar-brand" href="/"><img src="/brand-mark.png" width="30" height="30" alt="" onError={(event) => { event.currentTarget.style.visibility = "hidden"; }} />HOI4 Factory</a>
      <nav className="site-bar-nav" aria-label="HOI4 Factory">
        <ul className="site-bar-links"><Links setupHref={setupHref} /></ul>
        <details className="site-bar-menu">
          <summary aria-label="Menu"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg></summary>
          <ul><Links setupHref={setupHref} /></ul>
        </details>
      </nav>
    </header>
  );
}
