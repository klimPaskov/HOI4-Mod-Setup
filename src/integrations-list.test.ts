import { describe, expect, it } from "vitest";
import adapt from "../crates/hoi4-setup-core/src/adapt.rs?raw";
import liveTesting from "../crates/hoi4-setup-core/src/live_testing.rs?raw";
import nativeMcp from "../crates/hoi4-setup-core/src/native_mcp.rs?raw";
import tripoMcp from "../crates/hoi4-setup-core/src/tripo_mcp.rs?raw";
import manifest from "../docs/source-manifest/hoi4-mod-setup.manifest.json";
import { integrationRows } from "./integrations-list";
import servers from "./setup-servers.json";
import type { WizardState } from "./types";

/** The server ids the core writes into client configuration. */
function coreServerIds(): string[] {
  const threeD = /for id in \[([^\]]+)\] \{\s*mcp_servers\.remove/.exec(adapt)![1];
  return [
    ...[...threeD.matchAll(/"([^"]+)"/g)].map((match) => match[1]),
    /const SERVER_ID: &str = "([^"]+)"/.exec(tripoMcp)![1],
    /const SERVER_ID: &str = "([^"]+)"/.exec(nativeMcp)![1],
    /routes\.remove\("([^"]+)"\)/.exec(liveTesting)![1],
  ];
}

describe("integrations list", () => {
  it("names every server the core writes", () => {
    expect(Object.keys(servers).sort()).toEqual(coreServerIds().sort());
  });

  it("shows a row for every server and provider of a setup that selects everything", () => {
    const providers = manifest.image_generation.providers.filter((provider) => "server_id" in provider.route && provider.route.server_id);
    const state = {
      manifestPreview: manifest, selectedComponents: manifest.components.map((component) => component.id),
      imageGeneration: { primary_provider: providers[0].id, additional_providers: providers.slice(1).map((provider) => provider.id) },
      liveTesting: { provider: "hoi4_live_tools" }, portraitPipeline: { enabled: true, provider: "local" },
      primaryCodingEnvironment: "claude_code", additionalCodingEnvironments: [], tripoRoute: "mcp",
    } as unknown as WizardState;
    const ids = integrationRows(state, { supports: () => true, mesh: true, extender: true, windows: true }).map((row) => row.id);
    for (const id of [...coreServerIds(), ...providers.map((provider) => (provider.route as { server_id: string }).server_id), "blender_tools", "portraits", "script_extender"]) expect(ids).toContain(id);
  });

  it("lists nothing when nothing is chosen", () => {
    expect(integrationRows({ selectedComponents: [] } as unknown as WizardState, { supports: () => true, mesh: false, extender: false, windows: true })).toEqual([]);
  });
});
