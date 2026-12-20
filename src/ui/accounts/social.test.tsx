import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountController, MemorySessionStore } from "../../accounts/session";
import { ServerConfig } from "../../accounts/config";
import { MemorySyncStore, SyncEngine } from "../../accounts/sync";
import { setSocialNotice } from "../../accounts/social";
import type { SocialAttempt, SocialOutcome, SocialProvider } from "../../accounts/social";
import { AccountEntry, AccountsProvider } from ".";
import { SignIn } from "./SignIn";
import { Register } from "./Register";

afterEach(cleanup);

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const account = { id: "a", email: "me@example.test", email_verified: true };

function services(handler: (url: string, init: RequestInit) => Response) {
  const store = new MemorySessionStore();
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => handler(url, init));
  const controller = new AccountController({ store, config: new ServerConfig("https://accounts.example.test"), fetchImpl: fetchImpl as never });
  const sync = new SyncEngine({ client: controller.client, store: new MemorySyncStore(), isSignedIn: () => controller.state.status === "signed-in" });
  return { controller, sync, store, fetchImpl };
}

const server = (providers: string[] = ["discord", "google", "github"]) => (url: string, init: RequestInit): Response => {
  if (url.endsWith("/auth/providers")) return json(200, { providers });
  if (/\/auth\/(discord|google|github)\/start$/.test(url)) return json(200, { url: "https://discord.com/oauth2/authorize?state=x", expires_in: 600 });
  if (url.endsWith("/auth/handoff")) {
    const body = JSON.parse(init.body as string);
    return body.handoff === "good-code" ? json(200, { account, session_token: "session-1" }) : json(400, { error: { code: "invalid_handoff", message: "x" } });
  }
  return json(200, { projects: [], preferences: {}, version: 1 });
};

/** An attempt whose wait the test resolves. */
function controllable(opened = true) {
  let finish: (outcome: SocialOutcome) => void = () => undefined;
  const started: SocialProvider[] = [];
  const cancel = vi.fn(async () => finish({ status: "cancelled" }));
  const factory = (provider: SocialProvider): SocialAttempt => {
    started.push(provider);
    return {
      begin: async () => ({ redirectUri: "http://127.0.0.1:5000/hoi4-agentic-setup/signed-in?state=s", codeChallenge: "c".repeat(43) }),
      open: async () => opened,
      wait: () => new Promise((resolve) => { finish = resolve; }),
      cancel,
    };
  };
  return { factory, started, cancel, finish: (outcome: SocialOutcome) => act(async () => finish(outcome)) };
}

describe("Continue with Discord, Google and GitHub", () => {
  it("shows the three buttons with their logos above the email form, with the divider, on Sign in and Create an account", async () => {
    const { controller, sync } = services(server());
    const view = render(<AccountsProvider controller={controller} sync={sync}><SignIn /></AccountsProvider>);
    const group = screen.getByRole("group", { name: "Sign in with another account" });
    const buttons = within(group).getAllByRole("button").map((button) => button.textContent);
    expect(buttons).toEqual(["Continue with Discord", "Continue with Google", "Continue with GitHub"]);
    for (const button of within(group).getAllByRole("button")) expect(button.querySelector("svg.social-logo")).not.toBeNull();
    const divider = screen.getByText("or use your email");
    // Social buttons first, then the divider, then the email field.
    expect(group.compareDocumentPosition(divider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(divider.compareDocumentPosition(screen.getByLabelText("Email address")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    view.unmount();
    render(<AccountsProvider controller={controller} sync={sync}><Register /></AccountsProvider>);
    expect(within(screen.getByRole("group", { name: "Sign in with another account" })).getAllByRole("button")).toHaveLength(3);
    expect(screen.getByText("or use your email")).toBeInTheDocument();
  });

  it("shows only the providers the server lists, and none without a list entry", async () => {
    const { controller, sync } = services(server(["github"]));
    const view = render(<AccountsProvider controller={controller} sync={sync}><SignIn /></AccountsProvider>);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Continue with Discord" })).toBeNull());
    expect(screen.getByRole("button", { name: "Continue with GitHub" })).toBeInTheDocument();
    view.unmount();
    const empty = services(server([]));
    render(<AccountsProvider controller={empty.controller} sync={empty.sync}><SignIn /></AccountsProvider>);
    await waitFor(() => expect(screen.queryByText("or use your email")).toBeNull());
  });

  it("starts the flow, shows the waiting state with Copy link and Cancel, and signs in with the handoff", async () => {
    const { controller, sync, store, fetchImpl } = services(server());
    const flow = controllable();
    const done = vi.fn();
    render(<AccountsProvider controller={controller} sync={sync}><SignIn onSignedIn={done} socialAttempt={flow.factory} /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Discord" }));
    expect(flow.started).toEqual(["discord"]);
    expect(await screen.findByText("Finish signing in in your browser")).toBeInTheDocument();
    expect(screen.getByText(/The Discord page is open in your browser/)).toBeInTheDocument();
    expect(fetchImpl.mock.calls.some(([url]) => String(url).endsWith("/auth/discord/start"))).toBe(true);
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    expect(await screen.findByText("Link copied. Open it in your browser.")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith("https://discord.com/oauth2/authorize?state=x");
    vi.unstubAllGlobals();
    await flow.finish({ status: "signed_in", handoff: "good-code", code_verifier: "v" });
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(await store.loadToken()).toBe("session-1");
    expect(controller.state.status).toBe("signed-in");
  });

  it("cancels: the buttons come back and the attempt is stopped", async () => {
    const { controller, sync } = services(server());
    const flow = controllable();
    render(<AccountsProvider controller={controller} sync={sync}><SignIn socialAttempt={flow.factory} /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Continue with GitHub" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(flow.cancel).toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Continue with GitHub" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says when the browser did not open, and shows the server's reason when it failed", async () => {
    const { controller, sync } = services(server());
    const flow = controllable(false);
    render(<AccountsProvider controller={controller} sync={sync}><Register socialAttempt={flow.factory} /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(await screen.findByText("The browser did not open. Copy the link and open it in your browser.")).toBeInTheDocument();
    await flow.finish({ status: "failed", reason: "google_email_unavailable" });
    expect(await screen.findByText(/Google did not share a verified email address/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
  });

  it("stops the attempt when the dialog closes", async () => {
    const { controller, sync } = services(server());
    const flow = controllable();
    const view = render(<AccountsProvider controller={controller} sync={sync}><SignIn socialAttempt={flow.factory} /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Discord" }));
    await screen.findByText("Finish signing in in your browser");
    view.unmount();
    expect(flow.cancel).toHaveBeenCalled();
  });

  it("shows a web sign-in that came back failed after its redirect", async () => {
    const { controller, sync } = services(server());
    setSocialNotice("Discord sign-in was cancelled.");
    render(<AccountsProvider controller={controller} sync={sync}><SignIn /></AccountsProvider>);
    expect(await screen.findByText("Discord sign-in was cancelled.")).toBeInTheDocument();
  });

  it("keeps the first focus on the email field when the dialog opens", async () => {
    const { controller, sync } = services(server());
    await controller.start();
    render(<AccountsProvider controller={controller} sync={sync}><AccountEntry /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(screen.getByLabelText("Email address")).toHaveFocus();
    expect(screen.getByRole("button", { name: "Continue with Discord" })).toBeInTheDocument();
  });
});
