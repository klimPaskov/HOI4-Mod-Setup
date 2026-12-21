import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Welcome, initialState } from "../App";
import type { WizardState } from "../types";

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
    expect(screen.getByText("Choose another free model")).toBeInTheDocument();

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
