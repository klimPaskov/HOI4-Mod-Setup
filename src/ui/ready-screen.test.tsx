// The Ready screen as the owner asked for it: Open in <client> on the title's
// row with nothing bulky under it, the readiness checks as one even list with
// Show all, and one confetti burst for a finished first run.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AGENT_START_TIMEOUT_MS, Ready, ReadinessCheckList, initialState, resetCelebrations } from "../App";
import { openInCodingEnvironment } from "../lib/tauri";
import type { ReadinessReport, WizardState } from "../types";
import { AgentLaunch } from "./agent-launch";
import { Confetti, CONFETTI_MS } from "./Confetti";
import confettiCss from "./confetti.css?raw";

vi.mock("../lib/tauri", async () => {
  const actual = await vi.importActual<typeof import("../lib/tauri")>("../lib/tauri");
  return { ...actual, openInCodingEnvironment: vi.fn() };
});

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
beforeEach(() => resetCelebrations());

const finished = {
  ...initialState,
  screen: "ready",
  identity: { ...initialState.identity, displayName: "Atlantis Rising", projectRoot: "C:\\mods\\atlantis" },
  primaryCodingEnvironment: "codex",
  additionalCodingEnvironments: [],
  readiness: { openInCodex: true, coreReady: true, blockingCheckIds: [], checks: [] },
} as unknown as WizardState;

function checks(count: number, failing: Array<{ id: string; label: string; blocking: boolean; message: string }> = []): ReadinessReport["checks"] {
  return [
    ...Array.from({ length: count }, (_, index) => ({ id: `check.${index}`, label: `Check ${index + 1}`, status: "pass", blocking: false, message: "" })),
    ...failing.map((check) => ({ ...check, status: "block" })),
  ];
}

