import { AccountController, createSessionStore } from "./session";
import type { SessionStore } from "./session";
import { SyncEngine } from "./sync";
import type { SyncStore } from "./sync";
import { IndexedDbSyncStore } from "./sync-store";

export * from "./client";
export * from "./config";
export * from "./session";
export * from "./sync";

/** Builds the controller and the sync engine the screens share. Call once, then `await controller.start()` and `await sync.init()`. */
export async function createAccountServices(options: { sessionStore?: SessionStore; syncStore?: SyncStore } = {}) {
  const controller = new AccountController({ store: options.sessionStore ?? await createSessionStore() });
  const sync = new SyncEngine({
    client: controller.client,
    store: options.syncStore ?? new IndexedDbSyncStore(),
    isSignedIn: () => controller.state.status === "signed-in",
    onUnauthenticated: () => { void controller.forget(); },
  });
  // The accounts acceptance (scripts/run_accounts_acceptance.mjs) makes and reads a project through the sync engine, as the
  // wizard does. Only a build made for it sets the flag.
  if ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_HOI4_ACCOUNTS_ACCEPTANCE === "1") {
    (globalThis as unknown as { __hoi4Accounts?: unknown }).__hoi4Accounts = { controller, sync };
  }
  return { controller, sync };
}
