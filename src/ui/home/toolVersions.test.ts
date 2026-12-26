import { describe, expect, it } from "vitest";
import type { SourceManifestPreview } from "../../types";
import { packageInfoOf } from "./toolVersions";

describe("New in the tools", () => {
  it("names all five tools from the real shape of a setup package", () => {
    const manifest = {
      source: { mode: "latest", resolved_revision: "a".repeat(40) },
      components: [{ id: "mcp.hoi4_agent_tools", required_tools: [{ id: "hoi4-agent-tools.cmd", version: "4.25.0" }] }],
      live_testing: { providers: [{ id: "hoi4_live_tools", display_name: "HOI4 Live Tools", route: { source_revision: "v1.5.2" } }] },
      image_generation: { providers: [{ id: "hoi4_imagegen", display_name: "HOI4 image generation (hoi4-imagegen)", route: { kind: "release_binary", package_version: "1.0.3" } }] },
    } as unknown as SourceManifestPreview;
    const built = [{ name: "HOI4 Script Extender", version: "0.1.1" }, { name: "HOI4 Blender Tools", version: "0.1.0" }];
    expect(packageInfoOf(manifest, built).tools.map((tool) => `${tool.name} ${tool.version}`)).toEqual([
      "HOI4 Script Extender 0.1.1", "HOI4 Blender Tools 0.1.0", "HOI4 Live Tools 1.5.2", "HOI4 Agent Tools 4.25.0", "HOI4 Imagegen 1.0.3",
    ]);
  });
});
