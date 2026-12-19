import { expect, type Page } from "@playwright/test";

// The account screens (D-403), captured in the desktop window and the web
// edition alike. The app runs its real account code: the account server is a
// route stand-in that answers from memory, and a signed-in or conflicted state
// is put in the browser's own storage first, exactly where the app keeps it.
// No server and no network.

export type AccountKind = "signed-out" | "signed-in" | "conflict" | "offline";

export interface AccountScene {
  id: string;
  kind: AccountKind;
  /** Link buttons to press inside the account dialog after it opens, in order. */
  links?: string[];
  /** The element the capture expects to see before it shoots. */
  expect: string;
}

export const accountScenes: AccountScene[] = [
  { id: "account-sign-in", kind: "signed-out", expect: "Sign in" },
  { id: "account-register", kind: "signed-out", links: ["Create an account"], expect: "Create an account" },
  { id: "account-forgot-password", kind: "signed-out", links: ["Forgot your password?"], expect: "Reset your password" },
  { id: "account-signed-in", kind: "signed-in", expect: "Your account" },
  { id: "account-sync-offline", kind: "offline", expect: "change waits to be sent" },
  { id: "account-sync-conflicts", kind: "conflict", links: ["Review"], expect: "Changed on two devices" },
];

const SERVER = "https://api.hoi4factory.app";
const account = { id: "acc-1", email: "modder@example.com", email_verified: true, display_name: "Modder", created_at: "2026-11-02T10:00:00Z" };
const remote = { id: "atlantis_rising", name: "Atlantis Rising", mod_folder: "atlantis_rising", git_remote: null, config: { selectedComponents: ["agent_tools", "kit"] }, preferences: {}, version: 3, updated_at: "2026-12-18T09:12:00Z" };
const local = { id: "atlantis_rising", name: "Atlantis Rising (laptop)", mod_folder: "atlantis_rising", git_remote: null, config: { selectedComponents: ["agent_tools"] }, preferences: {} };
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET, POST, PUT, DELETE" };

function snapshot(kind: AccountKind) {
  const base = { projects: {} as Record<string, unknown>, conflicts: {} as Record<string, unknown>, preferences: { value: {}, baseVersion: 1, dirty: false }, preferencesConflict: null, lastSyncedAt: "2026-12-19T09:40:00Z" };
  if (kind === "conflict") {
    base.projects[local.id] = { draft: local, baseVersion: 2, dirty: true, deleted: false };
    base.conflicts[local.id] = { local, remote };
  } else if (kind === "offline") {
    base.projects[local.id] = { draft: local, baseVersion: 3, dirty: true, deleted: false };
  } else if (kind === "signed-in") {
    base.projects[remote.id] = { draft: { ...local, name: remote.name }, baseVersion: 3, dirty: false, deleted: false };
  }
  return base;
}

/** Answers the account server's routes from memory. Offline drops the sync routes as a lost connection would. */
export async function stubAccountServer(page: Page, kind: AccountKind): Promise<void> {
  await page.route(`${SERVER}/**`, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const path = new URL(request.url()).pathname.replace(/^\/api\/v1/, "");
    if (kind === "offline" && path.startsWith("/sync")) return route.abort("internetdisconnected");
    const reply = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(body) });
    if (path === "/auth/me") return kind === "signed-out" ? reply({ error: { code: "unauthenticated", message: "Sign in first." } }, 401) : reply({ account });
    if (path === "/account/sessions") return reply({ sessions: [
      { id: "s1", created_at: "2026-12-01T08:00:00Z", last_seen_at: "2026-12-19T09:30:00Z", user_agent: "HOI4 Agentic Setup on Windows", current: true },
      { id: "s2", created_at: "2026-11-20T18:00:00Z", last_seen_at: "2026-12-17T21:05:00Z", user_agent: "Firefox on Linux", current: false },
    ] });
    if (path === "/sync/projects" && request.method() === "GET") return reply({ projects: [remote] });
    if (path === "/sync/preferences" && request.method() === "GET") return reply({ preferences: {}, version: 1 });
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
  if (scene.kind !== "signed-out") await expect(entry).toHaveText(account.email, { timeout: 15_000 });
  await entry.click();
  const dialog = page.getByRole("dialog", { name: "Account" });
  await expect(dialog).toBeVisible();
  for (const link of scene.links ?? []) await dialog.getByRole("button", { name: link, exact: true }).first().click();
  await expect(dialog.getByText(scene.expect).first()).toBeVisible({ timeout: 15_000 });
}
