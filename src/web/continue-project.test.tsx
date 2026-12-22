// @vitest-environment jsdom
// "Continue on this computer" in the web edition. A browser cannot make a mod
// folder, so it always asks for this computer's folder on the start page and
// never jumps ahead to "Describe the mod" as the desktop app can.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountController, MemorySessionStore } from "../accounts/session";
import { ServerConfig } from "../accounts/config";
import { MemorySyncStore, SyncEngine } from "../accounts/sync";
import { AccountsProvider } from "../ui/accounts";
import WebApp from "./WebApp";

afterEach(cleanup);

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const project = { id: "atlantis_rising", name: "Atlantis Rising", mod_folder: "atlantis_rising", git_remote: null, config: {}, preferences: {}, version: 3, updated_at: "2026-12-18T09:12:00Z" };

const idleCore = { call: () => new Promise(() => undefined), onProgress: () => () => undefined, terminate: () => undefined } as never;
vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));

describe("web edition: Continue on this computer", () => {
  it("returns to the start page, asks for the folder and offers to choose it", async () => {
    const store = new MemorySessionStore();
    await store.saveToken("tok");
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith("/auth/me")) return json(200, { account: { id: "a", email: "me@example.test", email_verified: true } });
      if (url.endsWith("/sync/preferences")) return json(200, { preferences: {}, version: 1 });
      return json(200, { projects: [project], sessions: [] });
    });
    const controller = new AccountController({ store, config: new ServerConfig("https://accounts.example.test"), fetchImpl: fetchImpl as never });
    const sync = new SyncEngine({ client: controller.client, store: new MemorySyncStore(), isSignedIn: () => controller.state.status === "signed-in" });
    await controller.start();
    await sync.init();
    render(<AccountsProvider controller={controller} sync={sync}><WebApp client={idleCore} /></AccountsProvider>);

    fireEvent.click(screen.getByRole("button", { name: "me" }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue Atlantis Rising on this computer" }));

    expect(screen.queryByRole("dialog", { name: "Account" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Continuing Atlantis Rising/ })).toBeInTheDocument();
    expect(screen.getByText(/Choose or drop this computer's folder/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Describe the mod" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Choose the mod folder" }));
    expect(screen.getByRole("heading", { name: "Choose the mod folder" })).toBeInTheDocument();
  });
});
