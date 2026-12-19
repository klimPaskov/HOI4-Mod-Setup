import { describe, expect, it } from "vitest";
import { deviceLabel, thisDeviceLabel } from "./device";

const chromeOnWindows = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const firefoxOnLinux = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0";

describe("device names", () => {
  it("turns a raw browser user agent into browser and system", () => {
    expect(deviceLabel(chromeOnWindows)).toBe("Chrome on Windows");
    expect(deviceLabel(firefoxOnLinux)).toBe("Firefox on Linux");
  });
  it("keeps a short name and has no name for an empty one", () => {
    expect(deviceLabel("Old laptop")).toBe("Old laptop");
    expect(deviceLabel("")).toBeNull();
    expect(deviceLabel(null)).toBeNull();
  });
  it("names this device by its edition", () => {
    expect(thisDeviceLabel("web", chromeOnWindows)).toBe("Web edition in Chrome");
    expect(thisDeviceLabel("desktop", chromeOnWindows)).toBe("HOI4 Agentic Setup on Windows");
  });
});
