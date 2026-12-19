// "Default from your account settings": the one small line an install screen
// shows when its value came from the account, with a link that opens the
// account settings. The host provides the account's preferences and the way
// to open the settings. Without a provider (signed out, tests) it shows nothing.

import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { isAccountDefault } from "../../accounts/flowDefaults";
import type { DesktopDefaultKey } from "../../accounts/flowDefaults";
import { ACCOUNT_COPY } from "./copy";

export interface AccountDefaultsValue {
  preferences: Record<string, unknown>;
  keys?: string[];
  open: () => void;
}

const Context = createContext<AccountDefaultsValue | null>(null);

export function AccountDefaultsProvider({ value, children }: { value: AccountDefaultsValue | null; children: ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function FromAccount({ settingKey, value }: { settingKey: DesktopDefaultKey; value: string | undefined }) {
  const defaults = useContext(Context);
  if (!defaults || !isAccountDefault(defaults.preferences, defaults.keys, settingKey, value)) return null;
  return <p className="muted from-account">
    {ACCOUNT_COPY.account.fromAccount}. <button type="button" className="account-link" onClick={defaults.open}>{ACCOUNT_COPY.account.openSettings}</button>
  </p>;
}
