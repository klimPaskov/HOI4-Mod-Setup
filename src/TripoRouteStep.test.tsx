import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TripoRouteStep } from "./App";
import { tripoMcpCheck } from "./lib/tauri";
import { effectiveTripoRoute, installedTripoRoute, tripoClients, TRIPO_SIGN_IN } from "./tripo-route";
import type { WizardState } from "./types";

vi.mock("./lib/tauri", async () => {
  const actual = await vi.importActual<typeof import("./lib/tauri")>("./lib/tauri");
  return { ...actual, tripoMcpCheck: vi.fn() };
});

afterEach(() => {
  cleanup();
  vi.mocked(tripoMcpCheck).mockReset();
});

function stateFor(primary: string, additional: string[] = [], patch: Partial<WizardState> = {}): WizardState {
  return {
    primaryCodingEnvironment: primary,
    additionalCodingEnvironments: additional,
    identity: { projectRoot: "C:/mods/example" },
    ...patch,
  } as unknown as WizardState;
}

describe("Tripo route sub-step", () => {
  it("picks the MCP route by default with the spec's wording for both options", () => {
    render(<TripoRouteStep state={stateFor("claude_code")} update={vi.fn()} />);
    const mcp = screen.getByRole("radio", { name: /Tripo MCP \(recommended\)/ });
    const website = screen.getByRole("radio", { name: /Tripo website/ });
    expect(mcp).toBeChecked();
    expect(website).not.toBeChecked();
    expect(screen.getByText("The agent makes the model, rig and animations by direct tool calls. Uses Tripo credits for steps the website gives free.")).toBeInTheDocument();
    expect(screen.getByText(/^Cheaper\. Free preset animations and free retries\. The agent drives your browser \(Claude in Chrome\) or guides you\./)).toBeInTheDocument();
    expect(screen.getByText(/Slower, and needs Chrome/)).toBeInTheDocument();
  });

  it("states the cost difference honestly", () => {
    render(<TripoRouteStep state={stateFor("claude_code")} update={vi.fn()} />);
    expect(screen.getByText(/same Tripo credits/)).toBeInTheDocument();
    expect(screen.getByText(/Preset animations, free trials and free retries are free only on the website/)).toBeInTheDocument();
    expect(screen.getByText(/the MCP route can cost more credits/)).toBeInTheDocument();
  });

  it("shows the address, the sign-in line and the Claude Code notes on the MCP route", () => {
    render(<TripoRouteStep state={stateFor("claude_code", ["codex"])} update={vi.fn()} />);
    expect(screen.getByText("https://msapi.tripo3d.ai/mcp")).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Sign in to Tripo" });
    expect(within(list).getByText(/claude mcp login tripo/)).toBeInTheDocument();
    expect(within(list).getByText(/needs "type": "http" in the entry/)).toBeInTheDocument();
    expect(within(list).getByText(/reads Pending approval until you approve it in an interactive session/)).toBeInTheDocument();
    expect(within(list).getByText(/claude -p cannot sign in/)).toBeInTheDocument();
    expect(within(list).getByText(/codex mcp login tripo/)).toBeInTheDocument();
    expect(within(list).getByText(/only in a trusted project/)).toBeInTheDocument();
    expect(screen.getByText(/No key is stored/)).toBeInTheDocument();
  });

  it("records the website route, which writes nothing and hides the sign-in lines", () => {
    const update = vi.fn();
    const { rerender } = render(<TripoRouteStep state={stateFor("claude_code")} update={update} />);
    fireEvent.click(screen.getByRole("radio", { name: /Tripo website/ }));
    expect(update).toHaveBeenCalledWith({ tripoRoute: "website" });
    rerender(<TripoRouteStep state={stateFor("claude_code", [], { tripoRoute: "website" })} update={update} />);
    expect(screen.getByRole("radio", { name: /Tripo website/ })).toBeChecked();
    expect(screen.getByText(/Setup writes no Tripo MCP entry/)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Sign in to Tripo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Check" })).toBeNull();
  });

  it("puts an unsupported client on the website route and says why", () => {
    render(<TripoRouteStep state={stateFor("aider", ["qoder", "cline"])} update={vi.fn()} />);
    expect(screen.getByRole("radio", { name: /Tripo MCP/ })).toBeDisabled();
    expect(screen.getByRole("radio", { name: /Tripo website/ })).toBeChecked();
    const reasons = screen.getByRole("list", { name: "Clients on the website route" });
    expect(within(reasons).getByText(/has no remote MCP sign-in/)).toBeInTheDocument();
    expect(within(reasons).getByText(/has no tested Tripo MCP setup yet/)).toBeInTheDocument();
    expect(within(reasons).getByText(/Streamable HTTP server with OAuth on and no client id/)).toBeInTheDocument();
    expect(effectiveTripoRoute(stateFor("aider", ["qoder"], { tripoRoute: "mcp" }))).toBe("website");
  });

  it("keeps the MCP route for supported clients when an unsupported one is also ticked", () => {
    render(<TripoRouteStep state={stateFor("cursor", ["github_copilot"])} update={vi.fn()} />);
    expect(screen.getByRole("radio", { name: /Tripo MCP/ })).toBeChecked();
    expect(screen.getByText(/press Authenticate next to tripo/)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Clients on the website route" })).getByText(/has no tested Tripo MCP setup yet/)).toBeInTheDocument();
  });

  it("runs the two-level check and shows each state, with a confirmation for clients without a command", async () => {
    let resolve: (value: Awaited<ReturnType<typeof tripoMcpCheck>>) => void = () => {};
    vi.mocked(tripoMcpCheck).mockImplementation(() => new Promise((done) => { resolve = done; }));
    render(<TripoRouteStep state={stateFor("claude_code", ["cursor"])} update={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
    expect(tripoMcpCheck).toHaveBeenCalledWith("C:/mods/example", ["claude_code", "cursor"]);
    const busy = screen.getByRole("button", { name: "Checking Tripo…" });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute("aria-busy", "true");
    resolve({
      value: {
        reachability: { reachable: true, detail: "Tripo's server answered and asks for sign-in, as expected." },
        clients: [
          { clientId: "claude_code", state: "needs_authentication", detail: "Needs authentication. Sign in with the line above." },
          { clientId: "cursor", state: "manual", detail: "Open the MCP page and press Authenticate, then come back." },
        ],
      },
    });
    await waitFor(() => expect(screen.getByText("Tripo server reachable")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Check" })).toBeEnabled();
    expect(screen.getByText("Needs authentication")).toBeInTheDocument();
    expect(screen.getByText("Open the MCP page and press Authenticate, then come back.")).toBeInTheDocument();
    const confirm = screen.getByRole("checkbox", { name: /I signed in/ });
    expect(confirm).not.toBeChecked();
    fireEvent.click(confirm);
    expect(confirm).toBeChecked();
  });

  it("reports an unreachable server and a failed check", async () => {
    vi.mocked(tripoMcpCheck).mockResolvedValueOnce({ value: { reachability: { reachable: false, detail: "Tripo's server could not be reached from this computer." }, clients: [{ clientId: "codex", state: "connected", detail: "Connected." }] } });
    render(<TripoRouteStep state={stateFor("codex")} update={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
    await waitFor(() => expect(screen.getByText("Tripo server not reachable")).toBeInTheDocument());
    expect(screen.getByText("Connected")).toBeInTheDocument();
    vi.mocked(tripoMcpCheck).mockResolvedValueOnce({ value: null, error: "tripo-mcp-check stopped unexpectedly" });
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("tripo-mcp-check stopped unexpectedly"));
  });
});

describe("Tripo route helpers", () => {
  it("covers the ten clients Setup writes an entry for and no others", () => {
    expect(Object.keys(TRIPO_SIGN_IN).sort()).toEqual(["antigravity", "claude_code", "codex", "cursor", "gemini_cli", "grok_build", "kilo_code", "kiro", "opencode", "qwen_code"]);
    expect(tripoClients(stateFor("claude_code", ["qoder", "github_copilot", "kiro"]))).toEqual({ supported: ["claude_code", "kiro"], unsupported: ["qoder", "github_copilot"] });
  });

  it("derives the installed route from whether a tripo entry exists", () => {
    expect(installedTripoRoute(["claude_code"])).toBe("mcp");
    expect(installedTripoRoute([])).toBe("website");
  });
});
