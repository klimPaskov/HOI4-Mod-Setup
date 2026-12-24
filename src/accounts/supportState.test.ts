import { describe, expect, it, vi } from "vitest";
import { buildSupportState, createSupportWriter, recordError, scrubText } from "./supportState";

describe("scrubText", () => {
  it("removes a home path, an email and a token", () => {
    const text = scrubText("Failed in C:\\Users\\Jane\\Documents\\mod and /Users/jane/mod, mail jane@example.com, token=ghp_abcdefghijklmnopqrstu, key " + "sk-" + "abcdefghijklmnop1234");
    expect(text).not.toMatch(/Jane|jane|example\.com|abcdefghijkl/);
    expect(text).toContain("~\\Documents\\mod");
    expect(text).toContain("[email]");
  });
  it("strips credentials from a remote URL and keeps the host", () => {
    expect(scrubText("origin https://jane:secretpass@github.com/me/mod.git")).toBe("origin https://github.com/me/mod.git");
  });
  it("removes a long unbroken key and the typed user name", () => {
    expect(scrubText("id 9f8e7d6c5b4a39281706f5e4d3c2b1a09f8e7d6c, bob")).not.toContain("9f8e7d6c5b4a");
    expect(scrubText("hello Klimpa here", "klimpa")).toBe("hello ~ here");
  });
});

describe("support state", () => {
  const base = { edition: "desktop" as const, appVersion: "1.0.0", os: { family: "windows" as const }, step: "install", stepsDone: ["description"], status: "failed" as const, components: [{ id: "mcp.x", chosen: true }], clients: [{ id: "claude_code" }] };
  it("keeps only the last ten errors, scrubbed", () => {
    let errors = [] as ReturnType<typeof recordError>;
    for (let i = 0; i < 14; i += 1) errors = recordError(errors, "install", `NODE_UNSUPPORTED ${i} at /home/jane/x mail a@b.co`);
    expect(errors).toHaveLength(10);
    expect(errors[0].message).toContain("4 at ~/x");
    expect(errors[0].signature).toBe("NODE_UNSUPPORTED");
    const state = buildSupportState({ ...base, errors, diagnosticsText: "C:\\Users\\Jane\\log token=abcdefghijk" });
    expect(JSON.stringify(state)).not.toMatch(/jane|a@b\.co|abcdefghijk/i);
    expect(state.schema).toBe(1);
  });
  it("drops the free-form part when over the server's limit", () => {
    const state = buildSupportState({ ...base, errors: [], diagnosticsText: "x ".repeat(100000) });
    expect(JSON.stringify(state).length).toBeLessThan(32 * 1024);
  });
});

describe("writer", () => {
  it("writes the latest state once after a failure, without throwing", async () => {
    vi.useFakeTimers();
    const put = vi.fn().mockRejectedValue(new Error("offline"));
    const writer = createSupportWriter({ put, delayMs: 100 });
    writer.schedule("p1", { status: "in_progress" });
    writer.schedule("p1", { status: "failed" });
    expect(put).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(150);
    expect(put).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith("p1", { status: "failed" });
    vi.useRealTimers();
  });
  it("tries a refused state again, reports the second refusal and clears the report once it is stored", async () => {
    vi.useFakeTimers();
    const refused = { ok: false, error: { message: "Not found." } };
    const put = vi.fn().mockResolvedValueOnce(refused).mockResolvedValueOnce(refused).mockResolvedValue({ ok: true });
    const onResult = vi.fn();
    const writer = createSupportWriter({ put, onResult, delayMs: 100 });
    writer.schedule("new_mod", { status: "failed" });
    await vi.advanceTimersByTimeAsync(150);
    expect(put).toHaveBeenCalledTimes(1);
    expect(onResult).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(onResult).toHaveBeenLastCalledWith("Not found.");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(put).toHaveBeenCalledTimes(3);
    expect(put).toHaveBeenLastCalledWith("new_mod", { status: "failed" });
    expect(onResult).toHaveBeenLastCalledWith(null);
    vi.useRealTimers();
  });
});
