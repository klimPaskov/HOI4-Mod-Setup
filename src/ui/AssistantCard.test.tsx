import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Welcome, initialState } from "../App";
import { readAiAccount, readAiModels, storeAiProviderCredential } from "../lib/tauri";
import { BEST_FREE_MODEL } from "../freeModels";
import type { AiAccountStatus, WizardState } from "../types";

vi.mock("../lib/tauri", async () => {
  const actual = await vi.importActual<typeof import("../lib/tauri")>("../lib/tauri");
  return { ...actual, readAiAccount: vi.fn(), readAiModels: vi.fn().mockResolvedValue([]), storeAiProviderCredential: vi.fn() };
});

beforeEach(() => {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
});
afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  cleanup();
});

function ControlledWelcome({ start }: { start?: Partial<WizardState> }) {
  const [state, setState] = useState<WizardState>({ ...initialState, ...start });
  return <Welcome state={state} update={(patch) => setState((current) => ({ ...current, ...patch }))} />;
}

describe("the free assistant's models", () => {
  const model = (id: string, display_name: string, state: string, is_default = false) => ({ id, display_name, host: "Cloudflare", good_at: "fast", state, is_default, free: true, default_reasoning_effort: "high" as const, supported_reasoning_efforts: ["high" as const] });

  it("offers the relay's live list below its own choice, and keeps a choice", async () => {
    vi.mocked(readAiModels).mockResolvedValue([model("a/first", "First", "used_up"), model("a/second", "Second", "ready", true)]);
    render(<ControlledWelcome start={{ aiProvider: "free", aiModel: BEST_FREE_MODEL }} />);
    const select = await screen.findByLabelText("Model");
    expect(select).toHaveValue(BEST_FREE_MODEL);
    expect(screen.getByRole("option", { name: "Best free model, chosen for you" })).toBeInTheDocument();
    expect(screen.getByText("Second answers now.")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "First (Cloudflare, fast), used up for today" })).toBeDisabled();
    fireEvent.change(select, { target: { value: "a/second" } });
    expect(screen.getByLabelText("Model")).toHaveValue("a/second");
    vi.mocked(readAiModels).mockResolvedValue([]);
  });
});

