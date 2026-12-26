// The 1.0 design system: Home's video card, the completion screen's links,
// the one banner and the plain-words state messages.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App, { FIRST_MESSAGE, assistantProblemMessage, pinnedRefProblem, Ready, TutorialCard, initialState, maintenanceChangeSentence, maintenanceResultFor, maintenanceResultHeading, navigationSteps, stepLabel } from "../App";
import type { WizardState } from "../types";
import { Banner } from "./Banner";
import { COMMUNITY_LINKS, CommunityRow, homeVideos, tutorialVideoUrl } from "./community";
import { describeStateMessage } from "../state-messages";
import { openProjectStep } from "../test-home";

afterEach(() => cleanup());

describe("Home videos", () => {
  const VIDEO_IDS = ["qdFbLO92dQI", "Dd36E_NK4rQ", "4ko6f-icwDc"];

  it("shows the three published videos and no Coming soon placeholder while the tutorial is not set", () => {
    expect(tutorialVideoUrl({ tutorialVideoUrl: "" })).toBeUndefined();
    const { container } = render(<TutorialCard url={tutorialVideoUrl({ tutorialVideoUrl: "" })} />);
    const section = screen.getByRole("region", { name: "Videos" });
    const links = within(section).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(VIDEO_IDS.map((id) => `https://www.youtube.com/watch?v=${id}`));
    for (const [index, title] of ["One App, All HOI4 Tools", "HOI4 Agent Tools demo", "HOI4 Imagegen trailer"].entries()) {
      expect(links[index]).toHaveTextContent(title);
      expect(links[index]).toHaveAttribute("target", "_blank");
      expect(within(links[index]).getByRole("img")).toHaveAttribute("alt", expect.stringContaining(title));
    }
    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Watch the video tutorial/ })).not.toBeInTheDocument();
    expect(container.querySelector(".tutorial-badge, .tutorial-play-pending")).toBeNull();
  });

  it("puts the tutorial first as the large card once its URL is set, then the three videos", () => {
    const url = "https://www.youtube.com/watch?v=example";
    render(<TutorialCard url={tutorialVideoUrl({ tutorialVideoUrl: url })} />);
    const links = within(screen.getByRole("region", { name: "Videos" })).getAllByRole("link");
    expect(links).toHaveLength(4);
    expect(links[0]).toHaveAccessibleName(/Watch the video tutorial/);
    expect(links[0]).toHaveAttribute("href", url);
    expect(links[0]).toHaveAttribute("target", "_blank");
    expect(links.slice(1).map((link) => link.getAttribute("href"))).toEqual(VIDEO_IDS.map((id) => `https://www.youtube.com/watch?v=${id}`));
  });

  it("opens a video through the desktop opener when one is given", () => {
    const onOpen = vi.fn();
    render(<TutorialCard onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("link", { name: /HOI4 Imagegen trailer/ }));
    expect(onOpen).toHaveBeenCalledWith("https://www.youtube.com/watch?v=4ko6f-icwDc");
  });

  it("lists only https videos from community-links.json", () => {
    expect(homeVideos({ videos: [{ url: "javascript:alert(1)", title: "x", subtitle: "", thumbnail: "", alt: "" }] })).toEqual([]);
    expect(homeVideos().map((video) => video.thumbnailSrc)).toEqual([expect.any(String), expect.any(String), expect.any(String)]);
  });

  it("accepts only an https video address", () => {
    expect(tutorialVideoUrl({ tutorialVideoUrl: "javascript:alert(1)" })).toBeUndefined();
    expect(tutorialVideoUrl({ tutorialVideoUrl: "http://example.com" })).toBeUndefined();
  });
});

