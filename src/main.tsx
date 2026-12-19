import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App, { initialState } from "./App";
import type { WizardState } from "./types";
import "./styles.css";

/** Development fixture only: merge a scene's patch over the scenario. Plain objects merge one level deep, so a scene can change one field of the plan, manifest or transaction. */
function patchFixture(base: WizardState, patch: Partial<WizardState>): WizardState {
  const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    const current = (base as unknown as Record<string, unknown>)[key];
    merged[key] = isObject(value) && isObject(current) ? { ...current, ...value } : value;
  }
  return merged as unknown as WizardState;
}

async function start() {
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).has("screenshot")) {
    const { documentationFixture } = await import("./documentation-fixtures");
    const fixture = documentationFixture(initialState);
    // Review captures may show the choice before the user selects a client.
    if (fixture && new URLSearchParams(window.location.search).get("coding-environments") === "none") {
      fixture.primaryCodingEnvironment = "";
      fixture.additionalCodingEnvironments = [];
      const clientIds = new Set(fixture.manifestPreview?.components.filter((component) => component.coding_environment).map((component) => component.id) ?? []);
      fixture.selectedComponents = fixture.selectedComponents.filter((id) => !clientIds.has(id));
      fixture.components = fixture.components.map((component) => clientIds.has(component.id) ? { ...component, selected: false } : component);
    }
    // Browser tests reach states no scene shows (an empty description, a path
    // collision, a half-finished install) by patching the fixture before it renders.
    // An object patch merges one level deep (maintenance scenes); a function patch
    // returns fields that replace the state's own (install-flow scenes).
    const patch = window.__HOI4_FIXTURE_PATCH__;
    window.__HOI4_DOCUMENTATION_STATE__ = fixture && patch
      ? typeof patch === "function" ? Object.assign(fixture, patch(fixture)) : patchFixture(fixture, patch)
      : fixture;
  }

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

// Test mount, drop when the real account mount merges (accounts acceptance only).
if (import.meta.env.VITE_HOI4_ACCOUNTS_ACCEPTANCE === "1") void import("./accounts/acceptance-mount").then((module) => module.mountAccountsForAcceptance());

void start();
