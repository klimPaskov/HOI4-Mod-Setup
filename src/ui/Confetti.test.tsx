import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import css from "./confetti.css?raw";
import { CONFETTI_MS, Confetti } from "./Confetti";

function motion(reduce: boolean) {
  const matchMedia = (query: string) => ({ matches: reduce && query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal("matchMedia", matchMedia);
  window.matchMedia = matchMedia as never;
}

beforeEach(() => {
  vi.useFakeTimers();
  motion(false);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Confetti", () => {
  it("bursts once as a click-through overlay and leaves after about 1.5 s", () => {
    render(<Confetti play />);
    const overlay = screen.getByTestId("confetti");
    expect(overlay).toHaveClass("confetti-overlay");
    expect(overlay).toHaveAttribute("aria-hidden", "true");
    expect(overlay.querySelectorAll(".confetti-piece")).toHaveLength(90);
    expect(CONFETTI_MS).toBeGreaterThanOrEqual(1000);
    expect(CONFETTI_MS).toBeLessThanOrEqual(1600);
    act(() => { vi.advanceTimersByTime(CONFETTI_MS + 100); });
    expect(screen.queryByTestId("confetti")).toBeNull();
  });

  it("waits for play and does not replay on a re-render", () => {
    const { rerender } = render(<Confetti play={false} />);
    expect(screen.queryByTestId("confetti")).toBeNull();
    rerender(<Confetti play />);
    expect(screen.getByTestId("confetti")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(CONFETTI_MS + 100); });
    rerender(<Confetti play />);
    expect(screen.queryByTestId("confetti")).toBeNull();
  });

  it("is skipped under prefers-reduced-motion", () => {
    motion(true);
    render(<Confetti play />);
    expect(screen.queryByTestId("confetti")).toBeNull();
  });

  it("keeps its rules in a stylesheet, not an inline style element the web CSP refuses", () => {
    const { container } = render(<Confetti play />);
    expect(container.querySelector("style")).toBeNull();
    expect(css).toMatch(/\.confetti-overlay \{ position: fixed; inset: 0; z-index: 9999; overflow: hidden; pointer-events: none; \}/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.confetti-overlay \{ display: none; \} \}/);
  });
});
