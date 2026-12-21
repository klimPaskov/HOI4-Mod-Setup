import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import WebApp from "../web/WebApp";
import { HELP_HEADINGS, HELP_LINKS, HelpPage } from "./HelpPage";
import { ACCOUNT_PAGE } from "./accounts/openUrl";

const opened = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("./accounts/openUrl", async (original) => ({ ...(await original<typeof import("./accounts/openUrl")>()), openInBrowser: (url: string) => { opened.calls.push(url); } }));

afterEach(() => { cleanup(); opened.calls.length = 0; });

describe("Help page", () => {
  it("lists Discord, tutorials, docs, diagnostics and problem reports in that order", () => {
    render(<HelpPage onBack={vi.fn()} diagnostics={<button type="button">Copy diagnostics</button>} />);
    expect(screen.getByRole("heading", { level: 1, name: "HOI4 Agentic Setup Help" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Get help fast" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chat with ChaosX Bot" })).toHaveClass("button", "primary");
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual([...HELP_HEADINGS]);
    expect(screen.getByText("Link Discord so ChaosX Bot knows where you got stuck")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Link Discord" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy diagnostics" })).toBeInTheDocument();
    // The problem report is the last item.
    const last = screen.getAllByRole("region").at(-1);
    expect(last).toHaveAccessibleName("Report a problem");
  });

  it("links to the tutorials, the docs, the docs home, the invite and the issues", () => {
    render(<HelpPage onBack={vi.fn()} />);
    for (const href of [HELP_LINKS.discord, HELP_LINKS.tutorials, HELP_LINKS.docsHome, HELP_LINKS.issues]) {
      const link = screen.getAllByRole("link").find((candidate) => candidate.getAttribute("href") === href);
      expect(link, href).toBeTruthy();
      fireEvent.click(link!);
    }
    expect(opened.calls).toEqual([HELP_LINKS.discord, HELP_LINKS.tutorials, HELP_LINKS.docsHome, HELP_LINKS.issues]);
  });

  it("opens the account page from Link Discord when there is no account session", () => {
    render(<HelpPage onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Link Discord" }));
    expect(opened.calls).toEqual([ACCOUNT_PAGE]);
  });

  it("opens the chat in the app from its button", () => {
    const open = vi.fn();
    window.ChaosXChat = { init: vi.fn(), open, close: vi.fn() };
    render(<HelpPage onBack={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Chat with ChaosX Bot" }));
    expect(open).toHaveBeenCalled();
    expect(opened.calls).toEqual([]);
    delete window.ChaosXChat;
  });

  it("leaves out Copy diagnostics when none is given, and Back and Escape close it", () => {
    const back = vi.fn();
    render(<HelpPage onBack={back} />);
    expect(screen.queryByRole("heading", { name: "Copy diagnostics" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(back).toHaveBeenCalledTimes(2);
  });

  it("opens from the desktop title bar and closes with Back", () => {
    render(<App />);
    expect(screen.queryByRole("dialog", { name: "Help" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    expect(screen.getByRole("dialog", { name: "Help" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy diagnostics" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByRole("dialog", { name: "Help" })).toBeNull();
  });

  it("opens from the web edition's Help, with Copy diagnostics", () => {
    render(<WebApp />);
    fireEvent.click(screen.getAllByRole("button", { name: "Help" })[0]);
    expect(screen.getByRole("dialog", { name: "Help" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy diagnostics" })).toHaveClass("button", "secondary");
  });
});
