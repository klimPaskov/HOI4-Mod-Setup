import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App, { initialState } from "./App";
import type { WizardState } from "./types";
import "./styles.css";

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
    type Patch = Partial<WizardState>;
    const patch = (window as unknown as { __HOI4_FIXTURE_PATCH__?: Patch | ((state: WizardState) => Patch) }).__HOI4_FIXTURE_PATCH__;
    if (fixture && patch) Object.assign(fixture, typeof patch === "function" ? patch(fixture) : patch);
    window.__HOI4_DOCUMENTATION_STATE__ = fixture;
  }

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();
