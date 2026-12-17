import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TripoRouteStep } from "./App";
import { tripoMcpCheck } from "./lib/tauri";
import { effectiveTripoRoute, installedTripoRoute, KIT_MCP_ROUTE_FILE, kitShipsTripoMcp, tripoCheckLabel, tripoCheckTone, tripoClients, tripoSignInConfirmed, TRIPO_SIGN_IN, tripoSignInLine, withoutTripoRoute } from "./tripo-route";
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

  it("offers only the website route when the kit has no MCP route", () => {
    const kit = (files: string[]) => ({ components: [{ id: "workflow.3d", expected_files: files.map((path) => ({ path })) }] });
    const without = stateFor("claude_code", [], { manifestPreview: kit([".tools/3d_pipeline/lib/tripo.py"]) } as unknown as Partial<WizardState>);
    render(<TripoRouteStep state={without} update={vi.fn()} />);
    expect(screen.getByRole("radio", { name: /Tripo MCP/ })).toBeDisabled();
    expect(screen.getByRole("radio", { name: /Tripo website/ })).toBeChecked();
    expect(screen.getByText(/This version of the kit has only the website route/)).toBeInTheDocument();
    expect(effectiveTripoRoute({ ...without, tripoRoute: "mcp" })).toBe("website");
    const withRoute = stateFor("claude_code", [], { manifestPreview: kit([KIT_MCP_ROUTE_FILE]) } as unknown as Partial<WizardState>);
    expect(effectiveTripoRoute(withRoute)).toBe("mcp");
    expect(kitShipsTripoMcp(undefined)).toBe(true);
  });

  it("states the cost difference honestly", () => {
    render(<TripoRouteStep state={stateFor("claude_code")} update={vi.fn()} />);
    // The tripo-mcp lane's measured figure, in at most two sentences.
    const note = screen.getByText(/^Measured on 5 December 2026, the Tripo MCP charged about two thirds of Tripo's listed prices\./);
    expect(note).toHaveTextContent(/The website stays cheaper for animated units, because preset clips, free trials and free retries are free only there, while each preset clip is a paid retarget on the MCP\.$/);
    expect(note.textContent?.split(". ").length).toBe(2);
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
    expect(screen.getByText(/and stores no key\./)).toBeInTheDocument();
  });

  it("on a new install says to sign in after the install, with no Check yet", () => {
    render(<TripoRouteStep state={stateFor("claude_code", ["codex", "cursor"])} update={vi.fn()} />);
    const list = screen.getByRole("list", { name: "Sign in to Tripo" });
    for (const item of Array.from(list.querySelectorAll("li[data-client]"))) {
      expect(item.querySelector(".tripo-sign-in-line")).toHaveTextContent(/^After the install, sign in to Tripo: .*, then press Check on the last screen\.$/);
    }
    expect(list).not.toHaveTextContent(/Now sign in/);
    expect(screen.getByText(/After the install you sign in once per client/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Check" })).toBeNull();
    // The command is set in mono.
    expect(list.querySelector('li[data-client="codex"] code')).toHaveTextContent("codex mcp login tripo");
  });

  it("gives each client one plain line and keeps the technical notes behind Details", () => {
    render(<TripoRouteStep state={stateFor("claude_code", ["gemini_cli"], { existingInstallationDetected: true })} update={vi.fn()} />);
    const list = screen.getByRole("list", { name: "Sign in to Tripo" });
    const claude = list.querySelector('li[data-client="claude_code"]') as HTMLElement;
    const gemini = list.querySelector('li[data-client="gemini_cli"]') as HTMLElement;
    expect(claude.querySelector(".tripo-sign-in-line")).toHaveTextContent("Open a terminal in the mod folder and run claude mcp login tripo. Your browser opens. Approve, then press Check.");
    // Where the entry exists, every line starts with the verb and ends with
    // Check, without repeating the "Sign in to Tripo" title.
    for (const item of Array.from(list.querySelectorAll("li[data-client]"))) {
      expect(item.querySelector(".tripo-sign-in-line")).toHaveTextContent(/^[A-Z][^:]*, then press Check\.$/);
      expect(item).not.toHaveTextContent(/sign in to Tripo:/i);
    }
    expect(screen.getByText(/Sign in once per client below/)).toBeInTheDocument();
    const claudeDetails = claude.querySelector("details") as HTMLElement;
    expect(within(claudeDetails).getByText("Details")).toBeInTheDocument();
    expect(claudeDetails).not.toHaveAttribute("open");
    expect(claudeDetails).toHaveTextContent(/"type": "http"/);
    expect(claudeDetails).toHaveTextContent(/Pending approval/);
    expect(claudeDetails).toHaveTextContent("Personal Tripo accounts only. Team accounts are not supported yet.");
    // The plain line itself carries no jargon.
    expect(claude.querySelector(".tripo-sign-in-line")).not.toHaveTextContent(/Pending approval|"type"|claude -p/);
    const geminiDetails = gemini.querySelector("details") as HTMLElement;
    expect(geminiDetails).toHaveTextContent("Sign-in needs a browser on this computer, not over SSH.");
    expect(geminiDetails).toHaveTextContent("Personal Tripo accounts only.");
    expect(screen.getByText(/Check asks each client to list its MCP servers\. That can start the mod's own tool servers for a moment\./)).toBeInTheDocument();
  });

  it("records the website route, which writes nothing and hides the sign-in lines", () => {
    const update = vi.fn();
    const { rerender } = render(<TripoRouteStep state={stateFor("claude_code")} update={update} />);
    fireEvent.click(screen.getByRole("radio", { name: /Tripo website/ }));
    expect(update).toHaveBeenCalledWith({ tripoRoute: "website" });
    rerender(<TripoRouteStep state={stateFor("claude_code", [], { tripoRoute: "website" })} update={update} />);
    expect(screen.getByRole("radio", { name: /Tripo website/ })).toBeChecked();
    expect(screen.getByText(/Setup writes no Tripo MCP entry/)).toBeInTheDocument();
    expect(screen.getByText(/Claude in Chrome, the Chrome extension that lets the agent use your browser\. Before your first 3D task, sign in to tripo3d\.ai in Chrome\. Nothing else to set up here\./)).toBeInTheDocument();
    expect(screen.queryByText(/Update removes the tripo entry/)).toBeNull();
    expect(screen.queryByRole("list", { name: "Sign in to Tripo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Check" })).toBeNull();
    // In Update and repair it says what happens to the entry Setup added.
    rerender(<TripoRouteStep state={stateFor("claude_code", [], { tripoRoute: "website", existingInstallationDetected: true })} update={update} />);
    expect(screen.getByText(/Update removes the tripo entry Setup added\. A file you changed since is listed for review instead\./)).toBeInTheDocument();
  });

  it("puts an unsupported client on the website route and says why", () => {
    render(<TripoRouteStep state={stateFor("aider", ["qoder", "cline"])} update={vi.fn()} />);
    expect(screen.getByRole("radio", { name: /Tripo MCP/ })).toBeDisabled();
    expect(screen.getByRole("radio", { name: /Tripo website/ })).toBeChecked();
    const reasons = screen.getByRole("list", { name: "Clients on the website route" });
    expect(within(reasons).getByText(/has no remote MCP sign-in/)).toBeInTheDocument();
    expect(within(reasons).getByText(/has no tested Tripo MCP setup yet/)).toBeInTheDocument();
    expect(within(reasons).getByText(/is set up by hand, so it uses the website route/)).toBeInTheDocument();
    // The hand-setup jargon sits behind Details.
    const details = reasons.querySelector("details") as HTMLElement;
    expect(details).toHaveTextContent(/Streamable HTTP server with OAuth on and no client id/);
    expect(effectiveTripoRoute(stateFor("aider", ["qoder"], { tripoRoute: "mcp" }))).toBe("website");
  });

  it("keeps the MCP route for supported clients when an unsupported one is also ticked", () => {
    render(<TripoRouteStep state={stateFor("cursor", ["github_copilot"])} update={vi.fn()} />);
    expect(screen.getByRole("radio", { name: /Tripo MCP/ })).toBeChecked();
    expect(screen.getByText(/click Authenticate next to tripo/)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Clients on the website route" })).getByText(/has no tested Tripo MCP setup yet/)).toBeInTheDocument();
  });

  it("runs the two-level check and shows each state, with a confirmation for clients without a command", async () => {
    let resolve: (value: Awaited<ReturnType<typeof tripoMcpCheck>>) => void = () => {};
    vi.mocked(tripoMcpCheck).mockImplementation(() => new Promise((done) => { resolve = done; }));
    render(<TripoRouteStep state={stateFor("claude_code", ["cursor"], { existingInstallationDetected: true })} update={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
    expect(tripoMcpCheck).toHaveBeenCalledWith("C:/mods/example", ["claude_code", "cursor"]);
    const busy = screen.getByRole("button", { name: "Checking Tripo…" });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute("aria-busy", "true");
    resolve({
      value: {
        reachability: { reachable: true, detail: "Tripo's server answered and asks for sign-in, as expected." },
        clients: [
          { clientId: "claude_code", state: "needs_authentication", detail: "Not signed in to Tripo yet. Do this, then press Check again:" },
          { clientId: "cursor", state: "manual", detail: "Setup cannot ask this client. Sign in with the line above, then tick I signed in." },
        ],
      },
    });
    // The server line never reads as a sign-in result.
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Tripo's server can be reached. This does not mean you are signed in yet."));
    expect(screen.getByRole("button", { name: "Check" })).toBeEnabled();
    const claude = screen.getByRole("list", { name: "Sign in to Tripo" }).querySelector('li[data-client="claude_code"]') as HTMLElement;
    const cursor = screen.getByRole("list", { name: "Sign in to Tripo" }).querySelector('li[data-client="cursor"]') as HTMLElement;
    // The state is a short status next to the client name.
    expect(claude.querySelector(".tripo-client-head")).toHaveTextContent("Not signed in yet");
    // A client Setup cannot ask gets one checkbox line and its own badge.
    expect(cursor).not.toHaveTextContent(/Setup cannot ask this client\. Sign in/);
    expect(cursor.querySelector(".tripo-client-head .status-muted")).toHaveTextContent("You confirm this one");
    expect(within(claude).queryByRole("checkbox")).toBeNull();
    const confirm = within(cursor).getByRole("checkbox", { name: "I signed in (Setup cannot ask this client)" });
    expect(confirm).not.toBeChecked();
    fireEvent.click(confirm);
    expect(confirm).toBeChecked();
    expect(cursor.querySelector(".tripo-client-head")).toHaveTextContent("Confirmed");
    expect(tripoSignInConfirmed("C:/mods/example", "cursor")).toBe(true);
    // The tick lasts for this session: the step shows it again after it
    // is left and reopened, and only for this project folder.
    cleanup();
    render(<TripoRouteStep state={stateFor("claude_code", ["cursor"], { existingInstallationDetected: true })} update={vi.fn()} />);
    expect(screen.getByRole("checkbox", { name: /I signed in/ })).toBeChecked();
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(tripoSignInConfirmed("C:/mods/other", "cursor")).toBe(false);
    fireEvent.click(screen.getByRole("checkbox", { name: /I signed in/ }));
    expect(tripoSignInConfirmed("C:/mods/example", "cursor")).toBe(false);
  });

  it("says not signed in yet before the sign-in, and Connected right after it, without repeating the line", async () => {
    const claudeLine = tripoSignInLine("claude_code", "now");
    const lines = (item: HTMLElement) => Array.from(item.querySelectorAll(".tripo-sign-in-line")).map((line) => line.textContent);
    const reachable = { reachable: true, detail: "Tripo's server answered and asks for sign-in, as expected." };
    vi.mocked(tripoMcpCheck)
      .mockResolvedValueOnce({ value: { reachability: reachable, clients: [{ clientId: "claude_code", state: "needs_authentication", detail: "Not signed in to Tripo yet. Do this, then press Check again:" }] } })
      .mockResolvedValueOnce({ value: { reachability: reachable, clients: [{ clientId: "claude_code", state: "connected", detail: "Connected." }] } });
    render(<TripoRouteStep state={stateFor("claude_code", [], { existingInstallationDetected: true })} update={vi.fn()} />);
    const item = screen.getByRole("list", { name: "Sign in to Tripo" }).querySelector('li[data-client="claude_code"]') as HTMLElement;
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
    await waitFor(() => expect(within(item).getByText("Not signed in yet")).toBeInTheDocument());
    expect(item.querySelector(".tripo-client-head .status-review")).toHaveTextContent("Not signed in yet");
    // The instruction is not printed again.
    expect(item).not.toHaveTextContent(/Do this, then press Check again/);
    expect(lines(item)).toEqual([claudeLine]);
    // The user signs in in a terminal, then presses Check again in the same session.
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
    await waitFor(() => expect(within(item).getByText("Connected")).toBeInTheDocument());
    expect(item.querySelector(".tripo-client-head .status-pass")).toHaveTextContent("Connected");
    expect(within(item).queryByText("Not signed in yet")).toBeNull();
    // The instruction folds into Details, and one green line says it is ready.
    expect(within(item).getByText("Tripo is ready for Claude Code.")).toBeInTheDocument();
    expect(lines(item)).toEqual([claudeLine]);
    expect(item.querySelector("details .tripo-sign-in-line")).toHaveTextContent(claudeLine);
    // The server line goes once a client is connected.
    expect(screen.queryByText(/This does not mean you are signed in yet/)).toBeNull();
    expect(tripoMcpCheck).toHaveBeenCalledTimes(2);
  });

  it("reports an unreachable server and a failed check", async () => {
    vi.mocked(tripoMcpCheck).mockResolvedValueOnce({ value: { reachability: { reachable: false, detail: "Tripo's server could not be reached from this computer." }, clients: [{ clientId: "codex", state: "connected", detail: "Connected." }] } });
    render(<TripoRouteStep state={stateFor("codex", [], { existingInstallationDetected: true })} update={vi.fn()} />);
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

  it("points the terminal clients at the Ready screen's terminal button only when it is there", () => {
    expect(tripoSignInLine("claude_code", "now", true)).toBe("Press Open project terminal at the top of this screen, then paste: claude mcp login tripo. Your browser opens. Approve, then press Check.");
    expect(tripoSignInLine("codex", "now", true)).toBe("Press Open project terminal at the top of this screen, then paste: codex mcp login tripo. Your browser opens. Approve, then press Check.");
    expect(tripoSignInLine("claude_code", "now")).toMatch(/^Open a terminal in the mod folder/);
    expect(tripoSignInLine("cursor", "now", true)).toMatch(/^Open Cursor Settings/);
    expect(tripoSignInLine("claude_code", "after", true)).toMatch(/^After the install/);
  });

  it("labels and colours each check state", () => {
    expect([tripoCheckLabel("connected"), tripoCheckTone("connected")]).toEqual(["Connected", "pass"]);
    expect([tripoCheckLabel("needs_authentication"), tripoCheckTone("needs_authentication")]).toEqual(["Not signed in yet", "review"]);
    expect([tripoCheckLabel("unavailable"), tripoCheckTone("unavailable")]).toEqual(["Could not ask this client", "muted"]);
  });

  it("derives the installed route from whether a tripo entry exists", () => {
    expect(installedTripoRoute(["claude_code"])).toBe("mcp");
    expect(installedTripoRoute([])).toBe("website");
  });

  it("forgets the route when the project folder changes", () => {
    const chosen = stateFor("claude_code", [], { tripoRoute: "website", tripoRouteReadFor: "C:/mods/example" });
    const cleared = withoutTripoRoute(chosen);
    expect(cleared.tripoRoute).toBeUndefined();
    expect(cleared.tripoRouteReadFor).toBeUndefined();
    expect(cleared.primaryCodingEnvironment).toBe("claude_code");
    expect(effectiveTripoRoute(cleared)).toBe("mcp");
    const untouched = stateFor("claude_code");
    expect(withoutTripoRoute(untouched)).toBe(untouched);
  });
});
