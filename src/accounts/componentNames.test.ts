import { describe, expect, it } from "vitest";
import { componentName } from "./componentNames";

describe("componentName", () => {
  it("uses the wizard's names", () => {
    expect(componentName("core.agents")).toBe("Project instructions (AGENTS.md)");
    expect(componentName("wiki.snapshot")).toBe("HOI4 wiki (kit)");
  });
  it("turns an unknown id into words, never the dotted id", () => {
    expect(componentName("agent_tools")).toBe("Agent tools");
    expect(componentName("workflow.new_thing")).toBe("New thing");
    expect(componentName("kit")).toBe("Kit");
  });
});
