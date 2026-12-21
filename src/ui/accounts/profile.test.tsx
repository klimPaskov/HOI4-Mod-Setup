import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountController, MemorySessionStore } from "../../accounts/session";
import { ServerConfig } from "../../accounts/config";
import { MemorySyncStore, SyncEngine } from "../../accounts/sync";
import { Account, AccountEntry, AccountsProvider } from ".";
import { AVATAR_BACKGROUND, AVATAR_INK, contrastRatio, initialOf } from "./avatar";

afterEach(cleanup);

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;
const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status });
const base = { id: "0b6f3c1e-5a9d-4c1b-9f1e-2d7a8b3c4e5f", email: "ana.lopez@example.test", email_verified: true, display_name: "Ana Lopez" };

async function mount(handler: Handler, ui: React.ReactElement, account: Record<string, unknown> = base) {
  const store = new MemorySessionStore();
  await store.saveToken("tok");
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith("/auth/me")) return json(200, { account });
    if (url.endsWith("/account/sessions")) return json(200, { sessions: [] });
    if (url.includes("/sync/")) return json(200, { projects: [], preferences: {}, version: 1 });
    return handler(url, init);
  });
  const controller = new AccountController({ store, config: new ServerConfig("https://accounts.example.test"), fetchImpl: fetchImpl as never });
  const sync = new SyncEngine({ client: controller.client, store: new MemorySyncStore(), isSignedIn: () => controller.state.status === "signed-in" });
  await controller.start();
  await sync.init();
  render(<AccountsProvider controller={controller} sync={sync}>{ui}</AccountsProvider>);
  const patches = () => fetchImpl.mock.calls.filter(([, init]) => (init as RequestInit).method === "PATCH").map(([, init]) => JSON.parse((init as RequestInit).body as string));
  return { controller, sync, fetchImpl, patches };
}
const avatarOf = () => document.querySelector<HTMLElement>(".account-profile .account-avatar")!;

describe("avatar", () => {
  it("is one plain initial on the neutral circle, at least 4.5:1", () => {
    expect(contrastRatio(AVATAR_INK, AVATAR_BACKGROUND)).toBeGreaterThanOrEqual(4.5);
    expect(initialOf("Ana Lopez")).toBe("A");
    expect(initialOf("modder")).toBe("M");
    expect(initialOf("  ")).toBe("?");
  });
});

