import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountController, MemorySessionStore } from "../../accounts/session";
import { ServerConfig } from "../../accounts/config";
import { MemorySyncStore, SyncEngine } from "../../accounts/sync";
import { Account, AccountEntry, AccountsProvider } from ".";
import { AVATAR_COLORS, AVATAR_INK, AVATAR_SHADES, avatarColorOf, contrastRatio, derivedAvatarColor, initialsOf } from "./avatar";

afterEach(cleanup);

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;
const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status });
// An account as /auth/me answers before the profile route is live: no avatar_color.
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
  it("gives white initials at least 4.5:1 on every shade", () => {
    for (const color of AVATAR_COLORS) expect(contrastRatio(AVATAR_INK, AVATAR_SHADES[color]), color).toBeGreaterThanOrEqual(4.5);
  });

  it("derives a stable colour from the id when none is chosen", () => {
    expect(derivedAvatarColor(base.id)).toBe(derivedAvatarColor(base.id));
    expect(avatarColorOf({ ...base, avatar_color: null })).toBe(derivedAvatarColor(base.id));
    expect(avatarColorOf({ ...base, avatar_color: "teal" })).toBe("teal");
    // A name this build does not know falls back to the derived colour.
    expect(avatarColorOf({ ...base, avatar_color: "chartreuse" })).toBe(derivedAvatarColor(base.id));
    const spread = new Set(Array.from({ length: 50 }, (_, index) => derivedAvatarColor(`account-${index}`)));
    expect(spread.size).toBeGreaterThan(5);
  });

  it("takes initials from the name", () => {
    expect(initialsOf("Ana Lopez")).toBe("AL");
    expect(initialsOf("ana.lopez")).toBe("AL");
    expect(initialsOf("modder")).toBe("M");
    expect(initialsOf("  ")).toBe("?");
  });
});

describe("Profile", () => {
  it("shows the avatar with initials in the derived colour, and Automatic checked, when the server has no colour", async () => {
    await mount(() => json(404, {}), <Account />);
    expect(await screen.findByRole("heading", { name: "Profile" })).toBeInTheDocument();
    expect(avatarOf()).toHaveTextContent("AL");
    expect(avatarOf()).toHaveAttribute("data-color", derivedAvatarColor(base.id));
    expect(screen.getByRole("radio", { name: "Automatic" })).toBeChecked();
    const group = screen.getByRole("group", { name: "Avatar colour" });
    expect(within(group).getAllByRole("radio")).toHaveLength(11);
    for (const name of ["Red", "Orange", "Amber", "Green", "Teal", "Blue", "Indigo", "Purple", "Pink", "Slate"]) expect(within(group).getByRole("radio", { name })).toBeInTheDocument();
  });

  it("edits the display name and shows the saved one", async () => {
    const { patches } = await mount(() => json(200, { account: { ...base, display_name: "Mira Stone", avatar_color: null } }), <Account />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit display name" }));
    const field = screen.getByLabelText("Display name");
    await waitFor(() => expect(field).toHaveFocus());
    expect(field).toHaveValue("Ana Lopez");
    fireEvent.change(field, { target: { value: "  Mira Stone " } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    expect(await screen.findByText("Mira Stone")).toBeInTheDocument();
    expect(patches()).toEqual([{ display_name: "Mira Stone" }]);
    expect(avatarOf()).toHaveTextContent("MS");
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

  it("picks a colour, and Automatic clears it with null", async () => {
    let saved: string | null = null;
    const { patches } = await mount((_url, init) => {
      saved = (JSON.parse(init.body as string) as { avatar_color: string | null }).avatar_color;
      return json(200, { account: { ...base, avatar_color: saved } });
    }, <Account />);
    fireEvent.click(await screen.findByRole("radio", { name: "Teal" }));
    await waitFor(() => expect(screen.getByRole("radio", { name: "Teal" })).toBeChecked());
    await waitFor(() => expect(avatarOf()).toHaveAttribute("data-color", "teal"));
    expect(await screen.findByText("Your avatar colour is saved.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Automatic" }));
    await waitFor(() => expect(screen.getByRole("radio", { name: "Automatic" })).toBeChecked());
    await waitFor(() => expect(avatarOf()).toHaveAttribute("data-color", derivedAvatarColor(base.id)));
    expect(patches()).toEqual([{ avatar_color: "teal" }, { avatar_color: null }]);
  });

  it("shows the chosen colour from the server", async () => {
    await mount(() => json(200, {}), <Account />, { ...base, avatar_color: "indigo" });
    expect(await screen.findByRole("radio", { name: "Indigo" })).toBeChecked();
    expect(avatarOf()).toHaveAttribute("data-color", "indigo");
  });

  it("says plainly that the profile route is not live yet on a 404, keeps the feature and goes back to the saved colour", async () => {
    await mount(() => json(404, { error: { code: "not_found", message: "Not found." } }), <Account />);
    fireEvent.click(await screen.findByRole("radio", { name: "Pink" }));
    expect(await screen.findByText("Profile changes are not available on the account server yet. Try again later.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Automatic" })).toBeChecked();
    expect(screen.getByRole("group", { name: "Avatar colour" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit display name" }));
    fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "Mira" } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    await waitFor(() => expect(screen.getByLabelText("Display name")).toHaveAccessibleDescription("Profile changes are not available on the account server yet. Try again later."));
  });

  it("shows a refused colour at the colour field", async () => {
    await mount(() => json(400, { error: { code: "invalid_input", message: "That colour is not offered.", affected_ids: { field: "avatar_color" } } }), <Account />);
    fireEvent.click(await screen.findByRole("radio", { name: "Slate" }));
    expect(await screen.findByText("That colour is not offered.")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Avatar colour" })).toHaveAccessibleDescription("That colour is not offered.");
  });

  it("uses native radio buttons in one group, so the arrow keys move between swatches", async () => {
    await mount(() => json(200, {}), <Account />);
    const radios = within(await screen.findByRole("group", { name: "Avatar colour" })).getAllByRole("radio") as HTMLInputElement[];
    expect(new Set(radios.map((radio) => radio.name)).size).toBe(1);
    expect(radios.every((radio) => radio.type === "radio" && !radio.disabled)).toBe(true);
  });
});

describe("AccountEntry avatar", () => {
  it("shows the same avatar on the rail's Account entry", async () => {
    await mount(() => json(200, {}), <AccountEntry />, { ...base, avatar_color: "green" });
    const entry = await screen.findByRole("button", { name: base.display_name });
    const avatar = entry.querySelector(".account-avatar");
    expect(avatar).toHaveTextContent("AL");
    expect(avatar).toHaveAttribute("data-color", "green");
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