describe("Ready hero", () => {
  it("puts Open in <client> on the title row, to the right of the title and its line", () => {
    render(<Ready state={finished} update={vi.fn()} onMaintenance={vi.fn()} />);
    const title = screen.getByRole("heading", { name: "Start building Atlantis Rising" });
    const open = screen.getByRole("button", { name: /^Open in Codex/ });
    const row = title.closest(".agent-launch-head") as HTMLElement;
    expect(row).not.toBeNull();
    expect(row).toContainElement(open);
    // The lead comes first in the row, the action after it.
    expect(row.querySelector(".agent-launch-lead")?.compareDocumentPosition(open) ?? 0).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    // Nothing bulky under the row while nothing needs saying.
    expect(document.querySelector(".agent-launch-below")).toBeNull();
    expect(screen.queryByText(/starts in its own window/)).not.toBeInTheDocument();
    expect(screen.queryByText(/found on this computer/)).not.toBeInTheDocument();
    // The only Check again is inside Readiness details, not in the hero.
    expect(within(row.closest(".agent-launch-hero") as HTMLElement).queryByRole("button", { name: "Check again" })).not.toBeInTheDocument();
    // Agent settings stays reachable as a small button in the row, with its name and tooltip.
    expect(within(row).getByText("Agent settings", { selector: "summary *" })).toBeInTheDocument();
    const gear = within(row).getByTitle("Agent settings");
    expect(gear).toHaveTextContent("Agent settings");
  });

  it("puts no dot between the links for a missing client, so a wrapped line does not end with one", () => {
    render(<Ready state={{ ...finished, clientsOnComputer: [], readiness: null } as WizardState} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(document.querySelector(".agent-launch-missing")).not.toHaveTextContent("·");
  });

  it("leads with Get <client>, then Check again, when the client was not found", () => {
    render(<Ready state={{ ...finished, clientsOnComputer: [] } as WizardState} update={vi.fn()} onMaintenance={vi.fn()} />);
    const actions = document.querySelector(".agent-launch-actions") as HTMLElement;
    const get = within(actions).getByRole("link", { name: /Get Codex/ });
    expect(get).toHaveAttribute("href", "https://developers.openai.com/codex/cli");
    expect(get).toHaveClass("button", "primary");
    const again = within(actions).getByRole("button", { name: "Check again" });
    expect(get.compareDocumentPosition(again)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(document.querySelector(".agent-launch-below")).toHaveTextContent("Codex was not found on this computer.");
    // Open stays available, quietly: the client may be a copy Setup cannot see.
    const open = screen.getByRole("button", { name: "Open in Codex anyway" });
    expect(open).toBeEnabled();
    expect(open).not.toHaveClass("primary");
    expect(screen.getByText("Get Codex, then tell the agent what to build.")).toBeInTheDocument();
    expect(document.querySelector(".agent-launch")).toHaveAttribute("data-client-found", "false");
  });

  it("gives the Open button back with a reason when a start does not answer", async () => {
    vi.useFakeTimers();
    vi.mocked(openInCodingEnvironment).mockReturnValue(new Promise(() => undefined));
    render(<Ready state={{ ...finished, clientsOnComputer: ["codex"] } as WizardState} update={vi.fn()} onMaintenance={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Open in Codex/ }));
    expect(screen.getByRole("button", { name: "Opening Codex…" })).toBeDisabled();
    // The check before a start can take a minute. That is no failure, so the button stays busy and the line says what happens.
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(screen.getByRole("button", { name: "Opening Codex…" })).toBeDisabled();
    expect(screen.getByText("Setup is checking the mod before it opens Codex. This can take a minute.")).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(AGENT_START_TIMEOUT_MS); });
    expect(screen.getByRole("button", { name: /^Open in Codex/ })).toBeEnabled();
    expect(screen.getByText(/Codex did not start within 3 minutes/)).toBeInTheDocument();
  });

  it("says nothing about the client when it was found", () => {
    render(<Ready state={{ ...finished, clientsOnComputer: ["codex"] } as WizardState} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(document.querySelector(".agent-launch")).toHaveAttribute("data-client-found", "true");
    expect(screen.queryByText(/not found/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Get Codex/ })).not.toBeInTheDocument();
  });

  it("shows why Open waits under the row while the checks run", () => {
    render(<Ready state={{ ...finished, readiness: null } as WizardState} update={vi.fn()} onMaintenance={vi.fn()} />);
    const open = screen.getByRole("button", { name: /^Open in Codex/ });
    expect(open).toBeDisabled();
    expect(open).toHaveAccessibleDescription("Setup is still checking the installed files.");
  });

  it("moves the start under the row to the command to run by hand when the client cannot be started", () => {
    render(<AgentLaunch lead={<h2>Start building</h2>} clientLabel="Codex" onOpen={vi.fn()} permissions manual={{ command: "codex", reason: "Setup cannot start Codex here." }} />);
    expect(screen.queryByRole("button", { name: /^Open in Codex/ })).not.toBeInTheDocument();
    const below = document.querySelector(".agent-launch-below") as HTMLElement;
    expect(within(below).getByRole("status")).toHaveTextContent("Setup cannot start Codex here.");
    expect(within(below).getByRole("button", { name: "Copy command" })).toBeInTheDocument();
  });

  it("keeps a start result and its follow-up under the row", () => {
    render(<AgentLaunch lead={<h2>Start building</h2>} clientLabel="Codex" onOpen={vi.fn()} permissions statusMessage="Codex could not be started." followUp={<button type="button">Repair</button>} />);
    const below = document.querySelector(".agent-launch-below") as HTMLElement;
    expect(within(below).getByRole("status")).toHaveTextContent("Codex could not be started.");
    expect(within(below).getByRole("button", { name: "Repair" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Open in Codex/ }).closest(".agent-launch-head")).not.toBeNull();
  });

  it("keeps the panel form unchanged outside the completion screen", () => {
    render(<AgentLaunch clientLabel="Codex" onOpen={vi.fn()} permissions found onCheckAgain={vi.fn()} onPermissionsChange={vi.fn()} />);
    expect(screen.getByText("Codex: found on this computer.")).toBeInTheDocument();
    expect(screen.getByText("The agent runs commands on this computer without asking each time.")).toBeInTheDocument();
    expect(screen.getByText("Agent settings", { selector: "summary" })).toBeInTheDocument();
  });
});

