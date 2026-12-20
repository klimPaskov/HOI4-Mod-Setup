// The support state of the desktop app, read from the wizard's state. The same
// builder (buildSupportState) serves the web edition and the text Copy
// diagnostics copies, so there is one place that scrubs.

import type { ScreenId, WizardState } from "../types";
import { buildSupportState } from "./supportState";
import type { SupportError, SupportInput } from "./supportState";

/** The screens in the order a setup walks them. A step before the current one counts as done. */
const FLOW: ScreenId[] = ["welcome", "description", "identity", "scan", "findings", "environments", "components", "workflows", "live-testing", "mesh", "mcp", "git", "dry-run", "install", "ready"];

export function osFamily(userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent): "windows" | "macos" | "linux" {
  if (/Mac/i.test(userAgent)) return "macos";
  if (/Linux|X11/i.test(userAgent) && !/Windows/i.test(userAgent)) return "linux";
  return "windows";
}

/** A message that says the step stopped, as Copy diagnostics offers it. */
export function stepFailed(state: Pick<WizardState, "transactionError">): boolean {
  return Boolean(state.transactionError && /could not|did not|unavailable|failed|stopped|try again|try the/i.test(state.transactionError));
}

export function supportInputFromWizard(state: WizardState, errors: SupportError[], appVersion: string, diagnosticsText?: string | null, edition: "desktop" | "web" = "desktop"): SupportInput {
  const index = FLOW.indexOf(state.screen);
  const installed = new Set(state.installedComponentIds ?? []);
  const ids = Array.from(new Set([...state.selectedComponents, ...installed]));
  return {
    edition,
    appVersion,
    os: { family: osFamily() },
    goal: state.description,
    step: state.screen,
    stepsDone: index > 0 ? FLOW.slice(0, index) : [],
    status: state.screen === "ready" && !state.transactionError ? "installed" : stepFailed(state) ? "failed" : "in_progress",
    components: ids.map((id) => ({ id, chosen: state.selectedComponents.includes(id), installed_version: null })),
    clients: [state.primaryCodingEnvironment, ...state.additionalCodingEnvironments].map((id) => ({ id, version: null })),
    errors,
    diagnosticsText,
  };
}

export function supportStateFromWizard(state: WizardState, errors: SupportError[], appVersion: string, diagnosticsText?: string | null): Record<string, unknown> {
  return buildSupportState(supportInputFromWizard(state, errors, appVersion, diagnosticsText));
}
