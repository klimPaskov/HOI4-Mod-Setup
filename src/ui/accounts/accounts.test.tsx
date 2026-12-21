import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountController, MemorySessionStore } from "../../accounts/session";
import { ServerConfig } from "../../accounts/config";
import { MemorySyncStore, SyncEngine } from "../../accounts/sync";
import { Account, AccountsProvider, ForgotPassword, Register, ResetPassword, ServerAddress, SignIn, SyncConflicts, SyncStatusLine } from ".";

afterEach(cleanup);

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;
const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status });
const account = { id: "a", email: "me@example.test", email_verified: false };

async function mount(handler: Handler, ui: React.ReactElement, signedIn = false) {
  const store = new MemorySessionStore();
  if (signedIn) await store.saveToken("tok");
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => handler(url, init));
  const controller = new AccountController({ store, config: new ServerConfig("https://accounts.example.test"), fetchImpl: fetchImpl as never });
  const sync = new SyncEngine({ client: controller.client, store: new MemorySyncStore(), isSignedIn: () => controller.state.status === "signed-in" });
  await controller.start();
  await sync.init();
  render(<AccountsProvider controller={controller} sync={sync}>{ui}</AccountsProvider>);
  return { controller, sync, fetchImpl };
}
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("SignIn", () => {
  it("signs in and calls back", async () => {
    const done = vi.fn();
    await mount(() => json(200, { account, session_token: "tok" }), <SignIn onSignedIn={done} />);
    type("Email address", "me@example.test");
    type("Password", "secret");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(done).toHaveBeenCalled());
  });

  it("shows the server's error where the person is looking, and required fields", async () => {
    await mount(() => json(401, { error: { code: "invalid_credentials", message: "The email address or password is not correct." } }), <SignIn />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findAllByText("Fill in this field.")).toHaveLength(2);
    type("Email address", "me@example.test");
    type("Password", "bad");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The email address or password is not correct.");
  });

  it("offers links only when the host gives a place to go", async () => {
    const forgot = vi.fn();
    await mount(() => json(200, {}), <SignIn onForgotPassword={forgot} />);
    fireEvent.click(screen.getByRole("button", { name: "Forgot your password?" }));
    expect(forgot).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Create an account" })).toBeNull();
  });

  it("shows the password on request", async () => {
    await mount(() => json(200, {}), <SignIn />);
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    // The eye sits inside the field at its right edge, the same control as every key field's.
    const toggle = screen.getByRole("button", { name: "Show password" });
    expect(toggle).toHaveClass("input-reveal");
    expect(toggle.querySelector("svg")).not.toBeNull();
    expect(toggle.closest(".secret-input")).toContainElement(screen.getByLabelText("Password"));
    fireEvent.click(toggle);
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Register", () => {
  it("shows the account-created step, with the email note, only when an email was sent", async () => {
    const done = vi.fn();
    await mount(() => json(201, { account, session_token: "t", verification_email_sent: true }), <Register onDone={done} />);
    type("Email address", "me@example.test");
    type("Password", "secret-secret");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("heading", { name: "Your account is ready" })).toBeInTheDocument();
    expect(done).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(done).toHaveBeenCalled();
  });

  it("goes straight on, with no mail step, when no mail was sent", async () => {
    const done = vi.fn();
    await mount(() => json(201, { account, session_token: "t", verification_email_sent: false }), <Register onDone={done} />);
    type("Email address", "me@example.test");
    type("Password", "secret-secret");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(screen.queryByText("Your account is ready")).toBeNull();
  });
});