describe("Readiness details", () => {
  it("lists every check as label and status on one row, opens on five and expands in place", () => {
    render(<ReadinessCheckList title="Every check" titleId="t" checks={checks(13)} />);
    expect(screen.getByText("All 13 checks passed")).toBeInTheDocument();
    const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-check-id]"));
    expect(rows).toHaveLength(13);
    for (const row of rows) {
      // One row: the label, then the status, in the same element; no label above a status line.
      expect(row).toHaveClass("check-row");
      expect(row.children[0].tagName).toBe("STRONG");
      expect(row.children[1]).toHaveClass("status");
    }
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    const toggle = screen.getByRole("button", { name: "Show all 13 checks" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("listitem")).toHaveLength(13);
    expect(toggle).toHaveTextContent("Show fewer");
  });

  it("puts the checks that need something first, with their reason, and counts them in the summary", () => {
    const message = "Install Python from python.org, then choose Repair.";
    render(<ReadinessCheckList title="Every check" titleId="t" checks={checks(8, [{ id: "mcp.hoi4", label: "HOI4 MCP route", blocking: true, message }])} />);
    expect(screen.getByText("1 of 9 checks need attention")).toBeInTheDocument();
    const first = screen.getAllByRole("listitem")[0];
    expect(first).toHaveTextContent("HOI4 MCP route");
    expect(first).toHaveTextContent("Action needed");
    expect(first).toHaveTextContent(message);
    expect(first.querySelector("[data-check-id]")).toHaveAttribute("data-check-status", "Action needed");
  });

  it("needs no Show all for a short list", () => {
    render(<ReadinessCheckList title="Every check" titleId="t" checks={checks(4)} />);
    expect(screen.queryByRole("button", { name: /Show all/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });

  it("splits the details into two columns of matching weight on the Ready screen", () => {
    render(<Ready state={{ ...finished, readiness: { ...finished.readiness!, checks: checks(14) } } as WizardState} update={vi.fn()} onMaintenance={vi.fn()} />);
    fireEvent.click(screen.getByText("Readiness details"));
    expect(screen.getByRole("heading", { name: "Overview" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Every check" })).toBeInTheDocument();
    expect(screen.getByText("All 14 checks passed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show all 14 checks" })).toHaveAttribute("aria-expanded", "false");
    expect(document.querySelector(".manifest-details")).toBeNull();
  });
});

describe("confetti", () => {
  it("plays once on a successful first run and is gone after about 1.5 s", () => {
    vi.useFakeTimers();
    const { rerender } = render(<Ready state={finished} update={vi.fn()} onMaintenance={vi.fn()} />);
    const overlay = screen.getByTestId("confetti");
    expect(overlay).toHaveAttribute("aria-hidden", "true");
    expect(overlay).toHaveClass("confetti-overlay");
    rerender(<Ready state={{ ...finished }} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.getAllByTestId("confetti")).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(CONFETTI_MS + 200); });
    expect(screen.queryByTestId("confetti")).not.toBeInTheDocument();
    // A re-render does not bring it back.
    rerender(<Ready state={{ ...finished }} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.queryByTestId("confetti")).not.toBeInTheDocument();
  });

  it("does not replay when the user comes back to Ready", () => {
    const first = render(<Ready state={finished} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.getByTestId("confetti")).toBeInTheDocument();
    first.unmount();
    render(<Ready state={finished} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.queryByTestId("confetti")).not.toBeInTheDocument();
  });

  it("does not play on a Manage result, while the checks run, or when a check failed", () => {
    const managed = { ...finished, maintenanceMode: "repair", maintenanceResult: { mode: "repair", version: "v1.0.0", added: 1, updated: 2, removed: 0, kept: 0 } } as unknown as WizardState;
    const view = render(<Ready state={managed} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.queryByTestId("confetti")).not.toBeInTheDocument();
    view.unmount();
    resetCelebrations();
    const checking = render(<Ready state={{ ...finished, readiness: null } as WizardState} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.queryByTestId("confetti")).not.toBeInTheDocument();
    checking.unmount();
    render(<Ready state={{ ...finished, readiness: { ...finished.readiness!, coreReady: false } } as WizardState} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.queryByTestId("confetti")).not.toBeInTheDocument();
  });

  it("plays once the checks finish, if they pass", () => {
    const view = render(<Ready state={{ ...finished, readiness: null } as WizardState} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.queryByTestId("confetti")).not.toBeInTheDocument();
    view.rerender(<Ready state={finished} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.getByTestId("confetti")).toBeInTheDocument();
  });

  it("skips the burst when the system asks for reduced motion", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    render(<Confetti play />);
    expect(screen.queryByTestId("confetti")).not.toBeInTheDocument();
  });

  it("ignores the pointer", () => {
    // Shared Confetti keeps its styles in confetti.css (no inline styles, so the web CSP holds).
    expect(confettiCss).toMatch(/\.confetti-overlay \{[^}]*pointer-events: none/);
  });
});