describe("Home screen", () => {
  it("shows the brand, the two ways to start and the videos, with every control named", () => {
    render(<App />);
    expect(screen.getByRole("heading", { level: 1, name: "Your mods" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New mod" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import a mod" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Learn" })).toBeInTheDocument();
    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Help" })).toBeInTheDocument();
    expect(screen.getByText(/^Version \d/)).toBeInTheDocument();
    const rail = screen.getByRole("navigation", { name: "Setup phases" });
    expect(within(rail).getByRole("link", { name: /Join the Discord/ })).toHaveAttribute("href", COMMUNITY_LINKS.discord);
    const named = () => {
      for (const control of [...screen.queryAllByRole("link"), ...screen.queryAllByRole("button")]) {
        expect(control.textContent?.trim() || control.getAttribute("aria-label")).toBeTruthy();
      }
    };
    named();
    openProjectStep();
    expect(screen.getByText(/Prepare a Hearts of Iron IV mod/)).toBeInTheDocument();
    named();
  });
});

describe("completion screen", () => {
  const finished = {
    ...initialState,
    screen: "ready",
    identity: { ...initialState.identity, displayName: "Atlantis", projectRoot: "C:\\mods\\atlantis" },
    readiness: { openInCodex: false, coreReady: true, blockingCheckIds: [], checks: [] },
  } as unknown as WizardState;

  it("shows the success mark, the open action, the folder with Copy and the community links", () => {
    render(<Ready state={finished} update={vi.fn()} onMaintenance={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Start building Atlantis" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Open in / })).toBeInTheDocument();
    expect(screen.getByText(FIRST_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy the first message" })).toBeInTheDocument();
    expect(screen.getByText("Readiness details", { selector: "summary" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy mod folder" })).toBeInTheDocument();
    expect(screen.getByText("C:\\mods\\atlantis")).toBeInTheDocument();
    const community = screen.getByRole("list", { name: "Community" });
    const links = within(community).getAllByRole("link");
    // The Discord cards first (Discord, ChaosX Bot, Link Discord), then YouTube, Ko-fi and GitHub: two even rows of three.
    expect(links.map((link) => link.getAttribute("href"))).toEqual([COMMUNITY_LINKS.discord, COMMUNITY_LINKS.discord, COMMUNITY_LINKS.youtube, COMMUNITY_LINKS.kofi, COMMUNITY_LINKS.github]);
    for (const name of ["Discord", "YouTube", "Ko-fi", "GitHub", "ChaosX Bot"]) expect(within(community).getByRole("link", { name: new RegExp(`^${name}`) })).toBeInTheDocument();
    expect(within(community).getAllByRole("listitem")).toHaveLength(6);
    expect(community).toHaveClass("community-row-even");
    // Link Discord is a card of the grid, with the reason as its one line; no loose buttons or sentence above the grid.
    const link = within(community).getByRole("button", { name: "Link Discord" });
    expect(link).toHaveAccessibleDescription("ChaosX Bot sees where you got stuck");
    expect(within(community).getAllByRole("listitem")[2]).toContainElement(link);
    expect(screen.queryByRole("link", { name: /^Get help in Discord/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Link your Discord account so ChaosX Bot knows where you got stuck.")).not.toBeInTheDocument();
    expect(within(community).getByRole("link", { name: /^ChaosX Bot/ })).toHaveTextContent("Answers modding questions in Discord");
  });

  it("keeps every community card to one short line", () => {
    render(<Ready state={finished} update={vi.fn()} onMaintenance={vi.fn()} />);
    const community = screen.getByRole("list", { name: "Community" });
    for (const line of community.querySelectorAll(".community-link small")) expect((line.textContent ?? "").length).toBeLessThanOrEqual(36);
  });

  it("gives every link and button on the completion screen an accessible name", () => {
    render(<Ready state={finished} update={vi.fn()} onMaintenance={vi.fn()} />);
    for (const control of [...screen.queryAllByRole("link"), ...screen.queryAllByRole("button")]) {
      expect(control.textContent?.trim() || control.getAttribute("aria-label")).toBeTruthy();
    }
  });

  it("reads the community addresses from community-links.json", () => {
    expect(COMMUNITY_LINKS.discord).toBe("https://discord.gg/rAXesGcT2t");
    expect(COMMUNITY_LINKS.youtube).toBe("https://www.youtube.com/@ChaosRedux");
    expect(COMMUNITY_LINKS.kofi).toBe("https://ko-fi.com/hoopsmccann");
    expect(COMMUNITY_LINKS.github).toBe("https://github.com/hoopsmc/HOI4-Mod-Setup");
  });

  it("opens a community link through the desktop opener when one is given", () => {
    const onOpen = vi.fn();
    render(<CommunityRow onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("link", { name: /^Discord/ }));
    expect(onOpen).toHaveBeenCalledWith(COMMUNITY_LINKS.discord);
  });
});

describe("banner", () => {
  it("announces errors and warnings as alerts and success as status", () => {
    render(<><Banner tone="error" heading="It failed" /><Banner tone="warning" heading="Careful" /><Banner tone="success" heading="Done" /><Banner tone="info" heading="Working" /></>);
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    expect(screen.getAllByRole("status")).toHaveLength(2);
    expect(screen.getByRole("alert", { name: /It failed/ })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: /Done/ })).toBeInTheDocument();
  });

  it("keeps raw paths under Show details and runs its actions", () => {
    const retry = vi.fn();
    render(<Banner tone="error" heading="Download failed" details={<code>C:\\temp\\op-7</code>} actions={[{ label: "Try again", primary: true, onClick: retry }]}><p>Check your connection.</p></Banner>);
    expect(screen.getByText("Show details", { selector: "summary" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});

describe("state messages in plain words", () => {
  it("names a rollback as success with the mod back to how it was", () => {
    const message = describeStateMessage("The partial setup was undone and your mod is as it was. Start setup again.");
    expect(message.tone).toBe("success");
    expect(message.heading).toBe("Your mod is back to how it was");
  });

  it("names a client the selected version cannot keep", () => {
    const message = describeStateMessage("The selected source version does not offer the coding client gemini_cli.", { unavailableClients: ["Gemini CLI"] });
    expect(message.heading).toBe("This version cannot keep Gemini CLI");
  });

  it("says what to do for a full disk, a refused key and the free daily limit", () => {
    expect(describeStateMessage("write failed: No space left on device (os error 28)").heading).toBe("Your disk is full");
    expect(describeStateMessage("The provider returned 401: authentication was not accepted").heading).toBe("Your key or sign-in was not accepted");
    expect(describeStateMessage("Free assistant usage is currently limited. Planning is paused; recovery remains available.", { freeAssistant: true }).heading).toBe("The free assistant has reached today's limit");
    const usedUp = describeStateMessage("The free assistant is used up for now.", { freeAssistant: true });
    expect(usedUp.body).toMatch(/comes back during the day.* To go on now, choose Use my own AI/);
  });

  it("keeps a raw path out of the heading and under details", () => {
    const message = describeStateMessage("Access is denied. (os error 5) C:\\Users\\someone\\mods\\x\\AGENTS.md");
    expect(message.heading).not.toMatch(/C:\\/);
    expect(message.details).toMatch(/AGENTS\.md/);
  });
});

describe("one navigation language", () => {
  it("labels the eyebrow with the sidebar's active step", () => {
    const state = { ...initialState, screen: "git" } as WizardState;
    const { items, active } = navigationSteps(state);
    expect(stepLabel(state)).toBe(items[active].label);
    expect(navigationSteps({ ...initialState, screen: "welcome" } as WizardState).active).toBe(-1);
    const install = navigationSteps({ ...initialState, mode: "new", screen: "install" } as WizardState);
    expect(navigationSteps({ ...initialState, mode: "new", screen: "description" } as WizardState).items).toEqual(install.items);
  });

  it("keeps a repair or update result in Manage and names what changed", () => {
    const plan = { source: { release: "v1.0.0" }, operations: [{ action: "create" }, { action: "replace" }, { action: "replace" }, { action: "skip" }] } as never;
    const result = maintenanceResultFor("update", plan);
    expect(result).toMatchObject({ version: "v1.0.0", added: 1, updated: 2, kept: 1 });
    expect(maintenanceResultHeading(result)).toMatchObject({ title: "Update complete", supporting: "Version v1.0.0 is installed." });
    // Only the newest version may be called up to date: a chosen one can be older.
    const newest = maintenanceResultFor("update", { source: { resolved_revision: "a".repeat(40) }, operations: [{ action: "replace" }] } as never);
    expect(maintenanceResultHeading(newest)).toMatchObject({ title: "Your mod is up to date", supporting: "Version aaaaaaa is installed." });
    expect(maintenanceResultHeading({ ...result, mode: "repair" }).title).toBe("Repair complete");
    expect(maintenanceChangeSentence(result)).toBe("Setup added 1 file and updated 2 files. 1 file stayed as it was.");
    const nav = navigationSteps({ ...initialState, screen: "ready", maintenanceResult: result } as WizardState);
    expect(nav.manage).toBe(true);
    expect(nav.items[nav.active].label).toBe("Result");
  });
});

describe("round 1 messages", () => {
  it("checks a pinned commit before anything is fetched", () => {
    expect(pinnedRefProblem({ sourceMode: "pinned_commit", pinnedRef: "abc123" })).toMatch(/full 40-character code/);
    expect(pinnedRefProblem({ sourceMode: "pinned_commit", pinnedRef: "a".repeat(40) })).toBeUndefined();
    expect(pinnedRefProblem({ sourceMode: "latest", pinnedRef: "" })).toBeUndefined();
  });

  it("names an invalid commit as a missing version, not a download failure", () => {
    const message = describeStateMessage("Source download failed: expected a full immutable commit SHA: abc123");
    expect(message.heading).toBe("That version was not found");
    expect(message.kind).toBe("version");
  });

  it("says a refused client plainly in a new setup", () => {
    const message = describeStateMessage("The selected source version does not offer the coding client qoder.", { unavailableClients: ["Qoder"], maintenance: false });
    expect(message.heading).toBe("Qoder is not available in this version");
    expect(message.body).toMatch(/Choose another coding client/);
  });

  it("puts a refused key and a reached free limit inside the assistant card", () => {
    const refused = { ...initialState, aiProvider: "claude", aiAccount: { available: true, authenticated: false, provider: "claude", model: "m", auth_mode: "api_key", usage_limited: false, error: "Authentication was not accepted (401)." } } as unknown as WizardState;
    expect(assistantProblemMessage(refused)?.heading).toBe("Your key or sign-in was not accepted");
    const limited = { ...initialState, aiProvider: "free", aiAccount: { available: true, authenticated: true, provider: "free", model: "", auth_mode: "free", usage_limited: true } } as unknown as WizardState;
    expect(assistantProblemMessage(limited)?.heading).toBe("The free assistant is used up for now");
  });
});

describe("pieces the web edition uses", () => {
  it("gives web bodies without desktop advice", () => {
    const desktop = describeStateMessage("No space left on device (os error 28)");
    const web = describeStateMessage("No space left on device (os error 28)", { web: true });
    expect(web.heading).toBe(desktop.heading);
    expect(web.body).toMatch(/download it again/);
    const limit = describeStateMessage("The selected provider's usage is currently limited.", { web: true, assistant: "Claude" });
    expect(limit.body).not.toMatch(/Recovery still works/);
  });
});

describe("integration with main", () => {
  it("ticks Overview in the recovery rail only when Recovery was opened from it", () => {
    const fromStart = navigationSteps({ ...initialState, screen: "recovery" } as WizardState);
    expect(fromStart.items.map((item) => item.label)).toEqual(["Recovery"]);
    expect(fromStart.active).toBe(0);
    const fromOverview = navigationSteps({ ...initialState, screen: "recovery", recoveryFromOverview: true } as WizardState);
    expect(fromOverview.items.map((item) => item.label)).toEqual(["Overview", "Recovery"]);
    expect(fromOverview.active).toBe(1);
  });
});
