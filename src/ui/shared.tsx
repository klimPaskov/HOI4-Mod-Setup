// Interface pieces the desktop app and the web edition both use.

import type { StatusTone } from "../types";
import { Icon } from "./Icon";

export function ChoiceIcon({ kind }: { kind: "plus" | "search" | "sparkle" | "circle" | "refresh" | "wrench" | "parts" }) {
  const names = { refresh: "refresh", wrench: "wrench", parts: "parts", plus: "newMod", search: "folderSearch", sparkle: "assistant", circle: "info" } as const;
  return <span className="choice-icon" aria-hidden="true"><Icon name={names[kind]} size={32} /></span>;
}

export function Metric({ label, value, tone }: { label: string; value: string; tone: StatusTone }) {
  return <div className={`metric metric-${tone}`}><span>{label}</span><strong>{value}</strong></div>;
}
