// Gives the account screens the controller and the sync engine. The host
// creates both once and mounts the provider near the top of the app.

import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { AccountController, AuthState } from "../../accounts/session";
import type { SyncEngine, SyncStatus } from "../../accounts/sync";

export interface AccountsServices {
  controller: AccountController;
  sync: SyncEngine;
}

const Context = createContext<AccountsServices | null>(null);

export function AccountsProvider({ controller, sync, children }: AccountsServices & { children: ReactNode }) {
  return <Context.Provider value={{ controller, sync }}>{children}</Context.Provider>;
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
