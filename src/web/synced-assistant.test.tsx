import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountController, MemorySessionStore } from "../accounts/session";
import { ServerConfig } from "../accounts/config";
import { MemorySyncStore, SyncEngine } from "../accounts/sync";
import { AccountsProvider } from "../ui/accounts";
import WebApp from "./WebApp";

afterEach(cleanup);

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

// The account holds "claude"; this page starts on its own default.
async function services(stored: { preferences: Record<string, unknown>; version: number }) {
  const store = new MemorySessionStore();
  await store.saveToken("tok");
  const puts: unknown[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
    if (url.endsWith("/auth/me")) return json(200, { account: { id: "a", email: "me@example.test", email_verified: true } });
    if (url.endsWith("/sync/preferences") && init.method === "PUT") {
      const body = JSON.parse(init.body as string) as { preferences: Record<string, unknown>; base_version: number };
      puts.push(body.preferences);
      stored.preferences = body.preferences; stored.version = body.base_version + 1;
      return json(200, stored);
    }
    if (url.endsWith("/sync/preferences")) return json(200, stored);
    return json(200, { projects: [], sessions: [] });
  });
  const controller = new AccountController({ store, config: new ServerConfig("https://accounts.example.test"), fetchImpl: fetchImpl as never });
  const sync = new SyncEngine({ client: controller.client, store: new MemorySyncStore(), isSignedIn: () => controller.state.status === "signed-in" });
  await controller.start();
  await sync.init();
  return { controller, sync, puts };
}

const idleCore = { call: () => new Promise(() => undefined), onProgress: () => () => undefined, terminate: () => undefined } as never;
vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));

describe("web edition: the synced assistant", () => {
  it("switches the AI provider to the account's value and pushes nothing", async () => {
    const { controller, sync, puts } = await services({ preferences: { assistant: "claude" }, version: 3 });
    render(<AccountsProvider controller={controller} sync={sync}><WebApp client={idleCore} /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    await waitFor(() => expect(screen.getByLabelText("AI provider")).toHaveValue("claude"));
    await sync.sync();
    expect(puts).toEqual([]);
  });

  it("keeps a desktop-only provider out and the page's own choice in place", async () => {
    const { controller, sync, puts } = await services({ preferences: { assistant: "codex" }, version: 3 });
    render(<AccountsProvider controller={controller} sync={sync}><WebApp client={idleCore} /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    const before = (screen.getByLabelText("AI provider") as HTMLSelectElement).value;
    await sync.sync();
    expect(screen.getByLabelText("AI provider")).toHaveValue(before);
    expect(puts).toEqual([]);
  });

  it("sends a provider the person picks here", async () => {
    const { controller, sync, puts } = await services({ preferences: { assistant: "claude" }, version: 3 });
    render(<AccountsProvider controller={controller} sync={sync}><WebApp client={idleCore} /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: /Create new mod/ }));
    await waitFor(() => expect(screen.getByLabelText("AI provider")).toHaveValue("claude"));
    fireEvent.change(screen.getByLabelText("AI provider"), { target: { value: "gemini" } });
    await waitFor(() => expect(puts).toEqual([{ assistant: "gemini" }]));
    expect(screen.getByLabelText("AI provider")).toHaveValue("gemini");
  });
});
