// Interface pieces the desktop app and the web edition both use.

import type { StatusTone } from "../types";

export function ChoiceIcon({ kind }: { kind: "plus" | "search" | "sparkle" | "circle" | "refresh" | "wrench" | "parts" }) {
  const paths = {
    refresh: <><path d="M19 12a7 7 0 1 1-2.05-4.95" /><path d="M19 5v4h-4" /></>,
    wrench: <><path d="M14.5 5.5a4 4 0 0 0-5.2 5.2L4.5 15.5l4 4 4.8-4.8a4 4 0 0 0 5.2-5.2l-2.6 2.6-2.8-.6-.6-2.8 2-3.2Z" /></>,
    parts: <><rect x="4.5" y="4.5" width="6" height="6" rx="1.2" /><rect x="13.5" y="4.5" width="6" height="6" rx="1.2" /><rect x="4.5" y="13.5" width="6" height="6" rx="1.2" /><path d="M16.5 13.5v6M13.5 16.5h6" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    search: <><circle cx="10.8" cy="10.8" r="5.6" /><path d="m15.1 15.1 4 4" /></>,
    sparkle: <><path d="m12 3 1.6 6.4L20 11l-6.4 1.6L12 19l-1.6-6.4L4 11l6.4-1.6L12 3Z" /></>,
    circle: <><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="2" /></>,
  };
  return <span className="choice-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[kind]}</svg></span>;
}

export function Metric({ label, value, tone }: { label: string; value: string; tone: StatusTone }) {
  return <div className={`metric metric-${tone}`}><span>{label}</span><strong>{value}</strong></div>;
}
