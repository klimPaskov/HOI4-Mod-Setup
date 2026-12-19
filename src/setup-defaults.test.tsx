// Setup defaults (ACCOUNT-FIELDS.md, rule a): each key the desktop flow reads is
// set on device A through the account page's per-key PATCH, synced, and the
// flow on device B pre-selects it. Signed out, the flow is unchanged.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Git, TripoRouteStep, initialState } from "./App";
import { flowDefaultsPatch } from "./accounts/flowDefaults";
import { server } from "./accounts/sync-fixture";
import { AccountDefaultsProvider } from "./ui/accounts/FromAccount";
import type { WizardState } from "./types";

afterEach(cleanup);

const home = { ...initialState, screen: "welcome", mode: "new" } as WizardState;

describe("Setup defaults across devices", () => {
  it.each([
    ["git_mode", "skip", { gitMode: "skip" }],
    ["models_3d_route", "website", { tripoRoute: "website" }],
    ["coding_client", "cursor", { primaryCodingEnvironment: "cursor", codingEnvironmentsChosen: true }],
    ["extra_clients", ["codex", "cursor"], { additionalCodingEnvironments: ["codex", "cursor"], codingEnvironmentsChosen: true }],
    ["portraits_route", "runpod", { portraitPipeline: expect.objectContaining({ enabled: true, provider: "runpod" }), selectedComponents: expect.arrayContaining(["workflow.portraits.core", "workflow.portraits.runpod"]) }],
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

  it("the main client leaves the other clients, and either key alone marks the choice as made so detection leaves it", async () => {
    const account = server();
    const a = account.device();
    const b = account.device();
    await a.init(); await b.init(); await a.sync();
    await a.changePreferences({ coding_client: "codex", extra_clients: ["codex", "qoder"] });
    await b.sync();
    expect(flowDefaultsPatch(b.preferences(), home)).toMatchObject({ primaryCodingEnvironment: "codex", additionalCodingEnvironments: ["qoder"], codingEnvironmentsChosen: true, accountDefaultKeys: expect.arrayContaining(["coding_client", "extra_clients"]) });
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
    expect(flowDefaultsPatch({}, { ...home, codingEnvironmentsChosen: true, accountDefaultKeys: ["coding_client"] })).toMatchObject({ codingEnvironmentsChosen: false, accountDefaultKeys: [] });
    expect(flowDefaultsPatch({}, { ...home, portraitPipeline: { ...home.portraitPipeline, enabled: true, provider: "local" }, accountDefaultKeys: ["portraits_route"] })).toMatchObject({ portraitPipeline: expect.objectContaining({ enabled: false, provider: "disabled" }) });
  });

  it("leaves the keys a later screen applies alone, and ignores an id this flow does not offer", () => {
    expect(flowDefaultsPatch({ coding_client: "notepad", portraits_route: "cloud" }, { ...home, accountDefaultKeys: ["components", "workflows", "imagegen_route", "agent_permissions"] })).toBeNull();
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
