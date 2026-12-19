// The web edition's step rail, in the desktop app's step names. The desktop
// lists one fixed set of steps per task (src/App.tsx navigationSteps), and the
// web edition maps its own screens onto those names, so a person who knows one
// edition finds the same steps in the other. The eyebrow above each screen
// title is the rail's active step, so the two never disagree.

import type { RailItem } from "../ui/layout";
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
  const phase: Record<WebStep, string> = {
    start: "project",
    describe: "project",
    details: kind === "existing" ? "scan" : "project",
    components: "components",
    integrations: "workflows",
    review: "install",
    done: "ready",
  };
  // Home is the start of a new mod; choosing a folder is an import's first step.
  if (step === "start" && kind !== "existing") return { manage: false, items, active: -1 };
  return { manage: false, items, active: items.findIndex((item) => item.id === phase[step]) };
}
