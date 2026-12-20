// The fallback every browser sign-in shows: the sign-in page's link with Open
// and Copy link, for when the browser did not come up. The link is shown as
// text the user can also select; nothing secret is in it (the code and the
// token arrive later, on the sign-in program's own local address).

import { useEffect, useState } from "react";

async function browserCopy(text: string) {
  await navigator.clipboard.writeText(text);
}

export function SignInLink({ url, site, onOpen, openLabel = "Open sign-in page", note, copyText = browserCopy }: {
  url: string;
  /** Who the page belongs to, for the line above the link ("Google"). */
  site: string;
  /** Open the page again; without it only Copy link is offered. */
  onOpen?: () => void;
  openLabel?: string;
  /** A result line under the buttons, such as why the page did not open. */
  note?: string | null;
  copyText?: (text: string) => Promise<void>;
}) {
  const [status, setStatus] = useState("");
  const copy = async () => {
    try {
      await copyText(url);
      setStatus("Link copied. Paste it into your browser's address bar.");
    } catch {
      setStatus("Copying was blocked. Select the link and copy it.");
    }
  };
  return <div className="sign-in-link" role="group" aria-label={`${site} sign-in link`}>
    <p className="muted">Browser didn't open? Open the {site} sign-in page, or copy its link into your browser.</p>
    <code className="sign-in-link-text" title={url}>{url}</code>
    <div className="button-row">
      {onOpen && <button type="button" className="button secondary" onClick={onOpen}>{openLabel}</button>}
      <button type="button" className="text-button" onClick={() => void copy()}>Copy link</button>
    </div>
    {note && <p className="muted" role="note">{note}</p>}
    <span className="visually-hidden" aria-live="polite">{status}</span>
    {status && <small className="muted copy-status" aria-hidden="true">{status}</small>}
  </div>;
}

/** The link of a sign-in that waits in the app (OpenRouter), read while it is
 * pending. */
export function PendingSignInLink({ pending, site, read, pollMs = 1_000 }: {
  pending: boolean;
  site: string;
  read: () => Promise<string | null>;
  pollMs?: number;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!pending) { setUrl(null); return; }
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const next = await read();
      if (!active) return;
      if (next) { setUrl(next); return; }
      timer = setTimeout(() => void poll(), pollMs);
    };
    void poll();
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [pending]);
  return pending && url ? <SignInLink url={url} site={site} /> : null;
}
