import { expect, type Page } from "@playwright/test";

// The account screens (D-403), captured in the desktop window and the web
// edition alike. The app runs its real account code: the account server is a
// route stand-in that answers from memory, and a signed-in or conflicted state
// is put in the browser's own storage first, exactly where the app keeps it.
// No server and no network.

export type AccountKind = "signed-out" | "signed-in" | "discord-linked" | "unverified" | "conflict" | "offline";

export interface AccountScene {
  id: string;
  kind: AccountKind;
  /** Link buttons to press inside the account dialog after it opens, in order. */
  links?: string[];
  /** Fields to fill in the dialog, by label, then the button to press. */
  fill?: Record<string, string>;
  /** The button's accessible name, exact for a string. */
  submit?: string | RegExp;
  /** Selects to set in the dialog, by label, after it opens: a saved Setup default shows its save state and Undo. */
  choose?: Record<string, string>;
  /** The name of a multi-select dropdown in the dialog to open before the shot, after the scroll. */
  open?: string | RegExp;
  /** Chooses a stand-in picture for the profile picture, which opens the crop editor. */
  picture?: boolean;
  /** Only the desktop app has this section (This computer, This mod). The web capture skips the scene. */
  desktopOnly?: boolean;
  /** A heading in the dialog to scroll to the top before the shot, for sections below the first screen. */
  scrollTo?: string;
  /** The scene ends outside the dialog (Continue on this computer closes it), so the text is looked for on the page. */
  onPage?: boolean;
  /** The text the capture expects to see before it shoots. */
  expect: string | RegExp;
  /** The text the web edition shows instead, where a browser takes another next step. */
  webExpect?: string | RegExp;
}

const signIn = { "Email address": "modder@example.com", Password: "not-my-password" };
const register = (email: string, password: string) => ({ "Email address": email, Password: password });