describe("Profile", () => {
  it("shows one neutral initial, and no avatar colour choice anywhere", async () => {
    await mount(() => json(404, {}), <Account />, { ...base, avatar_color: "teal" });
    expect(await screen.findByRole("heading", { name: "Profile" })).toBeInTheDocument();
    expect(avatarOf()).toHaveTextContent(/^A$/);
    expect(avatarOf()).not.toHaveAttribute("style");
    expect(avatarOf()).not.toHaveAttribute("data-color");
    expect(screen.queryByRole("group", { name: "Avatar colour" })).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByText("Automatic")).toBeNull();
  });

  it("changes the picture on the avatar itself: Upload, then Replace and Remove", async () => {
    await mount(() => json(204, null), <Account />, { ...base, picture_version: 2 });
    const avatar = await screen.findByRole("button", { name: "Change profile picture" });
    expect(avatar).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(avatar);
    expect(avatar).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(screen.getByRole("button", { name: "Replace picture" })).toHaveFocus());
    expect(screen.getByRole("button", { name: "Remove picture" })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("button", { name: "Replace picture" }), { key: "Escape" });
    await waitFor(() => expect(avatar).toHaveFocus());
    expect(screen.queryByRole("button", { name: "Remove picture" })).toBeNull();
  });

  it("without a picture the avatar offers only Upload", async () => {
    await mount(() => json(200, {}), <Account />);
    fireEvent.click(await screen.findByRole("button", { name: "Add a profile picture" }));
    expect(screen.getByRole("button", { name: "Upload a picture" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove picture" })).toBeNull();
  });

  it("edits the display name and shows the saved one", async () => {
    const { patches } = await mount(() => json(200, { account: { ...base, display_name: "Mira Stone" } }), <Account />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit display name" }));
    const field = screen.getByLabelText("Display name");
    await waitFor(() => expect(field).toHaveFocus());
    expect(field).toHaveValue("Ana Lopez");
    fireEvent.change(field, { target: { value: "  Mira Stone " } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    expect(await screen.findByText("Mira Stone")).toBeInTheDocument();
    expect(patches()).toEqual([{ display_name: "Mira Stone" }]);
    expect(avatarOf()).toHaveTextContent(/^M$/);
    await waitFor(() => expect(screen.getByRole("button", { name: "Edit display name" })).toHaveFocus());
  });

  it("sends an empty name, which the server resets to the address's local part", async () => {
    const { patches } = await mount(() => json(200, { account: { ...base, display_name: "ana.lopez" } }), <Account />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit display name" }));
    fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    expect(await screen.findByText("ana.lopez")).toBeInTheDocument();
    expect(patches()).toEqual([{ display_name: "" }]);
  });

  it("refuses a name over 80 characters at the field without calling the server", async () => {
    const { patches } = await mount(() => json(200, {}), <Account />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit display name" }));
    fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "x".repeat(81) } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    expect(await screen.findByText("Use 80 characters or fewer.")).toBeInTheDocument();
    expect(screen.getByLabelText("Display name")).toHaveAttribute("aria-invalid", "true");
    expect(patches()).toEqual([]);
  });

  it("shows a 400 field error at the field the server names", async () => {
    await mount(() => json(400, { error: { code: "invalid_input", message: "That name cannot be used.", affected_ids: { field: "display_name" } } }), <Account />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit display name" }));
    fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "Bad" } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    const message = await screen.findByText("That name cannot be used.");
    expect(screen.getByLabelText("Display name")).toHaveAccessibleDescription("That name cannot be used.");
    expect(message).toHaveClass("account-field-error");
  });

  it("says plainly that the profile route is not live yet on a 404", async () => {
    await mount(() => json(404, { error: { code: "not_found", message: "Not found." } }), <Account />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit display name" }));
    fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "Mira" } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    await waitFor(() => expect(screen.getByLabelText("Display name")).toHaveAccessibleDescription("Profile changes are not available on the account server yet. Try again later."));
  });

});

describe("AccountEntry avatar", () => {
  it("shows the same avatar on the rail's Account entry", async () => {
    await mount(() => json(200, {}), <AccountEntry />);
    const entry = await screen.findByRole("button", { name: base.display_name });
    const avatar = entry.querySelector(".account-avatar");
    expect(avatar).toHaveTextContent(/^A$/);
    expect(avatar).toHaveAttribute("aria-hidden", "true");
  });
});

describe("Signed-in devices", () => {
  const sessionsCalls = (fetchImpl: { mock: { calls: unknown[][] } }) => fetchImpl.mock.calls.filter(([url]) => String(url).endsWith("/account/sessions")).length;

  it("loads again after each sync, so a device that signed in since shows up", async () => {
    const { sync, fetchImpl } = await mount(() => json(200, {}), <Account />);
    await waitFor(() => expect(sessionsCalls(fetchImpl)).toBe(1));
    await act(async () => { await sync.sync(); });
    await waitFor(() => expect(sessionsCalls(fetchImpl)).toBe(2));
  });

  it("syncs when the Account dialog opens, which loads the list fresh", async () => {
    const { fetchImpl } = await mount(() => json(200, {}), <AccountEntry />);
    const syncCalls = () => fetchImpl.mock.calls.filter(([url]) => String(url).endsWith("/sync/preferences")).length;
    const before = syncCalls();
    fireEvent.click(await screen.findByRole("button", { name: base.display_name }));
    await waitFor(() => expect(syncCalls()).toBeGreaterThan(before));
    await waitFor(() => expect(sessionsCalls(fetchImpl)).toBeGreaterThanOrEqual(2));
  });
});
