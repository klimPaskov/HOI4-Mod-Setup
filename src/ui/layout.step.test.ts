import { describe, expect, it } from "vitest";
import { stepSummary } from "./layout";

describe("stepSummary", () => {
  const items = ["Project", "Components", "Workflows", "Install", "Ready"].map((label) => ({ id: label.toLowerCase(), label }));

  it("counts every step from the list the rail shows, the Install step included", () => {
    expect(items.map((_, index) => stepSummary(items, index))).toEqual([
      "Step 1 of 5: Project", "Step 2 of 5: Components", "Step 3 of 5: Workflows", "Step 4 of 5: Install", "Step 5 of 5: Ready",
    ]);
  });

  it("says how many steps follow on the start screen, and nothing for an empty list", () => {
    expect(stepSummary(items, -1)).toBe("Start: 5 steps follow");
    expect(stepSummary(items.slice(0, 1), -1)).toBe("Start: 1 step follows");
    expect(stepSummary([], 0)).toBe("");
  });
});
