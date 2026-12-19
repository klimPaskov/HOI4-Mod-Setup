import { describe, expect, it } from "vitest";
import { copyName } from "./copyName";

describe("copyName", () => {
  it("never doubles brackets", () => {
    expect(copyName("Atlantis Rising (laptop)")).toBe("Atlantis Rising, copy from laptop");
  });
  it("names the copy after the device it came from, never \"this device\"", () => {
    expect(copyName("mine v2", "Chrome on Windows")).toBe("mine v2, copy from Chrome on Windows");
    expect(copyName("mine v2")).toBe("mine v2, copy from another device");
    expect(copyName("mine v2")).not.toMatch(/this device/);
  });
  it("stays within 200 characters", () => {
    expect(copyName("x".repeat(300)).length).toBe(200);
  });
});
