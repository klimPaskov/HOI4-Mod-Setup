export const DOCUMENTATION_SCENARIOS = [
  "welcome",
  "provider",
  "existing",
  "description",
  "identity",
  "components",
  "environments",
  "image-generation",
  "workflows",
  "mcp",
  "git",
  "dry-run",
  "ready",
  "maintenance",
  "recovery",
] as const;

export type DocumentationScenario = typeof DOCUMENTATION_SCENARIOS[number];
