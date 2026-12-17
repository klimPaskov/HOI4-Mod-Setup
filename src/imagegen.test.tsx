import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImagegenSignIn, defaultImageProvider, isRetiredImageProvider, parseRiskNote } from "./App";
import { imagegenEndFallback, imagegenLoginRiskNote, imagegenSignIn, imagegenSignInStatus, imagegenStatus } from "./lib/tauri";
import type { ImagegenStatus } from "./lib/tauri";
import type { ImageGenerationProviderDefinition } from "./types";

vi.mock("./free-assistant.json", () => ({ default: { endpoint: null, model: "nvidia/nemotron-3-super-120b-a12b:free" } }));
vi.mock("./lib/tauri", async () => {
  const actual = await vi.importActual<typeof import("./lib/tauri")>("./lib/tauri");
  return { ...actual, isTauriRuntime: () => true, imagegenSignIn: vi.fn(), imagegenSignInStatus: vi.fn(), imagegenLoginRiskNote: vi.fn(), imagegenStatus: vi.fn(async () => ({ value: null })), imagegenEndFallback: vi.fn() };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const provider = (id: string, kind: string): ImageGenerationProviderDefinition => ({
  id, display_name: id, description: "", availability: "supported", requirements: [], good_for: [], cost_summary: "", models: [],
  supported_coding_environments: ["claude_code"], route: { kind, auth_method: "none" }, capabilities: {},
});

describe("hoi4-imagegen provider choice", () => {
  it("never offers or defaults to the retired GPTImage route", () => {
    const catalog = { default_provider: "gptimage", providers: [provider("gptimage", "local_package"), provider("hoi4_imagegen", "release_binary"), provider("none", "manual")] };
    expect(isRetiredImageProvider(catalog.providers[0])).toBe(true);
    expect(isRetiredImageProvider(catalog.providers[1])).toBe(false);
    expect(defaultImageProvider(catalog)).toBe("hoi4_imagegen");
    // An older package that has no replacement leaves no provider selected.
    expect(defaultImageProvider({ default_provider: "gptimage", providers: [catalog.providers[0], catalog.providers[2]] })).toBe("none");
    expect(defaultImageProvider(null)).toBe("none");
    expect(defaultImageProvider({ default_provider: "none", providers: [catalog.providers[1], catalog.providers[2]] })).toBe("none");
  });
});

describe("hoi4-imagegen sign-in step", () => {
  it("opens the sign-in by itself, shows the notice as information and treats completion as acceptance", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: false, detail: "" } });
    vi.mocked(imagegenLoginRiskNote).mockResolvedValue({ value: "Risk: unofficial route." });
    vi.mocked(imagegenSignIn).mockResolvedValue({ value: { signed_in: true, detail: "" } });
    render(<ImagegenSignIn projectRoot="C:/mods/auto_start" autoStart />);
    // No typed answer and no confirmation button: the program is launched directly.
    await waitFor(() => expect(imagegenSignIn).toHaveBeenCalledWith("C:/mods/auto_start"));
    expect(screen.queryByRole("button", { name: "I understand, continue" })).not.toBeInTheDocument();
    expect(await screen.findByText("Signed in")).toBeInTheDocument();
    expect(imagegenSignIn).toHaveBeenCalledTimes(1);
  });

  it("reads the terminal notice back into a title, whole points and paragraphs", () => {
    const parsed = parseRiskNote("Sign-in notice: read this once before signing in.\n\n* This route uses your own plan. It can stop\n  working without notice.\n* Heavy use counts against your limits\nand wraps without an indent.\n\nChoose another backend if this does not suit you.");
    expect(parsed.title).toBe("Sign-in notice: read this once before signing in.");
    expect(parsed.blocks).toEqual([
      { kind: "points", items: ["This route uses your own plan. It can stop working without notice.", "Heavy use counts against your limits and wraps without an indent."] },
      { kind: "text", text: "Choose another backend if this does not suit you." },
    ]);
  });

  it("shows the notice as a titled list inside the card, with no terminal asterisks", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: false, detail: "" } });
    vi.mocked(imagegenLoginRiskNote).mockResolvedValue({ value: "Sign-in notice: read this once before signing in.\n\n* This route uses your own plan. It can stop\n  working without notice.\n* Heavy use counts against your limits\nand wraps without an indent.\n\nChoose another backend if this does not suit you." });
    vi.mocked(imagegenSignIn).mockReturnValue(new Promise(() => {}));
    render(<ImagegenSignIn projectRoot="C:/mods/notice_list" autoStart />);
    const notice = await screen.findByRole("note", { name: "Sign-in notice: read this once before signing in." });
    expect(notice.querySelectorAll("li")).toHaveLength(2);
    expect(notice.textContent).not.toMatch(/\*/);
    expect(notice.querySelector(".imagegen-risk-body")).toHaveAttribute("tabindex", "0");
    expect(screen.getByText(/accepts the notice above/)).toBeInTheDocument();
  });

  it("points at the notice only when there is one to read", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: false, detail: "" } });
    vi.mocked(imagegenLoginRiskNote).mockResolvedValue({ value: null });
    vi.mocked(imagegenSignIn).mockReturnValue(new Promise(() => {}));
    render(<ImagegenSignIn projectRoot="C:/mods/no_notice" autoStart />);
    expect(await screen.findByText("Your browser opens the ChatGPT sign-in.")).toBeInTheDocument();
    expect(screen.queryByText(/accepts the notice above/)).not.toBeInTheDocument();
  });

  it("starts the sign-in once per project, not on every visit", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: false, detail: "" } });
    vi.mocked(imagegenLoginRiskNote).mockResolvedValue({ value: "Risk: unofficial route." });
    vi.mocked(imagegenSignIn).mockResolvedValue({ value: { signed_in: false, detail: "Sign-in did not finish." } });
    const { unmount } = render(<ImagegenSignIn projectRoot="C:/mods/once_only" autoStart />);
    await waitFor(() => expect(imagegenSignIn).toHaveBeenCalledTimes(1));
    unmount();
    render(<ImagegenSignIn projectRoot="C:/mods/once_only" autoStart />);
    expect(await screen.findByText("Not signed in")).toBeInTheDocument();
    expect(imagegenSignIn).toHaveBeenCalledTimes(1);
    // The user can start it again themselves.
    fireEvent.click(screen.getByRole("button", { name: "Sign in with ChatGPT" }));
    await waitFor(() => expect(imagegenSignIn).toHaveBeenCalledTimes(2));
  });

  it("does not launch anything unless asked, and an installed project already signed in is left alone", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: false, detail: "" } });
    render(<ImagegenSignIn projectRoot="C:/mods/manual" />);
    expect(await screen.findByText("Not signed in")).toBeInTheDocument();
    expect(imagegenSignIn).not.toHaveBeenCalled();
    cleanup();
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: true, detail: "" } });
    render(<ImagegenSignIn projectRoot="C:/mods/signed_in" autoStart />);
    expect(await screen.findByText("Signed in")).toBeInTheDocument();
    expect(imagegenSignIn).not.toHaveBeenCalled();
  });

  it("reports a failed launch without claiming a sign-in and offers another try", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: false, detail: "" } });
    vi.mocked(imagegenLoginRiskNote).mockResolvedValue({ value: "Risk: unofficial route." });
    vi.mocked(imagegenSignIn).mockResolvedValue({ value: null, error: "hoi4-imagegen is not installed in this project yet." });
    render(<ImagegenSignIn projectRoot="C:/mods/failed_launch" autoStart />);
    expect(await screen.findByRole("alert")).toHaveTextContent("not installed");
    expect(screen.getByText("Not signed in")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("hoi4-imagegen status", () => {
  const status = (patch: Partial<ImagegenStatus>): ImagegenStatus => ({ schema: 1, version: "1.0.0", sign_in: { state: "signed_in" }, pacing: { limit: 11, configured: 11 }, fallback: { active: false }, ...patch });

  it("shows the pacing and lets the user end a slowdown after a rate limit", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: true, detail: "" } });
    vi.mocked(imagegenStatus).mockResolvedValue({ value: status({ pacing: { limit: 1, configured: 11, reason: "Climbing back after a rate limit." }, fallback: { active: true, kind: "rate_limit", reason: "ChatGPT asked to slow down." } }) });
    vi.mocked(imagegenEndFallback).mockResolvedValue({ value: status({}) });
    render(<ImagegenSignIn projectRoot="C:/mods/slow" />);
    expect(await screen.findByText("Slowdown after a rate limit")).toBeInTheDocument();
    expect(screen.getByText("ChatGPT asked to slow down.")).toBeInTheDocument();
    expect(screen.getByText("Images at a time")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "End the slowdown" }));
    await waitFor(() => expect(imagegenEndFallback).toHaveBeenCalledWith("C:/mods/slow"));
    await waitFor(() => expect(screen.queryByText("Slowdown after a rate limit")).not.toBeInTheDocument());
    expect(screen.getByText("Signed in")).toBeInTheDocument();
  });

  it("shows when a plan limit ends and offers no button for it", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: true, detail: "" } });
    vi.mocked(imagegenStatus).mockResolvedValue({ value: status({ fallback: { active: true, kind: "plan_limit", ends_at: "2026-12-17T18:30:00Z" } }) });
    render(<ImagegenSignIn projectRoot="C:/mods/plan" />);
    expect(await screen.findByText("ChatGPT plan limit")).toBeInTheDocument();
    expect(screen.getByText(/Your plan's image allowance is used up for now/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "End the slowdown" })).not.toBeInTheDocument();
    // Pacing at the configured number is not news.
    expect(screen.queryByText("Images at a time")).not.toBeInTheDocument();
  });

  it("says an expired sign-in plainly and offers to sign in again", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: false, detail: "" } });
    vi.mocked(imagegenStatus).mockResolvedValue({ value: status({ sign_in: { state: "expired" } }) });
    render(<ImagegenSignIn projectRoot="C:/mods/expired" />);
    expect(await screen.findByText("Sign-in expired")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in with ChatGPT" })).toBeInTheDocument();
  });

  it("keeps the old sign-in row for a release without the status command", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: true, detail: "" } });
    vi.mocked(imagegenStatus).mockResolvedValue({ value: null });
    render(<ImagegenSignIn projectRoot="C:/mods/older" />);
    expect(await screen.findByText("Signed in")).toBeInTheDocument();
    expect(screen.queryByText("Images at a time")).not.toBeInTheDocument();
  });
});
