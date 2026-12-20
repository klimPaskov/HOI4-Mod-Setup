// Keyboard shortcuts both editions share. Enter continues, the way a form
// submits, when the step's primary action is a plain move forward and enabled;
// Alt+Left and Alt+Right (Cmd+[ and Cmd+] on macOS) go back and forward like
// a browser. The buttons they press carry data-wizard-primary and
// data-wizard-back, so a shortcut can never do what the screen does not offer.

import { useEffect, useRef } from "react";

export type WizardKey = "continue" | "back" | "forward";

interface KeyLike {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  repeat?: boolean;
  isComposing?: boolean;
  defaultPrevented?: boolean;
  target: EventTarget | null;
}

/** Controls where Enter already means something of its own. */
const ENTER_OWNERS = "textarea, select, button, a[href], summary, [contenteditable=''], [contenteditable='true'], [role=button], [role=link], [role=checkbox], [role=radio], [role=switch], [role=option], [role=combobox], [role=menuitem], form";
const KEEP_INPUT_ENTER = new Set(["checkbox", "radio", "file", "button", "submit", "reset", "range", "color", "image"]);
/** Places the wizard's shortcuts never reach: dialogs, the Help page and the chat. */
const OUTSIDE = "dialog, [role=dialog], [aria-modal=true], .cx-root, .help-page";

/** Whether this computer is a Mac, where Cmd+[ and Cmd+] are back and forward. */
export function isMac(): boolean {
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? "";
  return /mac/i.test(platform);
}

/** The wizard action a key press asks for, or null when it belongs to something else. */
export function wizardKeyAction(event: KeyLike, mac = isMac()): WizardKey | null {
  if (event.defaultPrevented || event.isComposing) return null;
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest(OUTSIDE)) return null;
  if (mac ? event.metaKey && !event.altKey && !event.ctrlKey : event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
    if (mac ? event.key === "[" : event.key === "ArrowLeft") return "back";
    if (mac ? event.key === "]" : event.key === "ArrowRight") return "forward";
    return null;
  }
  if (event.key !== "Enter" || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  if (target?.closest(ENTER_OWNERS)) return null;
  if (target instanceof HTMLInputElement && KEEP_INPUT_ENTER.has(target.type)) return null;
  return "continue";
}

/** Press the enabled button a shortcut stands for; false when there is none. */
export function pressWizardButton(attribute: "data-wizard-primary" | "data-wizard-back"): boolean {
  const button = document.querySelector<HTMLButtonElement>(`[${attribute}]`);
  if (!button || button.disabled || button.getAttribute("aria-disabled") === "true") return false;
  button.click();
  return true;
}

/**
 * The wizard's shortcuts while enabled: Enter presses data-wizard-primary,
 * Back presses data-wizard-back, and forward calls onForward (a step already
 * visited), which returns false when there is none.
 */
export function useWizardKeys(enabled: boolean, onForward: () => boolean): void {
  const forward = useRef(onForward);
  forward.current = onForward;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      // A modal dialog anywhere on the page keeps the keys to itself.
      if (document.querySelector("dialog[open], [aria-modal=true]")) return;
      const action = wizardKeyAction(event);
      if (!action) return;
      const handled = action === "continue" ? pressWizardButton("data-wizard-primary")
        : action === "back" ? pressWizardButton("data-wizard-back")
          : forward.current();
      if (handled) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

/** Bring a new step into view: its content from the top, focus on its heading. */
export function showStepStart(heading: HTMLElement | null, scroller?: HTMLElement | null): void {
  (scroller ?? heading?.closest<HTMLElement>(".content-scroll"))?.scrollTo?.({ top: 0 });
  if (!heading) return;
  heading.focus({ preventScroll: true });
  // Where the whole page scrolls (the web edition inside the website), the heading is brought into view as well.
  const box = heading.getBoundingClientRect?.();
  if (box && (box.top < 0 || box.bottom > window.innerHeight)) heading.scrollIntoView?.({ block: "nearest" });
}
