// The web edition's step rail, in the desktop app's step names. The desktop
// lists one fixed set of steps per task (src/App.tsx navigationSteps), and the
// web edition maps its own screens onto those names, so a person who knows one
// edition finds the same steps in the other. The eyebrow above each screen
// title is the rail's active step, so the two never disagree.

import { railPages, type RailItem, type RailPage } from "../ui/layout";
import type { MaintenanceChoice } from "./parts/MaintenancePanel";

export type WebStep = "start" | "describe" | "details" | "components" | "integrations" | "review" | "done";

export interface WebRail {
  manage: boolean;
  items: RailItem[];
  /** -1 on Home, which is the start and not a step. */
  active: number;
}

const MANAGE_TASK: Record<MaintenanceChoice, string> = { update: "Update", repair: "Repair", change: "Change parts", remove: "Remove" };

export function webRail({ step, kind, maintenance, hasIntegrations }: { step: WebStep; kind: "new" | "existing" | null; maintenance: MaintenanceChoice | null; hasIntegrations: boolean }): WebRail {
  if (kind === "existing" && maintenance) {
    // Manage: the overview, the task where it has a screen of its own, the
    // review, and the result. The ZIP download is the apply step.
    const task = maintenance === "update" || maintenance === "change";
    const items: RailItem[] = [
      { id: "overview", label: "Overview" },
      ...(task ? [{ id: "task", label: MANAGE_TASK[maintenance] }] : []),
      { id: "review", label: "Review" },
      { id: "result", label: "Result" },
    ];
    const activeId = step === "start" ? "overview" : step === "components" || step === "integrations" ? "task" : step === "review" ? "review" : step === "done" ? "result" : "overview";
    return { manage: true, items, active: items.findIndex((item) => item.id === activeId) };
  }
  // Setup: an import has the Scan step, where the assistant's reading of the
  // folder is reviewed. Review changes is the desktop's Install step.
  const items: RailItem[] = [
    { id: "project", label: "Project" },
    ...(kind === "existing" ? [{ id: "scan", label: "Scan" }] : []),
    { id: "components", label: "Components" },
    ...(hasIntegrations ? [{ id: "workflows", label: "Workflows" }] : []),
    { id: "install", label: "Install" },
    { id: "ready", label: "Ready" },
  ];
  // Home is the start of a new mod; choosing a folder is an import's first step.
  if (step === "start" && kind !== "existing") return { manage: false, items, active: -1 };
  return { manage: false, items, active: items.findIndex((item) => item.id === webStepPhase(step, kind)) };
}

/** The setup rail step a screen belongs to. */
export function webStepPhase(step: WebStep, kind: "new" | "existing" | null): string {
  const phase: Record<WebStep, string> = {
    start: "project",
    describe: "project",
    details: kind === "existing" ? "scan" : "project",
    components: "components",
    integrations: "workflows",
    review: "install",
    done: "ready",
  };
  return phase[step];
}

/**
 * The later steps the user can return to, in order: each was visited with the
 * inputs it still needs (compared by identity, as React state changes them),
 * and every step before it can be left now. The ZIP's result page is reached
 * only by downloading.
 */
export function webForwardReach({ steps, step, visited, needs, passable }: { steps: WebStep[]; step: WebStep; visited: Partial<Record<WebStep, readonly unknown[]>>; needs: (step: WebStep) => readonly unknown[]; passable: (step: WebStep) => boolean }): WebStep[] {
  const at = steps.indexOf(step);
  if (at < 0) return [];
  const reach: WebStep[] = [];
  for (let index = at + 1; index < steps.length; index += 1) {
    const next = steps[index];
    if (next === "done" || !passable(steps[index - 1])) break;
    if (!sameInputs(visited[next], needs(next))) break;
    reach.push(next);
  }
  return reach;
}

/** Two recorded input lists hold the very same values. */
export function sameInputs(left: readonly unknown[] | undefined, right: readonly unknown[]): boolean {
  return left !== undefined && left.length === right.length && left.every((value, index) => Object.is(value, right[index]));
}

/** The screen each setup rail step opens: an earlier step, or a later one in reach; null for the rest and in Manage. */
export function webRailTargets({ rail, steps, step, kind, reach }: { rail: WebRail; steps: WebStep[]; step: WebStep; kind: "new" | "existing" | null; reach: WebStep[] }): Array<WebStep | null> {
  const at = steps.indexOf(step);
  if (rail.manage || at < 0) return rail.items.map(() => null);
  // A new mod's Home is the start, not a step, so its Project step opens the description.
  const earlier = steps.slice(0, at).filter((candidate) => candidate !== "start" || kind === "existing");
  return rail.items.map((item, index) => {
    if (index === rail.active) return null;
    const pool = rail.active >= 0 && index < rail.active ? earlier : reach;
    return pool.find((candidate) => webStepPhase(candidate, kind) === item.id) ?? null;
  });
}

const PAGE_LABEL: Partial<Record<WebStep, string>> = { describe: "Description", details: "Mod details" };

/** The pages of the rail step on screen, as in the desktop app. Only a new mod's Project step has more than one here. */
export function webRailPages({ rail, steps, step, kind, reach, locked }: { rail: WebRail; steps: WebStep[]; step: WebStep; kind: "new" | "existing" | null; reach: WebStep[]; locked: boolean }): RailPage<WebStep>[] {
  if (rail.manage || rail.active < 0) return [];
  const at = steps.indexOf(step);
  const pages = steps.filter((page) => page !== "start" && webStepPhase(page, kind) === webStepPhase(step, kind)).map((page) => ({ id: page, label: PAGE_LABEL[page] ?? page }));
  return railPages(pages, step, (page) => !locked && (steps.indexOf(page) < at || reach.includes(page)));
}
