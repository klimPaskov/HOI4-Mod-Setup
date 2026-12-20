// The celebration when a setup is done, shared by the desktop Ready screen and
// the web edition's ZIP-ready screen: one confetti burst of about 1.5 s over
// the page. Pure CSS with no inline styles (the web edition's CSP has no
// 'unsafe-inline'), a click-through overlay, and nothing at all under
// prefers-reduced-motion.

import { useEffect, useRef, useState } from "react";
import "./confetti.css";

/** How many pieces the burst throws; confetti.css places each one. */
export const CONFETTI_PIECES = 36;
/** How long the overlay stays on the page, in milliseconds. */
export const CONFETTI_MS = 1500;

/** Keys of the setups that have celebrated in this session. */
const celebrated = new Set<string>();

/** True when the person asked the system for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/**
 * Plays one burst when `play` turns true (or mounts true), never again on a
 * re-render. `once` names the completed setup: a burst with a key that has
 * already played this session is skipped, so coming back to the screen does
 * not celebrate a second time. Without a key, the burst plays again only after
 * `play` has been false.
 */
export function Confetti({ play, once }: { play: boolean; once?: string }) {
  const [showing, setShowing] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (!play) {
      started.current = false;
      return;
    }
    if (started.current) return;
    started.current = true;
    if (once !== undefined) {
      if (celebrated.has(once)) return;
      celebrated.add(once);
    }
    if (prefersReducedMotion()) return;
    setShowing(true);
  }, [play, once]);

  useEffect(() => {
    if (!showing) return;
    const timer = window.setTimeout(() => setShowing(false), CONFETTI_MS);
    return () => window.clearTimeout(timer);
  }, [showing]);

  if (!showing) return null;
  return (
    <div className="confetti" aria-hidden="true" data-testid="confetti">
      {Array.from({ length: CONFETTI_PIECES }, (_, index) => <span key={index} className="confetti-piece" />)}
    </div>
  );
}

/** Forget which setups celebrated; for tests. */
export function resetConfettiForTests(): void {
  celebrated.clear();
}