describe("Setup assistant card modes", () => {
  it("switches between the Free model, Your account and API key tiles", () => {
    render(<ControlledWelcome start={{ aiProvider: "claude_account", aiAccount: { available: true, authenticated: false, provider: "claude_account", model: initialState.aiModel, auth_mode: "claude_account", usage_limited: false } }} />);
    const free = () => screen.getByRole("button", { name: /Free model/i });
    const account = () => screen.getByRole("button", { name: "Your account" });
    const apiKey = () => screen.getByRole("button", { name: "API key" });
    expect(account()).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("AI provider")).toHaveValue("claude_account");
    expect(screen.getByRole("button", { name: "Sign in to Claude" })).toBeInTheDocument();

    fireEvent.click(apiKey());
    expect(apiKey()).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("AI provider")).toHaveValue("claude");
    expect(screen.getByLabelText("Anthropic API key")).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: "Show key" })).toBeInTheDocument();

    fireEvent.click(free());
    expect(free()).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByLabelText("AI provider")).not.toBeInTheDocument();
    expect(screen.getByText(/No account or key is needed/)).toBeInTheDocument();
    expect(screen.getByText("Best free model, chosen for you")).toBeInTheDocument();

    fireEvent.click(account());
    expect(account()).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("AI provider")).toHaveValue("claude_account");
  });

  it("switches from a Gemini account to its API key from the link row", () => {
    render(<ControlledWelcome start={{ aiProvider: "gemini_account", aiModel: "gemini-3.8-flash", aiReasoningEffort: "high" }} />);
    expect(screen.getByRole("button", { name: "Your account" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use a Gemini API key instead" }));
    expect(screen.getByRole("button", { name: "API key" })).toHaveAttribute("aria-pressed", "true");
    const picker = screen.getByLabelText("AI provider") as HTMLSelectElement;
    expect(picker).toHaveValue("gemini");
    expect(screen.getByLabelText("Gemini API key")).toBeInTheDocument();
    // Every provider stays offered by the picker.
    const values = Array.from(picker.options).map((option) => option.value);
    for (const id of ["claude_account", "codex", "gemini_account", "grok_account", "claude", "gemini", "grok", "kimi", "glm", "deepseek", "openrouter", "local", "custom"]) {
      expect(values).toContain(id);
    }
  });

  it("keeps the DeepSeek, Grok and OpenRouter providers reachable from the API key tile", () => {
    render(<ControlledWelcome start={{ aiProvider: "claude_account" }} />);
    fireEvent.click(screen.getByRole("button", { name: "API key" }));
    const picker = screen.getByLabelText("AI provider") as HTMLSelectElement;
    for (const id of ["deepseek", "grok", "openrouter"]) {
      fireEvent.change(picker, { target: { value: id } });
      expect(screen.getByLabelText("AI provider")).toHaveValue(id);
      expect(screen.getByRole("button", { name: "API key" })).toHaveAttribute("aria-pressed", "true");
    }
  });
});

describe("Setup assistant card connection check", () => {
  const account = (patch: Partial<AiAccountStatus>): AiAccountStatus => ({ available: true, authenticated: false, provider: "claude", model: "claude-haiku-5-5", auth_mode: "api_key", usage_limited: false, ...patch });
  const claude: Partial<WizardState> = { aiProvider: "claude", aiModel: "claude-haiku-5-5", aiEndpoint: "https://api.anthropic.com/v1/messages" };
  const connectWith = (answer: AiAccountStatus) => {
    vi.mocked(storeAiProviderCredential).mockResolvedValue(true as never);
    vi.mocked(readAiAccount).mockResolvedValue(answer);
    render(<ControlledWelcome start={claude} />);
    fireEvent.change(screen.getByLabelText("Anthropic API key"), { target: { value: "sk-test-key" } });
    fireEvent.click(screen.getByRole("button", { name: /^Connect Claude/ }));
  };

  it("asks the service at once for a fresh key and shows its refusal once", async () => {
    const refusal = "The key was not accepted. Check it and connect again.";
    connectWith(account({ error: refusal }));
    await waitFor(() => expect(screen.getAllByText(refusal)).toHaveLength(1));
    expect(storeAiProviderCredential).toHaveBeenCalledWith("claude", "sk-test-key");
    expect(readAiAccount).toHaveBeenCalled();
    expect(screen.queryByText("Your key or sign-in was not accepted")).not.toBeInTheDocument();
    expect(screen.queryByText(/is connected/)).not.toBeInTheDocument();
    // The stored key can be checked again without typing it anew.
    await waitFor(() => expect(screen.getByRole("button", { name: /^Connect Claude/ })).toBeEnabled());
  });

  it("says a key that could not be checked is saved, not connected", async () => {
    connectWith(account({ authenticated: true, auth_mode: "api_key_unchecked" }));
    expect(await screen.findByText("Key saved. It is checked when you continue.")).toBeInTheDocument();
    expect(screen.queryByText(/is connected/)).not.toBeInTheDocument();
  });

  it("never speaks of a key for a local model that could not be checked", async () => {
    vi.mocked(readAiAccount).mockResolvedValue(account({ authenticated: true, provider: "local", model: "m", auth_mode: "api_key_unchecked" }));
    render(<ControlledWelcome start={{ aiProvider: "local", aiModel: "m", aiEndpoint: "http://127.0.0.1:11434/v1/chat/completions" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Connect Local model" }));
    expect(await screen.findByText("Address saved. It is checked when you continue.")).toBeInTheDocument();
    expect(screen.queryByText(/Key saved/)).not.toBeInTheDocument();
  });

  it("raises no alert before Connect was pressed, and never speaks of a key for a local model", () => {
    const local: Partial<WizardState> = { aiProvider: "local", aiModel: "m", aiEndpoint: "http://127.0.0.1:11434/v1/chat/completions" };
    for (const error of ["invalid input: AI model must be non-empty and at most 256 bytes", "Nothing answers at this address. Start your local model app, then connect again."]) {
      render(<ControlledWelcome start={{ ...local, aiAccount: account({ provider: "local", model: "m", available: false, error }) }} />);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.queryByText(error)).not.toBeInTheDocument();
      expect(screen.queryByText(/key or sign-in/i)).not.toBeInTheDocument();
      expect(screen.getByText("Enter the Local model details and connect.")).not.toHaveClass("callout");
      cleanup();
    }
  });

});
