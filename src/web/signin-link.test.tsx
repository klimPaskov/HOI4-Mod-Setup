import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountController, MemorySessionStore } from "../accounts/session";
import { ServerConfig } from "../accounts/config";
import { MemorySyncStore, SyncEngine } from "../accounts/sync";
import { AccountsProvider } from "../ui/accounts";
import WebApp from "./WebApp";
import { forgetMailLink } from "./mail-links";

afterEach(() => {
  cleanup();
  forgetMailLink();
  window.history.replaceState(null, "", "/");
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

async function services(signedIn: boolean) {
  const store = new MemorySessionStore();
  if (signedIn) await store.saveToken("tok");
  const fetchImpl = vi.fn(async (url: string) => url.endsWith("/auth/me")
    ? json(200, { account: { id: "a", email: "me@example.test", email_verified: true } })
    : json(200, { projects: [], sessions: [], preferences: {}, version: 1 }));
  const controller = new AccountController({ store, config: new ServerConfig("https://accounts.example.test"), fetchImpl: fetchImpl as never });
  const sync = new SyncEngine({ client: controller.client, store: new MemorySyncStore(), isSignedIn: () => controller.state.status === "signed-in" });
  // Not started yet: the page opens the dialog while the sign-in state is still loading.
  return { controller, sync };
}

// A core that is never asked anything: the dialog opens over the start screen.
const idleCore = { call: () => new Promise(() => undefined), onProgress: () => () => undefined, terminate: () => undefined } as never;

// The page asks GitHub for the source on load; nothing here needs an answer.
vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));

describe("the website's Sign in link (?signin=1)", () => {
  it("opens the account dialog on Sign in and clears the address", async () => {
    window.history.replaceState(null, "", "/setup/?signin=1");
    const { controller, sync } = await services(false);
    render(<AccountsProvider controller={controller} sync={sync}><WebApp client={idleCore} /></AccountsProvider>);
    expect(window.location.search).toBe("");
    const dialog = await screen.findByRole("dialog", { name: "Account" });
    await controller.start();
    await waitFor(() => expect(dialog.querySelector("h1")?.textContent).toBe("Sign in"));
  });

  it("opens the Account view for a person who is already signed in", async () => {
    window.history.replaceState(null, "", "/setup/?signin=1");
    const { controller, sync } = await services(true);
    render(<AccountsProvider controller={controller} sync={sync}><WebApp client={idleCore} /></AccountsProvider>);
    await screen.findByRole("dialog", { name: "Account" });
    // Until the sign-in state is known the dialog says so, instead of showing Sign in to a signed-in person.
    expect(screen.getByText("Checking your account…")).toBeInTheDocument();
    await controller.start();
    await waitFor(() => expect(screen.getByRole("dialog", { name: "Account" }).querySelector("h1")?.textContent).toBe("Your account"));
  });
});