export const accountScenes: AccountScene[] = [
  { id: "account-sign-in", kind: "signed-out", expect: "Sign in" },
  { id: "account-sign-in-wrong-password", kind: "signed-out", fill: signIn, submit: "Sign in", expect: "The email address or password is not correct." },
  { id: "account-register", kind: "signed-out", links: ["Create an account"], expect: "Use at least 10 characters." },
  { id: "account-register-password-too-short", kind: "signed-out", links: ["Create an account"], fill: register("new@example.com", "short"), submit: "Create account", expect: "This password is too short. Use at least 10 characters." },
  { id: "account-register-email-used", kind: "signed-out", links: ["Create an account"], fill: register("taken@example.com", "a-long-password"), submit: "Create account", expect: "An account with this email address already exists." },
  { id: "account-register-created", kind: "signed-out", links: ["Create an account"], fill: register("new@example.com", "a-long-password"), submit: "Create account", expect: "Your account is ready" },
  { id: "account-forgot-password", kind: "signed-out", links: ["Forgot your password?"], expect: "Reset your password" },
  { id: "account-reset-sent", kind: "signed-out", links: ["Forgot your password?"], fill: { "Email address": "modder@example.com" }, submit: "Send the reset email", expect: "Check your email" },
  { id: "account-signed-in", kind: "signed-in", expect: "Your account" },
  // The project the open screen edits is queued too, so the count is 1 or more.
  { id: "account-sync-offline", kind: "offline", expect: /Offline\. \d+ (change is|changes are) saved here and will sync when you're back online\./ },
  { id: "account-sync-conflicts", kind: "conflict", links: ["Review"], expect: "Changed on two devices" },
  // Added after the r10 review. They come last so a01 to a11 keep their numbers.
  { id: "account-reset-code-entry", kind: "signed-out", links: ["Forgot your password?", "I already have the code from the email"], expect: "Code from the email" },
  { id: "account-unverified", kind: "unverified", expect: "Check your inbox for the verification link." },
  { id: "account-devices", kind: "signed-in", scrollTo: "Devices and sessions", expect: "Devices and sessions" },
  // Changes are still queued (offline) when the person signs out: the shot shows what the dialog says next.
  { id: "account-sign-out-queued", kind: "offline", submit: /^Sign out .*, this device$/, expect: "Sign in to keep your project settings" },
  // The account page's four sections, the website's order and wording (src/ui/accounts/ACCOUNT-FIELDS.md),
  // each signed in and offline. The capture runs every scene at the window size and at 390 px as well.
  { id: "account-section-profile", kind: "signed-in", scrollTo: "Profile", expect: "Display name" },
  { id: "account-section-settings", kind: "signed-in", scrollTo: "Setup defaults", expect: "Setup assistant" },
  { id: "account-section-security", kind: "signed-in", scrollTo: "Security", expect: "Sign out everywhere" },
  { id: "account-section-data", kind: "signed-in", scrollTo: "Your data", expect: "Synced projects" },
  { id: "account-section-profile-offline", kind: "offline", scrollTo: "Profile", expect: "Needs a connection." },
  { id: "account-section-settings-offline", kind: "offline", scrollTo: "Setup defaults", expect: "Setup assistant" },
  { id: "account-section-security-offline", kind: "offline", scrollTo: "Security", expect: "Needs a connection." },
  { id: "account-section-data-offline", kind: "offline", scrollTo: "Your data", expect: "Offline. This list is this computer's copy." },
  // The settings window's other states: a saved default with Undo, the picture's crop editor, and the desktop-only sections.
  { id: "account-default-saved-undo", kind: "signed-in", choose: { "Setup assistant": "claude" }, scrollTo: "Setup defaults", expect: "Undo" },
  { id: "account-multiselect-open", kind: "signed-in", scrollTo: "Setup defaults", open: /Other coding clients/, expect: "Other coding clients" },
  { id: "account-picture-menu", kind: "signed-in", links: ["Add a profile picture"], expect: "Upload a picture" },
  { id: "account-picture-crop", kind: "signed-in", picture: true, expect: "Use this picture" },
  // The ecosystem links (accounts 0.4.0): the Discord row unlinked and linked with the one ChaosX Bot switch, and Continue on this computer.
  { id: "account-discord-unlinked", kind: "signed-in", scrollTo: "Profile", expect: "Link your Discord account so ChaosX Bot knows who you are." },
  { id: "account-discord-linked-switch", kind: "discord-linked", scrollTo: "Profile", expect: "Linked as modder_1" },
  { id: "account-continue-on-this-computer", kind: "signed-in", links: ["Continue Atlantis Rising on this computer"], onPage: true, expect: "Describe the mod",
    // A browser cannot make the folder, so the web edition asks for it on the start page first.
    webExpect: "Continuing Atlantis Rising" },
  { id: "account-section-computer", kind: "signed-in", desktopOnly: true, scrollTo: "This computer", expect: "This computer" },
];

/** An 8 by 6 PNG with a colour gradient, enough for the crop editor's preview and its sliders. */
const PICTURE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAaklEQVR4nAXBIQEAIBADQOJQgxqrsQboaTRmBo2epsHX4a51vIEAlzjCNlagwmydbzDgJY+4zRWqOFvXGwp0qSNta0Uqzdb9hgNf+sjbXrHKs/W8kSCXOcp2VqLKbL3eqKAu66i2a6VUNT/qkFNxFCr5IQAAAABJRU5ErkJggg==", "base64");

const SERVER = "https://api.hoi4factory.app";
const account = { id: "acc-1", email: "modder@example.com", email_verified: true, display_name: "Modder", has_password: true, created_at: "2026-11-02T10:00:00Z" };
const remote = { id: "atlantis_rising", name: "Atlantis Rising", mod_folder: "atlantis_rising", git_remote: null, config: { selectedComponents: ["mcp.hoi4_agent_tools", "wiki.snapshot", "core.agents", "core.skills", "runtime.agent_sync"] }, preferences: {}, version: 3, updated_at: "2026-12-18T09:12:00Z" };
const local = { id: "atlantis_rising", name: "Atlantis Rising (laptop)", mod_folder: "atlantis_rising", git_remote: null, config: { selectedComponents: ["mcp.hoi4_agent_tools"] }, preferences: {} };
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET, POST, PUT, DELETE" };

function snapshot(kind: AccountKind) {
  const base = { projects: {} as Record<string, unknown>, conflicts: {} as Record<string, unknown>, preferences: { value: { assistant: "openrouter" }, baseVersion: 1, dirty: false }, preferencesConflict: null, lastSyncedAt: "2026-12-19T09:40:00Z" };
  if (kind === "conflict") {
    base.projects[local.id] = { draft: local, baseVersion: 2, dirty: true, deleted: false };
    base.conflicts[local.id] = { local, remote };
  } else if (kind === "offline") {
    base.projects[local.id] = { draft: local, baseVersion: 3, dirty: true, deleted: false };
  } else if (kind === "signed-in" || kind === "discord-linked" || kind === "unverified") {
    base.projects[remote.id] = { draft: { ...local, name: remote.name }, baseVersion: 3, dirty: false, deleted: false };
  }
  return base;
}

/** Answers the account server's routes from memory. Offline drops every route but the account itself, as a lost connection would after the app started. */
export async function stubAccountServer(page: Page, kind: AccountKind): Promise<void> {
  await page.route(`${SERVER}/**`, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const path = new URL(request.url()).pathname.replace(/^\/api\/v1/, "");
    if (kind === "offline" && path !== "/auth/me") return route.abort("internetdisconnected");
    const reply = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(body) });
    if (path === "/auth/signin") return reply({ error: { code: "invalid_credentials", message: "The email address or password is not correct." } }, 401);
    if (path === "/auth/signup") {
      const email = (JSON.parse(request.postData() ?? "{}") as { email?: string }).email;
      if (email === "taken@example.com") return reply({ error: { code: "email_taken", message: "An account with this email address already exists." } }, 409);
      return reply({ account: { ...account, email, email_verified: false }, session_token: "capture-new", verification_email_sent: true });
    }
    if (path === "/auth/password-reset/request") return route.fulfill({ status: 204, headers: CORS });
    if (path === "/auth/signout" || path === "/auth/signout-all") return route.fulfill({ status: 204, headers: CORS });
    if (path === "/auth/resend-verification") return reply({ sent: true, already_verified: false }, 202);
    if (path === "/auth/me") return kind === "signed-out" ? reply({ error: { code: "unauthenticated", message: "Sign in first." } }, 401) : reply({ account: kind === "unverified" ? { ...account, email_verified: false } : kind === "discord-linked" ? { ...account, discord: { user_id: "1", username: "modder_1", linked_at: "2026-12-20T09:00:00Z" }, support_sharing: true } : account });
    if (path === "/account/discord/start") return reply({ url: "https://discord.com/oauth2/authorize?client_id=capture&scope=identify" });
    if (path === "/account/support-sharing") return reply({ account: { ...account, discord: { user_id: "1", username: "modder_1" }, support_sharing: true } });
    if (path === "/account/sessions") return reply({ sessions: [
      { id: "s1", created_at: "2026-12-01T08:00:00Z", last_seen_at: "2026-12-19T09:30:00Z", user_agent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", current: true },
      { id: "s2", created_at: "2026-11-20T18:00:00Z", last_seen_at: "2026-12-17T21:05:00Z", user_agent: "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", current: false },
    ] });
    if (path === "/sync/projects" && request.method() === "GET") return reply({ projects: [remote] });
    if (path === "/sync/preferences" && request.method() === "GET") return reply({ preferences: { assistant: "openrouter" }, version: 1 });
    if (path === "/sync/preferences" && request.method() === "PATCH") {
      const change = JSON.parse(request.postData() ?? "{}") as { set?: Record<string, unknown> };
      return reply({ preferences: { assistant: "openrouter", ...change.set }, version: 2 });
    }
    if (path.startsWith("/sync/") && request.method() === "PUT") return reply(path.startsWith("/sync/projects/") ? { ...remote, version: remote.version + 1 } : { preferences: {}, version: 2 });
    return reply({ error: { code: "not_found", message: "Not in the capture stand-in." } }, 404);
  });
}

