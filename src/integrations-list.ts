// Every MCP server and tool this setup installs or has installed, with its
// state. The servers are the manifest's MCP components, the image providers it
// declares, and the ids Setup's own core writes (setup-servers.json, which
// integrations-list.test.ts checks against the core's sources).

import servers from "./setup-servers.json";
import { effectiveTripoRoute } from "./tripo-route";
import type { WizardState } from "./types";
import type { IconName } from "./ui/Icon";

export interface IntegrationRow { id: string; icon: IconName; name: string; detail: string; status: string; tone: "pass" | "info" | "review" | "muted" }

export interface IntegrationFacts {
  /** Whether this computer can install a manifest component. */
  supports: (component: NonNullable<WizardState["manifestPreview"]>["components"][number]) => boolean;
  /** The 3D workflow is selected and can run here. */
  mesh: boolean;
  /** The script extender goes into the game. */
  extender: boolean;
  windows: boolean;
}

export function integrationRows(state: WizardState, { supports, mesh, extender, windows }: IntegrationFacts): IntegrationRow[] {
  const installed = new Set(state.installedComponentIds ?? []);
  const chosen = new Set([...(state.selectedComponents ?? []), ...installed, ...(state.maintenanceOptionalSelections ?? [])]);
  const components = state.manifestPreview?.components ?? [];
  const rows: IntegrationRow[] = [];
  const add = (icon: IconName, id: string, name: string, detail: string, component: string, status?: Pick<IntegrationRow, "status" | "tone">) =>
    rows.push({ id, icon, name, detail, ...(status ?? (installed.has(component) ? { status: "Installed", tone: "pass" } : { status: "Installs with this setup", tone: "info" })) });
  const server = (icon: IconName, id: keyof typeof servers, component: string, status?: Pick<IntegrationRow, "status" | "tone">) => add(icon, id, servers[id].name, servers[id].detail, component, status);
  const usable = (id: string) => chosen.has(id) && components.every((item) => item.id !== id || supports(item));

  if (usable("mcp.hoi4_agent_tools")) server("wrench", "hoi4_agent_tools", "mcp.hoi4_agent_tools");
  // Manifest MCP components that no row below stands for, so a new one is never left out.
  for (const item of components) {
    if (item.category === "mcp" && item.id !== "mcp.hoi4_agent_tools" && !item.id.startsWith("imagegen.") && usable(item.id)) add("plug", item.id, item.display_name, item.description ?? "MCP server", item.id);
  }
  const images = state.imageGeneration;
  for (const id of new Set(images ? [images.primary_provider, ...images.additional_providers] : [])) {
    const provider = state.manifestPreview?.image_generation?.providers.find((item) => item.id === id);
    // hoi4-imagegen is offered before a manifest is loaded; other providers only write a server the manifest names.
    const serverId = provider?.route.server_id ?? (id === "hoi4_imagegen" ? id : undefined);
    if (serverId) add(id === "hoi4_imagegen" ? "image" : "wand", serverId, id === "hoi4_imagegen" ? "HOI4 Imagegen" : provider!.display_name, "MCP server that generates pictures", provider?.route.component_id ?? "");
  }
  if (usable("workflow.live_tools") && state.liveTesting?.provider !== "none") server("play", "hoi4-live", "workflow.live_tools");
  if (mesh) {
    if (effectiveTripoRoute(state) === "mcp") server("box", "tripo", "workflow.3d", installed.has("workflow.3d") ? undefined : { status: "Sign in after setup", tone: "review" });
    else add("website", "tripo", "Tripo", "3D models through the Tripo website, with no server", "workflow.3d", { status: "Nothing to install", tone: "muted" });
    server("boxes", "meshy", "workflow.3d", state.meshKeyStatus === "present" || state.meshKeyStatus === "verified" ? undefined : { status: "Needs your key", tone: "review" });
    server("workflow", "blender_hoi4", "workflow.3d");
    if (windows) server("zap", "blender_lab", "workflow.3d", { status: installed.has("workflow.3d") ? "Installed, switched off" : "Installs switched off", tone: "muted" });
    add("motion", "blender_tools", "HOI4 Blender Tools", "Blender add-on for HOI4 models and animations", "workflow.3d");
  }
  const portraits = state.portraitPipeline;
  if (portraits?.enabled) add("portrait", "portraits", "ComfyUI portraits", portraits.provider === "runpod" ? "Portrait workflow on RunPod" : "Portrait workflow on this computer", `workflow.portraits.${portraits.provider}`);
  if (extender) add("code", "script_extender", "HOI4 Script Extender", "Extra script commands in the game folder", "workflow.script_extender");
  return rows;
}