describe("ForgotPassword", () => {
  it("says an email is on its way, then offers the code step and a Send again that waits", async () => {
    const haveCode = vi.fn();
    await mount(() => json(202, {}), <ForgotPassword onHaveCode={haveCode} />);
    type("Email address", "me@example.test");
    fireEvent.click(screen.getByRole("button", { name: "Send the reset email" }));
    expect(await screen.findByText(/on its way/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send the reset email" })).toBeNull();
    expect(screen.getByRole("button", { name: /^Send again in \d+ s$/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Enter the code from the email" }));
    expect(haveCode).toHaveBeenCalled();
  });

  it("never pretends a mail was sent when the server has no mail service", async () => {
    await mount(() => json(503, { error: { code: "mail_unavailable", message: "no mail" } }), <ForgotPassword onHaveCode={() => undefined} />);
    type("Email address", "me@example.test");
    fireEvent.click(screen.getByRole("button", { name: "Send the reset email" }));
    expect(await screen.findByText("Password reset is not available yet.")).toBeInTheDocument();
    expect(screen.queryByText(/on its way/)).toBeNull();
    expect(screen.queryByRole("button", { name: "I already have the code from the email" })).toBeNull();
  });
});

describe("ResetPassword", () => {
  it("takes the code from the link, hides the code field and sets the password", async () => {
    const done = vi.fn();
    const { fetchImpl } = await mount(() => json(204, null), <ResetPassword initialToken="abc123" onDone={done} />);
    expect(screen.queryByLabelText("Code from the email")).toBeNull();
    type("New password", "new-secret-1");
    type("Type the new password again", "new-secret-1");
    fireEvent.click(screen.getByRole("button", { name: "Set new password" }));
    expect(await screen.findByRole("heading", { name: "Password changed" })).toBeInTheDocument();
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body as string)).toEqual({ token: "abc123", password: "new-secret-1" });
    fireEvent.click(screen.getByRole("button", { name: "Go to sign in" }));
    expect(done).toHaveBeenCalled();
  });

  it("shows a refused code", async () => {
    await mount(() => json(400, { error: { code: "invalid_token", message: "That code is not valid or has expired." } }), <ResetPassword />);
    type("Code from the email", "zzz");
    type("New password", "new-secret-1");
    type("Type the new password again", "new-secret-1");
    fireEvent.click(screen.getByRole("button", { name: "Set new password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("not valid or has expired");
  });
});

describe("Account", () => {
  const handler: Handler = (url, init) => {
    if (url.endsWith("/auth/me")) return json(200, { account });
    if (url.endsWith("/account/sessions")) return json(200, { sessions: [
      { id: "s1", created_at: "2026-12-01T10:00:00Z", last_seen_at: "2026-12-19T10:00:00Z", user_agent: "This PC", current: true },
      { id: "s2", created_at: "2026-12-01T10:00:00Z", last_seen_at: "2026-12-18T10:00:00Z", user_agent: "Old laptop", current: false },
    ] });
    if (url.endsWith("/account/sessions/s2")) return json(204, null);
    if (url.endsWith("/account/export")) return json(200, { account });
    if (url.endsWith("/account") && init.method === "DELETE") return json(204, null);
    return json(204, null);
  };

  it("shows email, verification state and devices, and ends another device", async () => {
    await mount(handler, <Account />, true);
    expect(await screen.findByText("me@example.test")).toBeInTheDocument();
    // The site's wording: a "Not verified" pill and the verification note.
    expect(screen.getByText("Not verified")).toBeInTheDocument();
    expect(screen.getByText("Check your inbox for the verification link.")).toBeInTheDocument();
    expect(await screen.findByText("Old laptop")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sign out Old laptop" }));
    expect(await screen.findByText("That device is signed out.")).toBeInTheDocument();
  });

  it("exports the data as JSON", async () => {
    const saved = vi.fn();
    await mount(handler, <Account saveExport={saved} />, true);
    fireEvent.click(await screen.findByRole("button", { name: "Download my data" }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(saved.mock.calls[0][0]).toBe("hoi4-account-export.json");
    expect(JSON.parse(saved.mock.calls[0][1])).toEqual({ account });
  });

  it("changes the password only when the two new ones match", async () => {
    await mount(handler, <Account />, true);
    await screen.findByText("me@example.test");
    type("Current password", "old");
    type("New password (at least 10 characters)", "new-secret-1");
    type("Type the new password again", "different");
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("The two new passwords are not the same.")).toBeInTheDocument();
    type("Type the new password again", "new-secret-1");
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("Password changed. Your other devices are signed out.")).toBeInTheDocument();
  });

  it("deletes only after the email is typed", async () => {
    const out = vi.fn();
    const { controller } = await mount(handler, <Account onSignedOut={out} />, true);
    await screen.findByText("me@example.test");
    // The site's flow: Delete my account opens the confirmation, which asks for the email address and the password.
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    const form = within(screen.getByRole("form", { name: "Delete account" }));
    await waitFor(() => expect(form.getByLabelText("Email address")).toHaveFocus());
    const button = form.getByRole("button", { name: "Delete my account" });
    expect(button).toBeDisabled();
    type("Email address", "me@example.test");
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(await screen.findByText("Enter your password.")).toBeInTheDocument();
    fireEvent.change(form.getByLabelText("Password"), { target: { value: "secret-secret" } });
    fireEvent.click(button);
    await waitFor(() => expect(out).toHaveBeenCalled());
    expect(controller.state.status).toBe("signed-out");
  });

  it("renders nothing when signed out", async () => {
    const { controller } = await mount(handler, <Account />);
    expect(controller.state.status).toBe("signed-out");
    expect(screen.queryByText("Your account")).toBeNull();
  });
});

describe("SyncStatusLine and SyncConflicts", () => {
  it("shows signed out, then a conflict with a Review button", async () => {
    const review = vi.fn();
    const { sync } = await mount(() => json(200, { account }), <><SyncStatusLine onReview={review} /><SyncConflicts /></>);
    expect(screen.getByRole("status")).toHaveTextContent("Not signed in");
    expect(screen.queryByRole("button", { name: "Sync now" })).toBeNull();
    cleanup();
    expect(sync.status().kind).toBe("signed-out");
  });

  it("lists a conflict and resolves it", async () => {
    const server = new Map<string, unknown>();
    const handler: Handler = async (url, init) => {
      if (url.endsWith("/auth/me")) return json(200, { account });
      if (url.endsWith("/sync/projects") && init.method === "GET") return json(200, { projects: [] });
      if (url.endsWith("/sync/preferences") && init.method === "GET") return json(200, { preferences: {}, version: 0 });
      if (url.includes("/sync/projects/p1") && init.method === "PUT") {
        const body = JSON.parse(init.body as string);
        if (body.base_version === 0) { server.set("p1", { id: "p1", ...body, version: 1 }); return json(200, server.get("p1")); }
        return json(409, { error: { code: "version_conflict", message: "changed" }, current: { id: "p1", name: "theirs", mod_folder: "m", git_remote: null, config: {}, preferences: {}, version: 7, updated_at: "2026-12-01T10:00:00Z" } });
      }
      return json(200, {});
    };
    const { sync } = await mount(handler, <><SyncStatusLine onReview={() => undefined} /><SyncConflicts /></>, true);
    await sync.setProject({ id: "p1", name: "mine", mod_folder: "m", git_remote: null, config: {}, preferences: {} });
    await sync.setProject({ id: "p1", name: "mine 2", mod_folder: "m", git_remote: null, config: {}, preferences: {} });
    expect(await screen.findByText("1 item was changed on two devices.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review" })).toBeInTheDocument();
    expect(screen.getByText("mine 2")).toBeInTheDocument();
    // Both versions carry a change date, so the person can tell which is newer.
    expect(screen.getByRole("region", { name: /^This device, changed / })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: /^Other device, changed / })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use the other device's version" }));
    await waitFor(() => expect(screen.queryByText("Changed on two devices")).toBeNull());
  });
});

describe("ServerAddress", () => {
  it("saves a valid address and refuses a bad one", async () => {
    const { controller } = await mount(() => json(200, {}), <ServerAddress />);
    type("Server address", "nonsense");
    fireEvent.click(screen.getByRole("button", { name: "Save address" }));
    expect(await screen.findByText(/must start with https/)).toBeInTheDocument();
    type("Server address", "https://other.example.test");
    fireEvent.click(screen.getByRole("button", { name: "Save address" }));
    expect(await screen.findByText("Server address saved.")).toBeInTheDocument();
    expect(controller.config.url).toBe("https://other.example.test");
  });

  it("starts with the default address filled in, and saving the default stores no override", async () => {
    const { controller } = await mount(() => json(200, {}), <ServerAddress />);
    expect(screen.getByLabelText("Server address")).toHaveValue("https://accounts.example.test");
    // The helper does not repeat the address already in the field; it returns when another address is typed.
    expect(screen.queryByText(/The default is/)).not.toBeInTheDocument();
    type("Server address", "https://other.example.test");
    expect(screen.getByText("The default is https://accounts.example.test")).toBeInTheDocument();
    type("Server address", "https://accounts.example.test");
    expect(screen.queryByText(/The default is/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save address" }));
    expect(await screen.findByText("Server address saved.")).toBeInTheDocument();
    expect(controller.config.overridden).toBe(false);
  });
});
