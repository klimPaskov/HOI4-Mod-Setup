// TEST MOUNT, drop when the real mount merges. It exists only so the accounts acceptance workflow
// (scripts/run_accounts_acceptance.mjs) can reach the account screens before the interface rework mounts them.
// It does nothing unless the build sets VITE_HOI4_ACCOUNTS_ACCEPTANCE=1.
//
// What the harness needs from any mount, real or test:
//   - a button named "Account" that opens the account screens (Sign in, Create an account, Reset your password, Your account);
//   - SyncStatusLine and SyncConflicts shown while signed in;
//   - window.__hoi4Accounts = { controller, sync } in a build with VITE_HOI4_ACCOUNTS_ACCEPTANCE=1, so the harness can
//     make and change a project record the way the wizard will (sync.setProject).

import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createAccountServices } from "./index";
import type { AccountController } from "./session";
import type { SyncEngine } from "./sync";
import { Account, AccountsProvider, ForgotPassword, Register, ResetPassword, SignIn, SyncConflicts, SyncStatusLine, useAuthState } from "../ui/accounts";

type View = "sign-in" | "register" | "forgot" | "reset";

function Panel() {
  const auth = useAuthState();
  const [view, setView] = useState<View>("sign-in");
  if (auth.status === "loading") return <p className="muted">Loading…</p>;
  if (auth.status === "signed-in") {
    return <>
      <SyncStatusLine />
      <SyncConflicts />
      <Account onSignedOut={() => setView("sign-in")} />
    </>;
  }
  return <>
    <SyncStatusLine />
    {view === "sign-in" && <SignIn onRegister={() => setView("register")} onForgotPassword={() => setView("forgot")} />}
    {view === "register" && <Register onSignIn={() => setView("sign-in")} />}
    {view === "forgot" && <ForgotPassword onHaveCode={() => setView("reset")} onBack={() => setView("sign-in")} />}
    {view === "reset" && <ResetPassword onDone={() => setView("sign-in")} />}
  </>;
}

function Mount({ controller, sync }: { controller: AccountController; sync: SyncEngine }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let last = controller.state.status;
    return controller.subscribe(() => {
      const next = controller.state.status;
      if (next === "signed-in" && last !== "signed-in") void sync.sync();
      last = next;
    });
  }, [controller, sync]);
  return <AccountsProvider controller={controller} sync={sync}>
    <div style={{ position: "fixed", top: 8, right: 8, zIndex: 2147483000, maxWidth: 760, maxHeight: "92vh", overflow: "auto", background: "#101826", color: "#e6edff", border: "1px solid #26344a", borderRadius: 10, padding: 8 }}>
      <button type="button" className="button secondary" aria-expanded={open} onClick={() => setOpen((value) => !value)}>Account</button>
      {open && <div style={{ marginTop: 8 }}><Panel /></div>}
    </div>
  </AccountsProvider>;
}

export async function mountAccountsForAcceptance(): Promise<void> {
  if (import.meta.env.VITE_HOI4_ACCOUNTS_ACCEPTANCE !== "1") return;
  const { controller, sync } = await createAccountServices();
  await controller.start();
  await sync.init();
  (window as unknown as { __hoi4Accounts?: unknown }).__hoi4Accounts = { controller, sync };
  const host = document.createElement("div");
  host.id = "accounts-acceptance-mount";
  document.body.appendChild(host);
  createRoot(host).render(<Mount controller={controller} sync={sync} />);
}
