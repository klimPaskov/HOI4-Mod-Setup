// Closing the desktop window while Setup writes files. While active, the
// first close is held and the app says why; a second close within a short
// while closes the window. A Tauri window whose page listens for
// tauri://close-requested is kept open until the page closes it, so the guard
// listens only while files are written and stops listening before closing:
// the close then goes through as usual, with no extra window permission.

import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isTauriRuntime } from "./lib/tauri";

export const CLOSE_WARNING = "Setup is writing files. Closing now leaves the change half done; Setup offers to finish or undo it next time. Close again to quit anyway.";
/** How long a second close counts as meaning it. */
export const CLOSE_AGAIN_MS = 8000;

export interface ClosableWindow {
  listen(event: "tauri://close-requested", handler: () => void): Promise<() => void>;
  close(): Promise<void>;
}

/** Hold closes on win while active; onWarn shows or clears the warning. Returns the stop function. */
export function guardClose(win: ClosableWindow, onWarn: (message: string | null) => void, now: () => number = Date.now): () => void {
  let warnedAt: number | undefined;
  let stopped = false;
  let unlisten: (() => void) | undefined;
  const stop = () => {
    stopped = true;
    unlisten?.();
    unlisten = undefined;
  };
  void win.listen("tauri://close-requested", () => {
    if (warnedAt !== undefined && now() - warnedAt <= CLOSE_AGAIN_MS) {
      // Meant: stop holding the window and close it.
      stop();
      onWarn(null);
      void win.close();
      return;
    }
    warnedAt = now();
    onWarn(CLOSE_WARNING);
  }).then((remove) => {
    if (stopped) remove();
    else unlisten = remove;
  });
  return stop;
}

/** The close warning to show while active in the desktop app, or null. */
export function useCloseGuard(active: boolean): string | null {
  const [warning, setWarning] = useState<string | null>(null);
  useEffect(() => {
    if (!active || !isTauriRuntime()) {
      setWarning(null);
      return;
    }
    let win: ClosableWindow;
    try {
      win = getCurrentWindow() as unknown as ClosableWindow;
    } catch {
      return;
    }
    const stop = guardClose(win, setWarning);
    return () => {
      stop();
      setWarning(null);
    };
  }, [active]);
  return warning;
}
