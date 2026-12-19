import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandBlock } from "./DoneStep";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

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
