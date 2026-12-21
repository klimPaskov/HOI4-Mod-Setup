import { AccountController, createSessionStore } from "./session";
import type { SessionStore } from "./session";
import { SyncEngine } from "./sync";
import type { SyncStore } from "./sync";
import { IndexedDbSyncStore } from "./sync-store";

export * from "./client";
export * from "./config";
export * from "./preferences";
export * from "./session";
export * from "./social";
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
  return { controller, sync };
}
