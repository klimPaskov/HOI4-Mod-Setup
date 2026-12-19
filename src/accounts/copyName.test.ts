import { describe, expect, it } from "vitest";
import { copyName } from "./copyName";

describe("copyName", () => {
  it("never doubles brackets", () => {
    expect(copyName("Atlantis Rising (laptop)")).toBe("Atlantis Rising, copy from laptop");
  });
  it("names a plain project's copy after this device", () => {
    expect(copyName("mine v2")).toBe("mine v2, copy from this device");
  });
  it("stays within 200 characters", () => {
    expect(copyName("x".repeat(300)).length).toBe(200);
  });
});
