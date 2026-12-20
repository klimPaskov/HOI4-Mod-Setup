import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import css from "./confetti.css?raw";
import { CONFETTI_MS, CONFETTI_PIECES, Confetti, resetConfettiForTests } from "./Confetti";

function motion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduce && query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} }));
  window.matchMedia = globalThis.matchMedia;
}

beforeEach(() => {
  vi.useFakeTimers();
  resetConfettiForTests();
  motion(false);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Confetti", () => {
  it("bursts once, as a click-through overlay, and leaves after about 1.5 s", () => {
    render(<Confetti play />);
    const overlay = screen.getByTestId("confetti");
    expect(overlay).toHaveAttribute("aria-hidden", "true");
    expect(overlay.querySelectorAll(".confetti-piece")).toHaveLength(CONFETTI_PIECES);
    expect(CONFETTI_MS).toBeGreaterThanOrEqual(1000);
    expect(CONFETTI_MS).toBeLessThanOrEqual(1600);
    act(() => { vi.advanceTimersByTime(CONFETTI_MS); });
    expect(screen.queryByTestId("confetti")).toBeNull();
  });

  it("waits for play and does not replay on a re-render", () => {
    const { rerender } = render(<Confetti play={false} />);
    expect(screen.queryByTestId("confetti")).toBeNull();
    rerender(<Confetti play />);
    expect(screen.getByTestId("confetti")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(CONFETTI_MS); });
    rerender(<Confetti play />);
    expect(screen.queryByTestId("confetti")).toBeNull();
  });

  it("plays once per completed setup, not when the screen is visited again", () => {
    const first = render(<Confetti play once="setup-1" />);
    expect(screen.getByTestId("confetti")).toBeInTheDocument();
    first.unmount();
    render(<Confetti play once="setup-1" />);
    expect(screen.queryByTestId("confetti")).toBeNull();
    cleanup();
    render(<Confetti play once="setup-2" />);
    expect(screen.getByTestId("confetti")).toBeInTheDocument();
  });

  it("is skipped under prefers-reduced-motion", () => {
    motion(true);
    render(<Confetti play />);
    expect(screen.queryByTestId("confetti")).toBeNull();
  });

  it("styles every piece in CSS, takes no clicks, and hides under reduced motion there too", () => {
    expect(css).toMatch(/\.confetti \{[^}]*pointer-events: none/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.confetti \{ display: none; \}/);
    for (let index = 1; index <= CONFETTI_PIECES; index += 1) expect(css).toContain(`.confetti-piece:nth-child(${index}) {`);
  });
});
