// Tab stays inside an open window. Settings, the account window and the Help
// page share it, so the keyboard never walks into the page behind them.

import type { KeyboardEvent } from "react";

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex='-1'])";

/** The onKeyDown of a window's own element. */
export function keepFocusInside(event: KeyboardEvent<HTMLElement>): void {
  const root = event.currentTarget;
  if (event.key !== "Tab") return;
  const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((item) => item.offsetParent !== null || item === document.activeElement);
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  // The window itself can hold the focus (a page just opened): Shift+Tab from there also wraps.
  if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
