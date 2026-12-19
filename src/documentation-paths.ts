/** Paths of the files a real setup of this mod writes, in the order the installer lists them. */
export function setupFilePaths(total: number): string[] {
  const skills = ["hoi4-focus-trees", "hoi4-events", "hoi4-decisions", "hoi4-localisation", "hoi4-technologies", "hoi4-national-ideas", "hoi4-characters", "hoi4-gfx", "hoi4-map", "hoi4-balance-of-power", "hoi4-ai-strategy", "hoi4-scripted-gui", "hoi4-3d-units", "hoi4-validation"];
  const references = ["overview", "syntax", "scopes", "triggers", "effects", "modifiers", "examples", "pitfalls", "checklist"];
  const agents = ["focus-designer", "event-writer", "localiser", "reviewer", "map-editor", "gfx-artist", "balance-analyst", "validator"];
  const paths = ["CLAUDE.md", "AGENTS.md", ".mcp.json", ".claude/settings.json", "descriptor.mod"];
  for (const agent of agents) paths.push(`.claude/agents/${agent}.md`);
  for (const skill of skills) {
    paths.push(`.claude/skills/${skill}/SKILL.md`);
    for (const reference of references) paths.push(`.claude/skills/${skill}/references/${reference}.md`);
  }
  for (let page = 1; paths.length < total; page += 1) paths.push(`hoi4_wiki/${["Modding", "Focus", "Event", "Decision", "Idea", "Scripting", "Effect", "Trigger", "Country", "State"][page % 10]}-${String(page).padStart(3, "0")}.md`);
  return paths.slice(0, total);
}
