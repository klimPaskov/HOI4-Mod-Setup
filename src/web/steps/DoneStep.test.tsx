import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DoneStep, { CommandBlock, formatSize, resetCelebrationForTests } from "./DoneStep";
import { nextSteps } from "../next-steps";

const checks = [{ id: "client.claude_code", label: "Claude Code", state: "action" as const, detail: "Open the folder." }];

function renderDone(props: Partial<Parameters<typeof DoneStep>[0]> = {}) {
  return render(<DoneStep kind="new" removal={false} layout="overlay" projectId="iron_dawn" folderName={null} checks={checks} platform="macos" steps={nextSteps("macos", checks)} onBack={() => undefined} onDownloadAgain={() => undefined} onLauncher={null} modName="Iron Dawn" clientId="claude_code" clientLabel="Claude Code" {...props} />);
}

beforeEach(() => {
  resetCelebrationForTests();
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("CommandBlock", () => {
  const command = "cd \"$env:USERPROFILE\\Documents\\Paradox Interactive\\Hearts of Iron IV\\mod\\iron_dawn\"; claude";

  it("says under the box that a long Windows command scrolls sideways, and ties the line to the command", () => {
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
    render(<CommandBlock text={command} />);
    const code = screen.getByText(command);
    expect(code).toHaveAttribute("tabindex", "0");
    expect(code.closest(".web-command-wrap")).toHaveClass("is-scrollable");
    const hint = screen.getByText(/Scroll sideways to see the whole command, or use Copy\./);
    expect(code.getAttribute("aria-describedby")).toBe(hint.id);
  });

  it("shows no cue when the whole command fits", () => {
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(300);
    render(<CommandBlock text={command} />);
    expect(screen.queryByText(/Scroll sideways/)).toBeNull();
    expect(screen.getByText(command)).not.toHaveAccessibleDescription();
  });
});

describe("DoneStep celebration", () => {
  it("shows the success hero, the primary Download ZIP with file and size, and the Next line", () => {
    renderDone({ zipName: "iron_dawn.zip", zipSize: 4096 });
    expect(screen.getByRole("heading", { name: "Iron Dawn is ready" })).toBeInTheDocument();
    expect(screen.getByText(/The ZIP holds the mod folder/)).toBeInTheDocument();
    const download = screen.getByRole("button", { name: "Download ZIP" });
    expect(download).toHaveClass("primary");
    expect(screen.getByText("iron_dawn.zip · 4 KB")).toBeInTheDocument();
    expect(screen.getByText(/unzip it and open it in Claude Code/)).toBeInTheDocument();
    expect(screen.getByTestId("confetti")).toBeInTheDocument();
  });

  it("celebrates once per setup and not when the screen is visited again", () => {
    const first = renderDone({ zipName: "iron_dawn.zip", zipSize: 4096 });
    expect(screen.getByTestId("confetti")).toBeInTheDocument();
    first.unmount();
    renderDone({ zipName: "iron_dawn.zip", zipSize: 4096 });
    expect(screen.queryByTestId("confetti")).toBeNull();
  });

  it("skips the burst under prefers-reduced-motion", () => {
    const matchMedia = (query: string) => ({ matches: query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} });
    vi.stubGlobal("matchMedia", matchMedia);
    window.matchMedia = matchMedia as never;
    renderDone({ zipName: "iron_dawn.zip", zipSize: 4096 });
    expect(screen.queryByTestId("confetti")).toBeNull();
  });

  it("formats file sizes for people", () => {
    expect(formatSize(512)).toBe("512 bytes");
    expect(formatSize(4096)).toBe("4 KB");
    expect(formatSize(20 * 1024)).toBe("20 KB");
    expect(formatSize(2.5 * 1024 * 1024)).toBe("2.5 MB");
  });
});
