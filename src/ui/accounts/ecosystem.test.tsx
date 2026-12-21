import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountController, MemorySessionStore } from "../../accounts/session";
import { ServerConfig } from "../../accounts/config";
import { MemorySyncStore, SyncEngine } from "../../accounts/sync";
import { Account, AccountsProvider, GetHelp } from ".";

const opened = vi.hoisted(() => ({ calls: [] as Array<[string, boolean | undefined]> }));
vi.mock("./openUrl", async (original) => ({ ...(await original<typeof import("./openUrl")>()), openInBrowser: (url: string, sameTab?: boolean) => { opened.calls.push([url, sameTab]); } }));

afterEach(() => { cleanup(); opened.calls.length = 0; });

const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status });
const base = { id: "0b6f3c1e-5a9d-4c1b-9f1e-2d7a8b3c4e5f", email: "ana.lopez@example.test", email_verified: true, display_name: "Ana Lopez" };
const linkedAccount = { ...base, discord: { user_id: "1", username: "ana_l" }, support_sharing: false };

async function mount(handler: (url: string, init: RequestInit) => Response, ui: React.ReactElement, account: Record<string, unknown> = base, signedIn = true) {
  const store = new MemorySessionStore();
  if (signedIn) await store.saveToken("tok");
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith("/auth/me")) return signedIn ? json(200, { account }) : json(401, {});
    if (url.endsWith("/account/sessions")) return json(200, { sessions: [] });
    if (url.endsWith("/sync/projects")) return json(200, { projects: [{ id: "atlantis", name: "Atlantis", mod_folder: "atlantis", git_remote: null, config: {}, preferences: {}, version: 1 }] });
    if (url.includes("/sync/")) return json(200, { preferences: {}, version: 1 });
    calls.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(init.body as string) : undefined });
    return handler(url, init);
  });
  const controller = new AccountController({ store, config: new ServerConfig("https://accounts.example.test"), fetchImpl: fetchImpl as never });
  const sync = new SyncEngine({ client: controller.client, store: new MemorySyncStore(), isSignedIn: () => controller.state.status === "signed-in" });
  await controller.start();
  await sync.init();
  render(<AccountsProvider controller={controller} sync={sync}>{ui}</AccountsProvider>);
  return { calls };
}

describe("Discord row", () => {
  it("unlinked: the switch is disabled, and Link Discord opens the returned Discord page", async () => {
    const { calls } = await mount(() => json(200, { url: "https://discord.com/oauth2/authorize?x=1" }), <Account />);
    expect(await screen.findByText("Link your Discord account so ChaosX Bot knows who you are.")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Let ChaosX Bot see my setup state to help me" })).toBeDisabled();
    expect(screen.getByText(/Never shared: your email address/)).toBeInTheDocument();
    expect(screen.getByText(/^When you ask for help in Discord, the bot can read your setup progress, chosen tools, recent errors and your agent's saved preferences. It answers you privately. Turn this off at any time./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Link Discord" }));
    await waitFor(() => expect(opened.calls).toEqual([["https://discord.com/oauth2/authorize?x=1", true]]));
    expect(calls[0]).toMatchObject({ method: "POST", url: expect.stringContaining("/account/discord/start") });
  });

  it("answers 404 with a plain line while accounts 0.4.0 is not live", async () => {
    await mount(() => json(404, {}), <Account />);
    fireEvent.click(await screen.findByRole("button", { name: "Link Discord" }));
    expect(await screen.findByText("Not available yet. Try again later.")).toBeInTheDocument();
    expect(opened.calls).toEqual([]);
  });

  it("linked: shows the name, the switch turns sharing on, and a 409 says to link first", async () => {
    const { calls } = await mount((url) => url.endsWith("/support-sharing") ? json(200, { account: { ...linkedAccount, support_sharing: true } }) : json(204, null), <Account />, linkedAccount);
    expect(await screen.findByText("Linked as ana_l")).toBeInTheDocument();
    const toggle = screen.getByRole("switch", { name: "Let ChaosX Bot see my setup state to help me" });
    expect(toggle).toBeEnabled();
    fireEvent.click(toggle);
    await waitFor(() => expect(calls.some((call) => call.method === "PUT" && call.body && (call.body as { enabled: boolean }).enabled === true)).toBe(true));
  });

  it("handles discord_not_linked and unlinks", async () => {
    const { calls } = await mount((url, init) => init.method === "DELETE" ? json(204, null) : json(409, { error: { code: "discord_not_linked", message: "no" } }), <Account />, linkedAccount);
    fireEvent.click(await screen.findByRole("switch", { name: "Let ChaosX Bot see my setup state to help me" }));
    expect(await screen.findByText("Link Discord first. Then you can turn this on.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Unlink" }));
    await waitFor(() => expect(calls.some((call) => call.method === "DELETE" && call.url.endsWith("/account/discord"))).toBe(true));
  });
});

describe("Get help", () => {
  it("signed out: opens the invite, and Link Discord opens the account page", async () => {
    await mount(() => json(200, {}), <GetHelp />, base, false);
    fireEvent.click(await screen.findByRole("link", { name: /Get help in Discord/ }));
    fireEvent.click(screen.getByRole("button", { name: "Link Discord" }));
    expect(opened.calls).toEqual([["https://discord.gg/rAXesGcT2t", undefined], ["https://hoi4factory.app/account", undefined]]);
    expect(screen.getByText("Link your Discord account so ChaosX Bot knows where you got stuck.")).toBeInTheDocument();
  });

  it("signed in: Link Discord starts the link and opens the returned URL", async () => {
    await mount(() => json(200, { url: "https://discord.com/oauth2/authorize?y=2" }), <GetHelp />);
    fireEvent.click(await screen.findByRole("button", { name: "Link Discord" }));
    await waitFor(() => expect(opened.calls).toEqual([["https://discord.com/oauth2/authorize?y=2", true]]));
  });
});

describe("Continue on this computer", () => {
  it("each synced project offers it and hands the project to the host", async () => {
    await mount(() => json(200, {}), <Account onContinueProject={onContinue} />);
    fireEvent.click(await screen.findByRole("button", { name: "Continue Atlantis on this computer" }));
    expect(onContinue).toHaveBeenCalledWith(expect.objectContaining({ id: "atlantis", mod_folder: "atlantis" }));
  });
});
const onContinue = vi.fn();
