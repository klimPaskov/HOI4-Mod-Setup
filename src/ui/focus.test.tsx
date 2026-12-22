// @vitest-environment jsdom
// Tab stays inside an open window, and one Escape closes only the top one.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AccountController, MemorySessionStore } from "../accounts/session";
import { ServerConfig } from "../accounts/config";
import { MemorySyncStore, SyncEngine } from "../accounts/sync";
import { AccountEntry, AccountsProvider } from "./accounts";
import { HelpPage } from "./HelpPage";
import { SettingsScreen } from "./settings/SettingsScreen";

afterEach(cleanup);

// jsdom lays nothing out, so every element reads as hidden. Here all of them are on screen.
const offsetParent = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetParent");
beforeAll(() => Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get() { return (this as HTMLElement).parentElement; } }));
afterAll(() => { if (offsetParent) Object.defineProperty(HTMLElement.prototype, "offsetParent", offsetParent); });

/** Tab from the last control wraps to the first, and Shift+Tab from the first wraps to the last. */
function expectTabToStayIn(dialog: HTMLElement) {
  const items = [...dialog.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary")];
  const first = items[0];
  const last = items[items.length - 1];
  last.focus();
  fireEvent.keyDown(last, { key: "Tab" });
  expect(first).toHaveFocus();
  fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
  expect(last).toHaveFocus();
  dialog.focus();
  fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
  expect(last).toHaveFocus();
}

/** An Escape another window on top already took. */
function takenEscape() {
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  event.preventDefault();
  fireEvent(document.body, event);
}

async function accountServices() {
  const fetchImpl = vi.fn(async () => new Response(JSON.stringify({}), { status: 401 }));
  const controller = new AccountController({ store: new MemorySessionStore(), config: new ServerConfig("https://accounts.example.test"), fetchImpl: fetchImpl as never });
  const sync = new SyncEngine({ client: controller.client, store: new MemorySyncStore(), isSignedIn: () => false });
  await controller.start();
  await sync.init();
  return { controller, sync };
}

describe("an open window keeps the keyboard", () => {
  it("the account window: Tab stays inside, and an Escape already used leaves it open", async () => {
    const { controller, sync } = await accountServices();
    render(<AccountsProvider controller={controller} sync={sync}><AccountEntry /></AccountsProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    expectTabToStayIn(screen.getByRole("dialog", { name: "Account" }));
    takenEscape();
    expect(screen.getByRole("dialog", { name: "Account" })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("the Help page: the same", () => {
    const onBack = vi.fn();
    render(<HelpPage onBack={onBack} />);
    expectTabToStayIn(screen.getByRole("dialog", { name: "Help" }));
    takenEscape();
    expect(onBack).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("Settings uses the same rule", () => {
    render(<SettingsScreen section="about" onSection={() => {}} onClose={() => {}} content={() => <button type="button">Last</button>} />);
    expectTabToStayIn(screen.getByRole("dialog", { name: "Settings" }));
  });
});
