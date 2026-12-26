// Invented mods for the browser without the desktop app: development and tests
// only. `?home=` picks a state to look at.

import type { KnownProject } from "../../lib/tauri";
import type { PackageInfo } from "./toolVersions";

export type FixtureState = "mods" | "empty" | "one" | "many" | "long" | "missing" | "loading" | "error" | "unrecorded";

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const CURRENT = "c".repeat(40);

function mod(name: string, days: number, patch: Partial<KnownProject> = {}): KnownProject {
  const folder = name.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  return { project_root: `fixture/${folder}`, shown_path: `Documents/Paradox Interactive/Hearts of Iron IV/mod/${folder}`, name, last_used: ago(days), clients: ["claude_code"], primary_client: "claude_code", state: "ready", interrupted: null, source_commit: CURRENT, ...patch };
}

const winter = mod("Winter Crown", 0, { state: "interrupted", interrupted: { transaction_id: "fixture-tx", state: "staging", action: "resume" } });
const meridian = mod("Iron Meridian", 0);
const republic = mod("The Second Republic", 1, { clients: ["codex"], primary_client: "codex" });
const pacific = mod("Pacific Dawn", 14, { clients: ["cursor", "claude_code"], primary_client: "cursor", source_commit: "a".repeat(40) });

export function fixtureProjects(state: FixtureState): KnownProject[] {
  if (state === "empty") return [];
  if (state === "one") return [meridian];
  // One mod that lost its setup record: the folder and its picture are there.
  if (state === "unrecorded") return [mod("Iron Meridian", 0, { state: "unrecorded", last_used: "2026-08-12T18:00:00Z", clients: ["codex"], primary_client: "codex", source_commit: null })];
  if (state === "many") return [winter, meridian, republic, pacific, ...Array.from({ length: 17 }, (_, index) => mod(`Northern Front ${index + 1}`, 20 + index * 3))];
  if (state === "long") return [mod("The Long Winter of the Northern Coalition: A Total Conversion", 0, { clients: ["antigravity"], primary_client: "antigravity", source_commit: "a".repeat(40) }), mod("Second Extremely Long Mod Name That Has Sixty Characters Here", 2, { source_commit: "a".repeat(40) })];
  if (state === "missing") return [meridian, mod("Amber Coast", 40, { state: "missing" }), republic];
  return [winter, meridian, republic, pacific];
}

export const FIXTURE_PACKAGE: PackageInfo = {
  commit: CURRENT,
  tools: [{ name: "HOI4 Script Extender", version: "0.1.1", line: "Works on the open beta 1.20.3" }, { name: "HOI4 Blender Tools", version: "0.1.0" }, { name: "HOI4 Live Tools", version: "1.5.2" }, { name: "HOI4 Agent Tools", version: "4.25.0" }, { name: "HOI4 Imagegen", version: "1.0.3" }],
};

function art(sky: string, land: string, accent: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="${sky}"/><path d="M0 330 90 250 170 300 290 190 420 310 520 260 600 320V600H0Z" fill="${land}"/><path d="M0 450 160 390 330 470 470 400 600 460V600H0Z" fill="#141a30"/><circle cx="430" cy="140" r="60" fill="${accent}"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function fixtureCover(projectRoot: string): string | null {
  if (projectRoot.endsWith("iron_meridian")) return art("#3d5a86", "#6b7f5c", "#f0b35a");
  if (projectRoot.endsWith("second_republic")) return art("#7b6a8f", "#b5835a", "#f2d9a0");
  if (projectRoot.endsWith("pacific_dawn")) return art("#c2703f", "#2f5d73", "#ffd27a");
  return null;
}
