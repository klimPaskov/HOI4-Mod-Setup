/** The names the wizard's Components step shows, for the ids a synced project stores. */
const COMPONENT_NAMES: Record<string, string> = {
  "core.claude.instructions": "Project instructions",
  "core.agents": "Project instructions (AGENTS.md)",
  "core.skills": "HOI4 workflow skills",
  "core.subagents": "Subagents",
  "runtime.agent_sync": "Runtime synchronizers",
  "runtime.claude": "Claude Code setup",
  "runtime.claude.mcp": "Claude Code tool connection",
  // The wizard says "MCP" here, a word a beginner does not know; the tool's own name is enough.
  "mcp.hoi4_agent_tools": "HOI4 Agent Tools",
  "docs.mcp_integration": "HOI4 Agent Tools integration guide",
  "wiki.snapshot": "HOI4 wiki (kit)",
  "workflow.3d": "3D models workflow",
  "workflow.super_events": "Super Events workflow",
  "workflow.live_testing": "Live testing",
  "workflow.live_tools": "Live testing",
};

/** A readable name for a component id. An id this app does not know becomes plain words, never the dotted id. */
export function componentName(id: string): string {
  const known = COMPONENT_NAMES[id];
  if (known) return known;
  const last = id.split(".").filter(Boolean).pop() ?? id;
  const words = last.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Other component";
}
