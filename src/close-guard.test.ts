import { describe, expect, it, vi } from "vitest";
import { CLOSE_AGAIN_MS, CLOSE_WARNING, guardClose, type ClosableWindow } from "./close-guard";

function fakeWindow() {
  let handler: (() => void) | undefined;
  const unlisten = vi.fn(() => { handler = undefined; });
  const win: ClosableWindow = {
    listen: vi.fn(async (_event, next) => { handler = next; return unlisten; }),
    close: vi.fn(async () => undefined),
  };
  return { win, unlisten, requestClose: () => handler?.() };
}

describe("closing the window while files are written", () => {
  it("holds the first close with a warning and closes on a second one soon after", async () => {
    const { win, unlisten, requestClose } = fakeWindow();
    const warn = vi.fn();
    let now = 1_000;
    guardClose(win, warn, () => now);
    await Promise.resolve();
    requestClose();
    expect(warn).toHaveBeenLastCalledWith(CLOSE_WARNING);
    expect(win.close).not.toHaveBeenCalled();
    now += CLOSE_AGAIN_MS - 1;
    requestClose();
    expect(unlisten).toHaveBeenCalled();
    expect(win.close).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenLastCalledWith(null);
  });

  it("asks again after a long pause, and lets go of the window when the work ends", async () => {
    const { win, unlisten, requestClose } = fakeWindow();
    const warn = vi.fn();
    let now = 0;
    const stop = guardClose(win, warn, () => now);
    await Promise.resolve();
    requestClose();
    now += CLOSE_AGAIN_MS + 1;
    requestClose();
    expect(win.close).not.toHaveBeenCalled();
    stop();
    expect(unlisten).toHaveBeenCalled();
  });
});