/** Puts the session token and the sync snapshot where the app keeps them, then reloads so it starts from them. */
export async function seedAccount(page: Page, kind: AccountKind): Promise<void> {
  if (kind === "signed-out") return;
  await page.evaluate(async ([state]) => {
    const put = (database: string, store: string, key: string, value: unknown) => new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(database, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(store);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const transaction = request.result.transaction(store, "readwrite");
        transaction.objectStore(store).put(value, key);
        transaction.oncomplete = () => { request.result.close(); resolve(); };
        transaction.onerror = () => reject(transaction.error);
      };
    });
    await put("hoi4-mod-setup-account", "kv", "session", "capture-session");
    await put("hoi4-mod-setup-sync", "snapshot", "state", state);
  }, [snapshot(kind)] as const);
  await page.reload({ waitUntil: "domcontentloaded" });
}

/** Opens the account dialog from the rail and follows the scene's links. */
export async function openAccount(page: Page, scene: AccountScene): Promise<void> {
  const entry = page.locator(".account-entry").first();
  await expect(entry, "the rail's Account entry").toBeVisible({ timeout: 15_000 });
  // Signed in, the rail names the account by its display name.
  if (scene.kind !== "signed-out") await expect(entry).toHaveAccessibleName(account.display_name, { timeout: 15_000 });
  await entry.click();
  const dialog = page.getByRole("dialog", { name: "Account" });
  await expect(dialog).toBeVisible();
  for (const link of scene.links ?? []) await dialog.getByRole("button", { name: link, exact: true }).first().click();
  for (const [label, value] of Object.entries(scene.fill ?? {})) await dialog.getByLabel(label, { exact: true }).fill(value);
  if (scene.submit) await dialog.getByRole("button", { name: scene.submit, exact: typeof scene.submit === "string" }).click();
  for (const [label, value] of Object.entries(scene.choose ?? {})) {
    const select = dialog.getByLabel(label, { exact: true });
    // The stored value arrives with the first sync, so wait for it before changing it.
    await expect(select).not.toHaveValue("", { timeout: 15_000 });
    await select.selectOption(value);
  }
  if (scene.picture) await dialog.locator(".account-picture input[type=file]").setInputFiles({ name: "picture.png", mimeType: "image/png", buffer: PICTURE });
  if (scene.scrollTo) {
    const heading = dialog.getByRole("heading", { name: scene.scrollTo, exact: true });
    await expect(heading).toBeVisible({ timeout: 15_000 });
    await heading.evaluate((element) => element.scrollIntoView({ block: "start" }));
  }
  if (scene.open) {
    await dialog.getByRole("button", { name: scene.open }).click();
    await expect(dialog.getByRole("listbox")).toBeVisible({ timeout: 15_000 });
  }
  await expect((scene.onPage ? page : dialog).getByText(scene.expect).first()).toBeVisible({ timeout: 15_000 });
}
