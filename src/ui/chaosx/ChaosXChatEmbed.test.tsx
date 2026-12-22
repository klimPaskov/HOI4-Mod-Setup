// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AccountsProvider } from "../accounts/AccountsContext";
import { AccountController } from "../../accounts/session";
import { ChaosXChatEmbed, type ChaosXContext } from "./ChaosXChatEmbed";
import chatCss from "./chaosx-chat.css?raw";

type Call = { method: string; url: string; body?: unknown };

function setup(answer: (call: Call) => { status: number; json?: unknown }, onSignIn = vi.fn(), context: Partial<ChaosXContext> = {}) {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
    const call: Call = { method: init?.method ?? "GET", url, body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined };
    calls.push(call);
    const r = answer(call);
    return new Response(r.status === 204 ? null : JSON.stringify(r.json ?? null), { status: r.status });
  });
  const store = { load: async () => null, save: async () => {}, clear: async () => {} } as never;
  const controller = new AccountController({ store, fetchImpl: fetchImpl as never });
  const sync = {} as never;
  render(<AccountsProvider controller={controller} sync={sync}><ChaosXChatEmbed onSignIn={onSignIn} getContext={() => ({ page: "step:welcome", app_version: "1.0.0", os: "windows", last_error: "NODE_UNSUPPORTED", ...context })} /></AccountsProvider>);
  return { calls, onSignIn };
}

describe("ChaosXChatEmbed", () => {
  beforeEach(() => { delete window.ChaosXChat; document.body.querySelectorAll(".cx-root").forEach((n) => n.remove()); });
  afterEach(() => { cleanup(); document.body.querySelectorAll(".cx-root").forEach((n) => n.remove()); delete window.ChaosXChat; });

  it("renders the launcher on the start screen and opens the panel in place", async () => {
    setup(() => ({ status: 200, json: { messages: [] } }));
    const launcher = await screen.findByRole("button", { name: "Chat with ChaosX Bot" });
    act(() => { window.ChaosXChat!.open(); });
    await waitFor(() => expect(document.querySelector(".cx-root.open")).toBeTruthy());
    expect(launcher.getAttribute("aria-expanded")).toBe("true");
  });

  it("sends the message with a context that holds a signature only", async () => {
    // The widget keeps several chats: it lists them, starts one, then sends the message into it.
    const { calls } = setup((c) => {
      if (c.url.endsWith("/assistant/chats")) return c.method === "POST" ? { status: 200, json: { chat_id: "c1" } } : { status: 200, json: { chats: [], limits: {} } };
      return c.method === "POST" ? { status: 200, json: { reply: "Hello", limits: {} } } : { status: 200, json: { messages: [] } };
    });
    act(() => { window.ChaosXChat!.open(); });
    const box = await screen.findByLabelText("Message to ChaosX Bot");
    fireEvent.change(box, { target: { value: "my install fails" } });
    fireEvent.submit(box.closest("form")!);
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.url.includes("/assistant/messages"))).toBe(true));
    const post = calls.find((c) => c.method === "POST" && c.url.includes("/assistant/messages"))!;
    expect(post.url).toContain("/api/v1/assistant/messages");
    const body = post.body as { message: string; context: Record<string, unknown> };
    expect(body.message).toBe("my install fails");
    expect(body.context).toMatchObject({ surface: "web", page: "step:welcome", last_error: "NODE_UNSUPPORTED" });
    expect(JSON.stringify(body.context)).not.toContain("my install fails");
    await screen.findByText("Hello");
  });

  it("offers sign-in when signed out, and the button calls onSignIn", async () => {
    const { onSignIn } = setup(() => ({ status: 401, json: { error: { code: "unauthenticated" } } }));
    act(() => { window.ChaosXChat!.open(); });
    fireEvent.click(await screen.findByRole("link", { name: "Sign in" }));
    expect(onSignIn).toHaveBeenCalled();
  });

  it("closes an open chat when a window opens, so one Escape closes only that window", async () => {
    setup(() => ({ status: 200, json: { messages: [] } }));
    await waitFor(() => expect(document.querySelector(".cx-root")).toBeTruthy());
    act(() => { window.ChaosXChat!.open(); });
    const root = document.querySelector(".cx-root")!;
    expect(root.classList.contains("open")).toBe(true);
    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    act(() => { document.body.appendChild(dialog); });
    await waitFor(() => expect(root.classList.contains("open")).toBe(false));
    // A chat opened from inside the window (the Help page button) stays open.
    act(() => { window.ChaosXChat!.open(); dialog.appendChild(document.createElement("span")); });
    await waitFor(() => expect(root.classList.contains("open")).toBe(true));
    dialog.remove();
  });

  it("hides the closed bubble under any open window", () => {
    expect(chatCss).toContain('body:has([aria-modal="true"]) .cx-root:not(.open) { display: none; }');
  });

  it("says the chat is not available yet on a 404", async () => {
    setup(() => ({ status: 404, json: { error: { code: "not_found" } } }));
    act(() => { window.ChaosXChat!.open(); });
    await screen.findByText("The chat is not available yet");
  });
});
