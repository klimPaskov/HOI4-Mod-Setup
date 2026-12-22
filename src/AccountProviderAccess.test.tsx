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
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" })); });
}

describe("Gemini and Grok account access", () => {
  it.each(["gemini_account", "grok_account"] as const)("shows account controls without credentials for %s", (provider) => {
    render(<AccountProviderAccess state={{ ...initialState, aiProvider: provider }} update={vi.fn()} desktop onUseApi={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Sign in with/ })).toBeEnabled();
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Not signed in yet");
  });

  it("says not signed in yet, not the program's words, before the client is prepared", () => {
    render(<AccountProviderAccess state={{ ...initialState, aiProvider: "gemini_account", aiAccount: { available: false, authenticated: false, provider: "gemini_account", model: "gemini-3.8-flash", auth_mode: "provider_account", usage_limited: false, error: "account runtime is not prepared; choose Sign in to prepare it" } }} update={vi.fn()} desktop onUseApi={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent(/^Not signed in yet$/);
    expect(screen.getByRole("status")).not.toHaveClass("callout");
  });

  it("warns with a Get link and Check again when the account client is not ready, and keeps the choice open", () => {
    render(<AccountProviderAccess state={{ ...initialState, aiProvider: "gemini_account", aiProfiles: [{ id: "gemini_account", display_name: "Gemini (account)", protocol: "provider_cli", requires_credential: false, optimization_profile: "p", account_url: "https://geminicli.com/docs/get-started/authentication/" }], aiAccount: { available: false, authenticated: false, provider: "gemini_account", model: "gemini-3.8-flash", auth_mode: "provider_account", usage_limited: false, error: "Gemini CLI is not installed. Install it, then choose Check again." } }} update={vi.fn()} desktop onUseApi={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveClass("callout", "review");
    expect(screen.getByRole("status")).toHaveTextContent("Gemini CLI is not installed");
    expect(screen.getByRole("link", { name: /Get Gemini/ })).toHaveAttribute("href", "https://geminicli.com/docs/get-started/authentication/");
    expect(screen.getByRole("button", { name: "Check again" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeEnabled();
  });

  it("shows immediate pending feedback, blocks duplicates, and ignores a cancelled login result", async () => {
    let finish!: (result: { value: AiAccountStatus }) => void;
    vi.mocked(startProviderAccountLogin).mockResolvedValue({ value: "attempt-1" });
    vi.mocked(waitForProviderAccountLogin).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const update = vi.fn();
    render(<AccountProviderAccess state={{ ...initialState, aiProvider: "gemini_account" }} update={update} desktop onUseApi={vi.fn()} />);
    const button = screen.getByRole("button", { name: "Sign in with Google" });
    await act(async () => { fireEvent.click(button); });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Opening Google sign-in in your browser…");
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
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" })); });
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

  it("shows a plain opening line and no link, phases or console notice on the normal path", async () => {
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ phase: "browser_opened", url: LINK }) });
    await startSignIn();
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole("status")).toHaveTextContent("Opening Google sign-in in your browser…");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByText(/console/i)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: /Open sign-in page/ })).toBeNull();
  });

  it("names xAI for a Grok sign-in", async () => {
    vi.mocked(startProviderAccountLogin).mockResolvedValue({ value: "attempt-x" });
    vi.mocked(waitForProviderAccountLogin).mockResolvedValue({ value: { ...pendingLogin, provider: "grok_account" } });
    render(<AccountProviderAccess state={{ ...initialState, aiProvider: "grok_account" }} update={vi.fn()} desktop onUseApi={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign in with xAI" })); });
    expect(screen.getByRole("status")).toHaveTextContent("Opening xAI sign-in in your browser…");
  });

  it("shows the sign-in link with Open and Copy link after ten seconds without a sign-in", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ phase: "browser_opened", url: LINK }) });
    await startSignIn();
    await act(async () => { await vi.advanceTimersByTimeAsync(9_000); });
    expect(screen.queryByRole("button", { name: /Open sign-in page/ })).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    const fallback = screen.getByRole("group", { name: "Google sign-in link" });
    expect(fallback).toHaveTextContent(LINK);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Open sign-in page" })); });
    // The renderer names only the attempt: the link itself is read in the app.
    expect(openProviderAccountLink).toHaveBeenCalledWith("gemini_account", "attempt-p");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy link" })); });
    expect(writeText).toHaveBeenCalledWith(LINK);
    expect(fallback).toHaveTextContent("Link copied.");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the link on the card next to Try again when the sign-in is still waiting", async () => {
    vi.useFakeTimers();
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ phase: "link", url: LINK }) });
    await startSignIn();
    await act(async () => { await vi.advanceTimersByTimeAsync(181_000); });
    expect(screen.getByRole("alert")).toHaveTextContent("Still waiting for Google.");
    expect(screen.getByRole("group", { name: "Google sign-in link" })).toHaveTextContent(LINK);
  });

  it("gives the client three minutes to prepare, then a minute for its sign-in page", async () => {
    vi.useFakeTimers();
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ phase: "starting" }) });
    await startSignIn();
    expect(screen.getByText(/Preparing the official Gemini client/)).toBeVisible();
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(screen.queryByRole("alert")).toBeNull();
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ phase: "cli_started" }) });
    await act(async () => { await vi.advanceTimersByTimeAsync(1_500); });
    // The client started: its own minute starts now.
    await act(async () => { await vi.advanceTimersByTimeAsync(58_000); });
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(screen.getByRole("alert")).toHaveTextContent("No sign-in page opened within 60 seconds.");
  });

  it("ends in Try again and Copy diagnostics when the browser opened but no sign-in arrived in three minutes", async () => {
    vi.useFakeTimers();
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ phase: "browser_opened", url: LINK }) });
    await startSignIn();
    await act(async () => { await vi.advanceTimersByTimeAsync(179_000); });
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Still waiting for Google. Finish signing in in your browser, or try again.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Copy diagnostics" })).toBeVisible();
  });

  it("ends in Try again and Copy diagnostics when no sign-in page opens within a minute, even with no progress", async () => {
    vi.useFakeTimers();
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ phase: "cli_started", message: "Waiting for the trust question" }) });
    await startSignIn();
    await act(async () => { await vi.advanceTimersByTimeAsync(59_000); });
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("No sign-in page opened within 60 seconds.");
    expect(alert).toHaveTextContent("Last message: Waiting for the trust question");
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Copy diagnostics" })).toBeVisible();
  });

  it("ends with Try again when the helper reports nothing at all for three minutes", async () => {
    vi.useFakeTimers();
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: null, error: undefined } as never);
    await startSignIn();
    await act(async () => { await vi.advanceTimersByTimeAsync(61_000); });
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(screen.getByRole("alert")).toHaveTextContent("The official Gemini client did not start within 3 minutes.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Copy diagnostics" })).toBeVisible();
  });

  it("shows the CLI's failure with Try again and Copy diagnostics", async () => {
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ phase: "failed", message: "provider sign-in did not finish (exit code Some(1))" }) });
    await startSignIn("attempt-f");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("provider sign-in did not finish");
    expect(screen.getByRole("button", { name: "Copy diagnostics" })).toBeVisible();
    vi.mocked(readProviderAccountProgress).mockResolvedValue({ value: progressOf({ phase: "browser_opened", url: LINK }) });
    vi.mocked(startProviderAccountLogin).mockResolvedValue({ value: "attempt-g" });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try again" })); });
    expect(cancelProviderAccountLogin).toHaveBeenCalledWith("gemini_account", "attempt-f");
    expect(startProviderAccountLogin).toHaveBeenCalledTimes(2);
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  const REFUSED = "Google stopped serving Gemini CLI for personal Google accounts (free, Google AI Pro and Google AI Ultra) on 18 June 2026, so this Google account cannot be used here. Use a Gemini API key instead, or another assistant.";

  it("says plainly when Google refuses Gemini CLI for the account, and offers the API key instead of signing in again", async () => {
    const onUseApi = vi.fn();
    render(<AccountProviderAccess state={{ ...initialState, aiProvider: "gemini_account", aiAccount: { available: true, authenticated: false, provider: "gemini_account", model: "gemini-3.8-flash", auth_mode: "provider_account", usage_limited: false, error: REFUSED } }} update={vi.fn()} desktop onUseApi={onUseApi} />);
    expect(screen.getByRole("alert")).toHaveTextContent("18 June 2026");
    expect(screen.queryByRole("button", { name: "Sign in with Google" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Use a Gemini API key instead" }));
    expect(onUseApi).toHaveBeenCalledTimes(1);
  });

  it("ends a sign-in that Google refuses for the account the same way", async () => {
    vi.mocked(startProviderAccountLogin).mockResolvedValue({ value: "attempt-r" });
    vi.mocked(waitForProviderAccountLogin).mockResolvedValue({ value: null, error: REFUSED });
    render(<AccountProviderAccess state={{ ...initialState, aiProvider: "gemini_account" }} update={vi.fn()} desktop onUseApi={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" })); });
    expect(screen.getByRole("alert")).toHaveTextContent("Google stopped serving Gemini CLI for personal Google accounts");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("button", { name: "Use a Gemini API key instead" })).toBeVisible();
  });

  it("says a provider is not signed in yet instead of checking when nothing checks", () => {
    render(<AccountProviderAccess state={{ ...initialState, aiProvider: "grok_account" }} update={vi.fn()} desktop onUseApi={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Not signed in yet");
    expect(screen.queryByText(/Checking Grok/)).toBeNull();
    expect(screen.queryByText(/18 June 2026/)).toBeNull();
  });

  it("shows a sign-in that failed before its window opened on the card", async () => {
    vi.mocked(startProviderAccountLogin).mockResolvedValue({ value: "attempt-e" });
    vi.mocked(waitForProviderAccountLogin).mockResolvedValue({ value: null, error: "Gemini requires a verified Node.js runtime version 20 or newer" });
    render(<AccountProviderAccess state={{ ...initialState, aiProvider: "gemini_account" }} update={vi.fn()} desktop onUseApi={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" })); });
    expect(screen.getByRole("alert")).toHaveTextContent("verified Node.js runtime");
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Copy diagnostics" })).toBeVisible();
  });
});
