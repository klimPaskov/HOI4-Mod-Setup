import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountProviderAccess } from "./AccountProviderAccess";
import { initialState } from "./App";
import { cancelProviderAccountLogin, logoutProviderAccount, openProviderAccountLink, readAiAccountResult, readPendingProviderAccount, readProviderAccountProgress, startProviderAccountLogin, waitForProviderAccountLogin } from "./lib/tauri";
import type { AiAccountStatus, ProviderLoginProgress } from "./types";

vi.mock("./lib/tauri", async () => ({
  ...await vi.importActual<typeof import("./lib/tauri")>("./lib/tauri"),
  startProviderAccountLogin: vi.fn(),
  cancelProviderAccountLogin: vi.fn(async () => ({ value: null })),
  readAiAccountResult: vi.fn(),
  logoutProviderAccount: vi.fn(),
  waitForProviderAccountLogin: vi.fn(),
  readPendingProviderAccount: vi.fn(),
  readProviderAccountProgress: vi.fn(async () => ({ value: { phase: "cli_started", capture: true, updated: 0 } })),
  openProviderAccountLink: vi.fn(async () => ({ value: undefined })),
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers(); });

const LINK = "https://accounts.google.com/o/oauth2/v2/auth?client_id=1.apps.googleusercontent.com&state=s";
const pendingLogin: AiAccountStatus = { available: true, authenticated: false, provider: "gemini_account", model: "gemini-3.8-flash", auth_mode: "provider_login_pending", usage_limited: false };
const progressOf = (patch: Partial<ProviderLoginProgress>): ProviderLoginProgress => ({ phase: "cli_started", capture: true, updated: 0, ...patch });

async function startSignIn(attempt = "attempt-p") {
  vi.mocked(startProviderAccountLogin).mockResolvedValue({ value: attempt });
  vi.mocked(waitForProviderAccountLogin).mockResolvedValue({ value: pendingLogin });
  render(<AccountProviderAccess state={{ ...initialState, aiProvider: "gemini_account" }} update={vi.fn()} desktop onUseApi={vi.fn()} />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign in to Gemini" })); });
}

describe("Gemini and Grok account access", () => {
  it.each(["gemini_account", "grok_account"] as const)("shows account controls without credentials for %s", (provider) => {
    render(<AccountProviderAccess state={{ ...initialState, aiProvider: provider }} update={vi.fn()} desktop onUseApi={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Sign in to/ })).toBeEnabled();
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(screen.getByText(/Sign-in is handled by the official/)).toBeVisible();
  });

  it("shows immediate pending feedback, blocks duplicates, and ignores a cancelled login result", async () => {
    let finish!: (result: { value: AiAccountStatus }) => void;
    vi.mocked(startProviderAccountLogin).mockResolvedValue({ value: "attempt-1" });
    vi.mocked(waitForProviderAccountLogin).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const update = vi.fn();
    render(<AccountProviderAccess state={{ ...initialState, aiProvider: "gemini_account" }} update={update} desktop onUseApi={vi.fn()} />);
    const button = screen.getByRole("button", { name: "Sign in to Gemini" });
    await act(async () => { fireEvent.click(button); });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Opening a sign-in window for Gemini…");
    expect(startProviderAccountLogin).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cancel sign-in" })); });
    expect(cancelProviderAccountLogin).toHaveBeenCalledWith("gemini_account", "attempt-1");
    update.mockClear();
    await act(async () => { finish({ value: { available: true, authenticated: true, provider: "gemini_account", model: "gemini-3.8-flash", auth_mode: "provider_account", usage_limited: false } }); });
    expect(update).not.toHaveBeenCalled();
  });

  it("checks the selected model and accepts only returned account state", async () => {
    const account: AiAccountStatus = { available: true, authenticated: true, provider: "grok_account", model: "grok-build", auth_mode: "provider_account", usage_limited: false };
    vi.mocked(readAiAccountResult).mockResolvedValue({ value: account });
    const update = vi.fn();
    render(<AccountProviderAccess state={{ ...initialState, aiProvider: "grok_account", aiModel: "grok-build" }} update={update} desktop onUseApi={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check again" })); });
    expect(readAiAccountResult).toHaveBeenCalledWith("grok_account", "grok-build", initialState.aiReasoningEffort, "");
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ aiAccount: account, codexAnalysisRecord: undefined }));
  });

  it("keeps the sign-in window and cancel action while a check still reports pending", async () => {
    const pending: AiAccountStatus = { available: true, authenticated: false, provider: "gemini_account", model: "gemini-3.8-flash", auth_mode: "provider_login_pending", usage_limited: false };
    vi.mocked(startProviderAccountLogin).mockResolvedValue({ value: "attempt-2" });
    vi.mocked(waitForProviderAccountLogin).mockResolvedValue({ value: pending });
    vi.mocked(readAiAccountResult).mockResolvedValue({ value: pending });
    const { unmount } = render(<AccountProviderAccess state={{ ...initialState, aiProvider: "gemini_account" }} update={vi.fn()} desktop onUseApi={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign in to Gemini" })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check again" })); });
    expect(screen.getByRole("button", { name: "Sign-in window open" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel sign-in" })).toBeVisible();
    unmount();
    expect(cancelProviderAccountLogin).toHaveBeenCalledWith("gemini_account", "attempt-2");
  });

  it("announces a bridge failure and clears stale authenticated state", async () => {
    vi.mocked(readAiAccountResult).mockResolvedValue({ value: null, error: "The account check was interrupted." });
    const update = vi.fn();
    render(<AccountProviderAccess state={{ ...initialState, aiProvider: "grok_account", aiAccount: { available: true, authenticated: true, provider: "grok_account", model: "grok-build", auth_mode: "provider_account", usage_limited: false } }} update={update} desktop onUseApi={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check again" })); });
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ aiAccount: null, transactionError: "The account check was interrupted." }));
  });

  it("labels and cancels Gemini's official sign-out window accurately", async () => {
    vi.mocked(logoutProviderAccount).mockResolvedValue({ value: "attempt-3" });
    vi.mocked(waitForProviderAccountLogin).mockResolvedValue({ value: { available: true, authenticated: false, provider: "gemini_account", model: "gemini-3.8-flash", auth_mode: "provider_logout_pending", usage_limited: false } });
    const { unmount } = render(<AccountProviderAccess state={{ ...initialState, aiProvider: "gemini_account", aiAccount: { available: true, authenticated: true, provider: "gemini_account", model: "gemini-3.8-flash", auth_mode: "provider_account", usage_limited: false } }} update={vi.fn()} desktop onUseApi={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign out" })); });
    expect(screen.getByRole("button", { name: "Sign out" })).toBeDisabled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cancel sign-out" })); });
    expect(cancelProviderAccountLogin).toHaveBeenCalledTimes(1);
    unmount();
    expect(cancelProviderAccountLogin).toHaveBeenCalledTimes(1);
  });

  it("recovers the exact pending attempt after the app is reopened", async () => {
    vi.mocked(readPendingProviderAccount).mockResolvedValue({ value: "restored-attempt" });
    render(<AccountProviderAccess state={{ ...initialState, aiProvider: "gemini_account", aiAccount: { available: true, authenticated: false, provider: "gemini_account", model: "gemini-3.8-flash", auth_mode: "provider_login_pending", usage_limited: false } }} update={vi.fn()} desktop onUseApi={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "Sign-in window open" })).toBeDisabled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cancel sign-in" })); });
    expect(cancelProviderAccountLogin).toHaveBeenCalledWith("gemini_account", "restored-attempt");
  });

  it("shows the sign-in link the helper read, with Copy link and Open link", async () => {
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ phase: "link", url: LINK }) });
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await startSignIn();
    expect(await screen.findByRole("textbox", { name: "Sign-in link" })).toHaveValue(LINK);
    expect(screen.getByRole("status")).toHaveTextContent("If no browser page opened, open the Gemini sign-in link.");
    expect(screen.getByText("A console window may open. You do not need it.")).toBeVisible();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy link" })); });
    expect(writeText).toHaveBeenCalledWith(LINK);
    expect(screen.getByRole("note")).toHaveTextContent("Link copied.");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Open link" })); });
    // The renderer names only the attempt: the link itself is read in the app.
    expect(openProviderAccountLink).toHaveBeenCalledWith("gemini_account", "attempt-p");
  });

  it("says when the browser opened", async () => {
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ phase: "browser_opened", url: LINK }) });
    await startSignIn();
    await screen.findByRole("textbox", { name: "Sign-in link" });
    expect(screen.getByRole("status")).toHaveTextContent("A browser page opened for Gemini sign-in.");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the helper's failure with Try again", async () => {
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ phase: "failed", message: "process error: a verified Node.js runtime is required for Gemini sign-in" }) });
    await startSignIn("attempt-f");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("a verified Node.js runtime is required for Gemini sign-in");
    expect(screen.getByRole("status")).toHaveTextContent("Gemini sign-in did not start.");
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ phase: "link", url: LINK }) });
    vi.mocked(startProviderAccountLogin).mockResolvedValue({ value: "attempt-g" });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try again" })); });
    expect(cancelProviderAccountLogin).toHaveBeenCalledWith("gemini_account", "attempt-f");
    expect(startProviderAccountLogin).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole("textbox", { name: "Sign-in link" })).toHaveValue(LINK);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reports a helper that shows no link within ten seconds, with its last message", async () => {
    vi.useFakeTimers();
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ phase: "cli_started", message: "Waiting for the trust question" }) });
    await startSignIn();
    expect(screen.getByRole("status")).toHaveTextContent("Starting Gemini sign-in…");
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(9_000); });
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(1_500); });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("No sign-in link appeared within 10 seconds.");
    expect(alert).toHaveTextContent("Last message: Waiting for the trust question");
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
  });

  it("gives the helper a minute to check the program before it calls the attempt stuck", async () => {
    vi.useFakeTimers();
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ phase: "console_open" }) });
    await startSignIn();
    expect(screen.getByRole("status")).toHaveTextContent("Checking the Gemini program…");
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(31_000); });
    expect(screen.getByRole("alert")).toHaveTextContent("The Gemini sign-in window did not start within 60 seconds.");
  });

  it("keeps waiting on a terminal helper that cannot report a link", async () => {
    vi.useFakeTimers();
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ capture: false }) });
    await startSignIn();
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("A console window may open. You do not need it.")).toBeNull();
  });

  it("shows a sign-in that failed before its window opened on the card", async () => {
    vi.mocked(startProviderAccountLogin).mockResolvedValue({ value: "attempt-e" });
    vi.mocked(waitForProviderAccountLogin).mockResolvedValue({ value: null, error: "Gemini requires a verified Node.js runtime version 20 or newer" });
    render(<AccountProviderAccess state={{ ...initialState, aiProvider: "gemini_account" }} update={vi.fn()} desktop onUseApi={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign in to Gemini" })); });
    expect(screen.getByRole("alert")).toHaveTextContent("verified Node.js runtime");
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
  });
});
