// "Default from your account settings": the one small line an install screen
// shows when its value came from the account, with a link that opens the
// account settings. The host provides the account's preferences and the way
// to open the settings. Without a provider (signed out, tests) it shows nothing.

import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { isAccountDefault } from "../../accounts/flowDefaults";
import type { FlowDefaultKey } from "../../accounts/flowDefaults";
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

/** The account's preferences and the keys applied to this mod, for a screen that applies a default itself. Null signed out. */
export function useAccountDefaults(): AccountDefaultsValue | null {
  return useContext(Context);
}

export interface FromAccountItem { settingKey: FlowDefaultKey; value: string | readonly string[] | undefined; offered?: readonly string[] }

/** The one line. A screen that holds several keys passes them in `also`, and the line shows once while every key that came from the account still holds its value. */
export function FromAccount({ settingKey, value, offered, also = [] }: FromAccountItem & { also?: FromAccountItem[] }) {
  const defaults = useContext(Context);
  if (!defaults) return null;
  const applied = [{ settingKey, value, offered }, ...also].filter((item) => defaults.keys?.includes(item.settingKey));
  if (!applied.length || !applied.every((item) => isAccountDefault(defaults.preferences, defaults.keys, item.settingKey, item.value, item.offered))) return null;
  return <p className="muted from-account">
    {ACCOUNT_COPY.account.fromAccount}. <button type="button" className="account-link" onClick={defaults.open}>{ACCOUNT_COPY.account.openSettings}</button>
  </p>;
}
