import { CODING_ENVIRONMENTS, codingEnvironmentOptions } from "../clients";
import type { CodingEnvironmentId, SourceManifestPreview } from "../../types";
import type { KnownProject } from "../../lib/tauri";

const OTHER_CLIENTS: Record<string, string> = { antigravity: "Antigravity" };

export function clientName(id: string, manifest?: SourceManifestPreview): string {
  return codingEnvironmentOptions(manifest).find((option) => option.id === id)?.label
    ?? CODING_ENVIRONMENTS.find((option) => option.id === id)?.label
    ?? OTHER_CLIENTS[id]
    ?? id.split("_").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

export function mainClient(project: KnownProject): CodingEnvironmentId | undefined {
  return (project.primary_client ?? project.clients[0] ?? undefined) as CodingEnvironmentId | undefined;
}

/** "Opened today", "Opened yesterday", "Opened 12 December"; nothing without a date. */
export function openedLine(lastUsed: string | null, now = new Date()): string {
  const date = lastUsed ? new Date(lastUsed) : undefined;
  if (!date || Number.isNaN(date.getTime())) return "";
  const day = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((day(now) - day(date)) / 86_400_000);
  if (days <= 0) return "Opened today";
  if (days === 1) return "Opened yesterday";
  return `Opened ${date.toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) })}`;
}

/** Where an unfinished setup stopped. Journals only exist once the Install step runs. */
export function stoppedLine(state: string): string {
  return /roll/i.test(state) ? "Undoing the setup stopped at step 5 of 6: Install" : "Setup stopped at step 5 of 6: Install";
}
