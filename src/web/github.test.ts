import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchRaw, networkLog, RateLimitError, rawUrl, resolveSource } from "./github";

const COMMIT = "0b124ad9d3121fda5eb3cc5ff365f74a28db0f8f";

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("web source resolution", () => {
  it("reads raw files only at an exact commit and encodes each segment", () => {
    expect(rawUrl(COMMIT, "docs/a b#c.md")).toBe(`https://raw.githubusercontent.com/hoopsmc/Agentic-HOI4-Modding/${COMMIT}/docs/a%20b%23c.md`);
    expect(() => rawUrl("main", "README.md")).toThrow(/exact commit/);
    // A lock in a dropped folder cannot point the page at another repository.
    expect(() => rawUrl(COMMIT, "../../other/repo/main/x")).toThrow(/inside the source repository/);
  });

  it("resolves latest to the default branch head before downloading", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ default_branch: "main" }))
      .mockResolvedValueOnce(json({ sha: COMMIT }));
    vi.stubGlobal("fetch", fetchMock);
    const resolved = await resolveSource("latest", "");
    expect(resolved).toEqual({ mode: "latest", revision: COMMIT, requestedRef: null, branch: "main" });
    expect(fetchMock.mock.calls[1][0]).toBe("https://api.github.com/repos/hoopsmc/Agentic-HOI4-Modding/commits/main");
    expect(fetchMock.mock.calls.every(([, init]) => init.redirect === "error")).toBe(true);
    expect(networkLog().slice(-2).map((record) => record.status)).toEqual([200, 200]);
  });

  it("accepts a pinned commit only when GitHub confirms it", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ sha: COMMIT })));
    await expect(resolveSource("pinned_commit", COMMIT.toUpperCase())).resolves.toMatchObject({ revision: COMMIT, requestedRef: COMMIT });
    await expect(resolveSource("pinned_commit", "abc")).rejects.toThrow(/40-character/);
  });

  it("explains an exhausted anonymous rate limit", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ message: "rate limited" }, 403, { "x-ratelimit-remaining": "0" })));
    await expect(resolveSource("latest", "")).rejects.toBeInstanceOf(RateLimitError);
  });

  it("words a GitHub server error in plain language, without the request address", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ message: "oops" }, 500)));
    await expect(resolveSource("latest", "")).rejects.toThrow("GitHub had a problem answering (status 500). Wait a minute and try again.");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ message: "nope" }, 404)));
    await expect(resolveSource("latest", "")).rejects.toThrow("GitHub did not accept the request (status 404).");
  });

  it("reports an unreachable network without leaking details", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchMock);
    const failed = expect(fetchRaw(COMMIT, "README.md")).rejects.toThrow(/Downloading README.md failed/);
    await vi.runAllTimersAsync();
    await failed;
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(networkLog().at(-1)?.status).toBe("failed");
  });

  it("asks again for a file that failed for a moment, not for one that is missing", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(new Response("busy", { status: 429 }))
      .mockResolvedValueOnce(new Response("text"));
    vi.stubGlobal("fetch", fetchMock);
    const file = fetchRaw(COMMIT, "README.md");
    await vi.runAllTimersAsync();
    expect(new TextDecoder().decode(await file)).toBe("text");
    const missing = vi.fn().mockResolvedValue(new Response("Not Found", { status: 404 }));
    vi.stubGlobal("fetch", missing);
    await expect(fetchRaw(COMMIT, "gone.md")).rejects.toThrow("Downloading gone.md failed with 404.");
    expect(missing).toHaveBeenCalledTimes(1);
  });
});
