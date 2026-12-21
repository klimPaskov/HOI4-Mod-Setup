// A short confetti burst for a finished setup, shared by the desktop app and
// the web edition. Pure CSS animation, no dependency: an overlay that ignores
// the pointer, plays once per mount when `play` turns true, removes itself
// after about 1.5 seconds and never plays when the system asks for reduced motion.

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import "./confetti.css";

export const CONFETTI_MS = 1500;
const PIECES = 90;
const COLORS = ["#48d39a", "#5d89ff", "#a98bff", "#ffc857", "#ff6f91", "#7ee0ff"];

function reducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** One burst when `play` becomes true; nothing on later renders of the same mount. */
export function Confetti({ play }: { play: boolean }) {
  const played = useRef(false);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!play || played.current) return;
    played.current = true;
    if (!reducedMotion()) setVisible(true);
  }, [play]);
  // Its own effect, so a re-run of the one above (React's strict mode) cannot cancel the removal.
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setVisible(false), CONFETTI_MS + 100);
    return () => clearTimeout(timer);
  }, [visible]);
  const pieces = useMemo(() => Array.from({ length: PIECES }, (_, index) => ({
    "--x": `${Math.random() * 100}%`,
    "--w": `${6 + Math.random() * 6}px`,
    "--h": `${8 + Math.random() * 8}px`,
    "--c": COLORS[index % COLORS.length],
    "--d": `${900 + Math.random() * 600}ms`,
    "--delay": `${Math.random() * 250}ms`,
    "--drift": `${(Math.random() - 0.5) * 240}px`,
    "--spin": `${(Math.random() - 0.5) * 1080}deg`,
  }) as CSSProperties), [visible]);
  if (!visible) return null;
  return <div className="confetti-overlay" aria-hidden="true" data-testid="confetti">
    {pieces.map((style, index) => <span key={index} className="confetti-piece" style={style} />)}
  </div>;
}
