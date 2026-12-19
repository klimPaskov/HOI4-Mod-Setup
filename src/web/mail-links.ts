// The two account mails link back to this page with a token in the query:
// https://hoi4factory.app/setup/?reset_token=<token> opens Reset password, and
// ?verify_token=<token> confirms the email address. The website's Sign in link
// is ?signin=1, which opens the account dialog. The page reads the query
// once on load and removes the query, so a reload or a shared address does not
// repeat it and the token does not stay in the address bar.

export type MailLink = { kind: "reset"; token: string } | { kind: "verify"; token: string } | { kind: "signin" };

/** The mail link in a query string, or null. URLSearchParams decodes percent-encoded tokens. */
export function readMailLink(search: string): MailLink | null {
  const query = new URLSearchParams(search);
  const reset = query.get("reset_token")?.trim();
  if (reset) return { kind: "reset", token: reset };
  const verify = query.get("verify_token")?.trim();
  if (verify) return { kind: "verify", token: verify };
  if (query.get("signin") === "1") return { kind: "signin" };
  return null;
}

let taken: { link: MailLink | null } | null = null;

/**
 * Reads the page's mail link once and removes the query from the address.
 * Later calls return the same link, so a component that renders twice (React's
 * strict mode does) still sees it.
 */
export function takeMailLink(location: Pick<Location, "search" | "pathname" | "hash"> = window.location, history: Pick<History, "replaceState"> = window.history): MailLink | null {
  if (taken) return taken.link;
  const link = readMailLink(location.search);
  taken = { link };
  if (link) history.replaceState(null, "", `${location.pathname}${location.hash}`);
  return link;
}

/** For tests: forget the link read so far. */
export function forgetMailLink(): void {
  taken = null;
}
