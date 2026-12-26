// "New in the tools" on Home: the versions the loaded setup package declares.
// Without a network only the tools built into the app are named.

import type { SourceManifestPreview } from "../../types";

export interface ToolVersion { name: string; version: string; line?: string }
export interface PackageInfo { commit: string; tools: ToolVersion[] }

const PLAIN = /^v?(\d+\.\d+\.\d+)$/;

function plain(value: string | null | undefined): string | undefined {
  return value ? PLAIN.exec(value.trim())?.[1] : undefined;
}

/** The package's own versions, and `built` for the tools the package names without one. */
export function packageInfoOf(manifest: SourceManifestPreview, built: readonly ToolVersion[] = []): PackageInfo {
  const tools: ToolVersion[] = [...built];
  const add = (name: string, version: string | undefined) => {
    if (version && !tools.some((tool) => tool.name === name)) tools.push({ name, version });
  };
  for (const provider of manifest.live_testing?.providers ?? []) add(provider.display_name.replace(/\s*\(experimental\)/i, ""), plain(provider.route.source_revision));
  for (const component of manifest.components) {
    for (const tool of component.required_tools ?? []) if (tool.id.startsWith("hoi4-agent-tools")) add("HOI4 Agent Tools", plain(tool.version));
  }
  for (const provider of manifest.image_generation?.providers ?? []) {
    const route = provider.route as typeof provider.route & { package_version?: string | null };
    if (route.kind === "release_binary") add(provider.id === "hoi4_imagegen" ? "HOI4 Imagegen" : provider.display_name, plain(route.package_version));
  }
  return { commit: manifest.source.resolved_revision, tools };
}
