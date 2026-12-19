// Setup defaults (ACCOUNT-FIELDS.md, rule a): each key the desktop flow reads is
// set on device A through the account page's per-key PATCH, synced, and the
// flow on device B pre-selects it. Signed out, the flow is unchanged.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Git, TripoRouteStep, initialState } from "./App";
import { AccountsClient } from "./accounts/client";
import { ServerConfig } from "./accounts/config";
import { flowDefaultsPatch } from "./accounts/flowDefaults";
import { MemorySyncStore, SyncEngine } from "./accounts/sync";
import { AccountDefaultsProvider } from "./ui/accounts/FromAccount";
import type { WizardState } from "./types";

afterEach(cleanup);

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

/** One account server shared by two devices: GET, PUT and the per-key PATCH of /sync/preferences. */
function server() {
  let preferences: Record<string, unknown> = {};
  let version = 1;
  const state = { down: false, methods: [] as string[], bodies: [] as unknown[] };
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    if (state.down) throw new TypeError("Failed to fetch");
    if (url.endsWith("/sync/projects")) return json(200, { projects: [] });
    if (url.endsWith("/sync/preferences")) {
      if (init.method !== "GET") { state.methods.push(init.method ?? "GET"); state.bodies.push(JSON.parse(init.body as string)); }
      if (init.method === "PATCH") {
        const body = JSON.parse(init.body as string) as { set: Record<string, unknown>; remove: string[] };
        preferences = { ...preferences, ...body.set };
        for (const key of body.remove) delete preferences[key];
        version += 1;
      }
      return json(200, { preferences, version });
    }
    return json(404, {});
  });
  const device = () => {
    const client = new AccountsClient({ config: new ServerConfig("https://accounts.example.test"), getToken: () => "tok", fetchImpl: fetchImpl as never });
    return new SyncEngine({ client, store: new MemorySyncStore(), isSignedIn: () => true });
  };
  /** Another device or the site changes one key directly on the server. */
  const elsewhere = (key: string, value: unknown) => { preferences = { ...preferences, [key]: value }; version += 1; };
  return { device, state, elsewhere };
}

const home = { ...initialState, screen: "welcome", mode: "new" } as WizardState;

describe("Setup defaults across devices", () => {
  it.each([
    ["git_mode", "skip", { gitMode: "skip" }],
    ["models_3d_route", "website", { tripoRoute: "website" }],
  ] as const)("%s set on device A is pre-selected on device B", async (key, value, expected) => {
    const account = server();
    const a = account.device();
    const b = account.device();
    await a.init(); await b.init();
    await a.sync();
    expect(await a.changePreferences({ [key]: value })).toBe("saved");
    await b.sync();
    const patch = flowDefaultsPatch(b.preferences(), home);
    expect(patch).toMatchObject({ ...expected, accountDefaultKeys: [key] });
  });

  it("keeps every other key: two devices changing different keys never overwrite each other", async () => {
    const account = server();
    const a = account.device();
    const b = account.device();
    await a.init(); await b.init();
    await a.sync(); await b.sync();
    await a.changePreferences({ git_mode: "skip" });
    await b.changePreferences({ models_3d_route: "website" });
    await a.sync();
    expect(a.preferences()).toEqual({ git_mode: "skip", models_3d_route: "website" });
  });

  it("queues offline changes per key and replays them as ONE PATCH, never a whole-object PUT", async () => {
    const account = server();
    const a = account.device();
    await a.init();
    await a.sync();
    account.state.down = true;
    expect(await a.changePreferences({ git_mode: "skip" })).toBe("queued");
    expect(await a.changePreferences({ models_3d_route: "website" })).toBe("queued");
    expect(await a.changePreferences({}, ["git_mode"])).toBe("queued");
    expect(a.preferences()).toEqual({ models_3d_route: "website" });
    // Meanwhile the site sets another key, which a PUT with the old base_version would have met as a 409.
    account.elsewhere("assistant", "openrouter");
    account.state.down = false;
    await a.sync();
    expect(account.state.methods).toEqual(["PATCH"]);
    expect(account.state.bodies).toEqual([{ set: { models_3d_route: "website" }, remove: ["git_mode"] }]);
    expect(a.preferences()).toEqual({ assistant: "openrouter", models_3d_route: "website" });
    expect(a.status().kind).toBe("synced");
  });

  it("applies only on Home with a new mod, so a later screen keeps the person's choice", () => {
    expect(flowDefaultsPatch({ git_mode: "skip" }, { ...home, screen: "git" })).toBeNull();
    expect(flowDefaultsPatch({ git_mode: "skip" }, { ...home, mode: "existing" })).toBeNull();
    // An id this flow does not offer for a new mod is ignored.
    expect(flowDefaultsPatch({ git_mode: "preserve" }, home)).toBeNull();
  });

  it("signed out (no preferences) leaves today's flow exactly as it is, and a removed default gives the flow's own back", () => {
    expect(flowDefaultsPatch({}, home)).toBeNull();
    expect(flowDefaultsPatch({}, { ...home, gitMode: "skip", tripoRoute: "website", accountDefaultKeys: ["git_mode", "models_3d_route"] }))
      .toEqual({ gitMode: "initialize", tripoRoute: undefined, accountDefaultKeys: [] });
  });
});

describe("Default from your account settings", () => {
  const open = vi.fn();
  const withAccount = (ui: React.ReactElement, preferences: Record<string, unknown>, keys: string[]) =>
    render(<AccountDefaultsProvider value={{ preferences, keys, open }}>{ui}</AccountDefaultsProvider>);

  it("the Git screen says so in one line with a link that opens the settings, and stays changeable", () => {
    const update = vi.fn();
    withAccount(<Git state={{ ...home, screen: "git", gitMode: "skip", accountDefaultKeys: ["git_mode"] } as WizardState} update={update} />, { git_mode: "skip" }, ["git_mode"]);
    expect(screen.getByText(/^Default from your account settings/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open account settings" }));
    expect(open).toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("radio")[0]);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ gitMode: "initialize" }));
  });

  it("no line once the person picked another value, and none signed out", () => {
    withAccount(<Git state={{ ...home, screen: "git", gitMode: "initialize", accountDefaultKeys: ["git_mode"] } as WizardState} update={vi.fn()} />, { git_mode: "skip" }, ["git_mode"]);
    expect(screen.queryByText(/Default from your account settings/)).toBeNull();
    cleanup();
    render(<Git state={{ ...home, screen: "git" } as WizardState} update={vi.fn()} />);
    expect(screen.queryByText(/Default from your account settings/)).toBeNull();
  });

  it("the Tripo route says so too", () => {
    const state = { ...home, screen: "mesh", tripoRoute: "website", accountDefaultKeys: ["models_3d_route"], primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: [], identity: { projectRoot: "C:/mods/example" } } as unknown as WizardState;
    withAccount(<TripoRouteStep state={state} update={vi.fn()} />, { models_3d_route: "website" }, ["models_3d_route"]);
    expect(screen.getByText(/^Default from your account settings/)).toBeInTheDocument();
  });
});
