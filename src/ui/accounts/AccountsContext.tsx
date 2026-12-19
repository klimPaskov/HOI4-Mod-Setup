// Gives the account screens the controller and the sync engine. The host
// creates both once and mounts the provider near the top of the app.

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { AccountController, AuthState } from "../../accounts/session";
import type { SyncEngine, SyncStatus } from "../../accounts/sync";

export interface AccountsServices {
  controller: AccountController;
  sync: SyncEngine;
}

const Context = createContext<AccountsServices | null>(null);

export function AccountsProvider({ controller, sync, children }: AccountsServices & { children: ReactNode }) {
  // One value per pair, so a re-render of the host does not restart what depends on it.
  const value = useMemo(() => ({ controller, sync }), [controller, sync]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** The services, or null where the host mounted no provider (tests, signed-out builds). */
/**
 * Mounts the account services once they are ready. The app renders at once and
 * keeps working signed out: until the services exist, or if they cannot start,
 * the account entry and sync simply stay hidden.
 */
export function AccountsHost({ create, children }: { create: () => Promise<AccountsServices>; children: ReactNode }) {
  const [services, setServices] = useState<AccountsServices | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const created = await create();
        await created.controller.start();
        await created.sync.init();
        if (live) setServices(created);
      } catch {
        // No account features this run (for example storage blocked). Nothing else changes.
      }
    })();
    return () => { live = false; };
  }, [create]);
  return <Context.Provider value={services}>{children}</Context.Provider>;
}

export function useMaybeAccountServices(): AccountsServices | null {
  return useContext(Context);
}

export function useAccountServices(): AccountsServices {
  const services = useContext(Context);
  if (!services) throw new Error("Account screens need an AccountsProvider above them.");
  return services;
}

function useRevision(subscribe: (listener: () => void) => () => void): number {
  const [revision, setRevision] = useState(0);
  useEffect(() => subscribe(() => setRevision((value) => value + 1)), [subscribe]);
  return revision;
}

export function useAuthState(): AuthState {
  const { controller } = useAccountServices();
  useRevision((listener) => controller.subscribe(listener));
  return controller.state;
}

export function useSyncStatus(): SyncStatus {
  const { sync, controller } = useAccountServices();
  useRevision((listener) => { const a = sync.subscribe(listener); const b = controller.subscribe(listener); return () => { a(); b(); }; });
  return sync.status();
}
