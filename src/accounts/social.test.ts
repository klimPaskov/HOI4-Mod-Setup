import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountController, MemorySessionStore } from "./session";
import { ServerConfig } from "./config";
import {
  SOCIAL_RETURN_PARAM, SOCIAL_STORAGE_KEY, codeChallenge, desktopAttempt, finishSocialReturn, forgetSocialReturn, readSocialReturn,
  signInWithProvider, socialApiProblem, socialProblem, takeSocialReturn, webAttempt, webRedirectUri,
} from "./social";
import type { SocialAttempt, SocialOutcome } from "./social";
import tauriConfig from "../../src-tauri/tauri.conf.json";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const account = { id: "a", email: "me@example.test", email_verified: true };

function controllerWith(handler: (url: string, init: RequestInit) => Response) {
  const store = new MemorySessionStore();
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => handler(url, init));
  const controller = new AccountController({ store, config: new ServerConfig("https://accounts.example.test"), fetchImpl: fetchImpl as never });
  return { controller, store, fetchImpl };
}

/** A server that starts sign-ins and redeems the code `good-code` with the verifier `v`. */
function server(url: string, init: RequestInit): Response {
  if (url.endsWith("/auth/discord/start")) return json(200, { url: "https://discord.com/oauth2/authorize?state=x", expires_in: 600 });
  if (url.endsWith("/auth/google/start")) return json(404, { error: { code: "google_not_configured", message: "Google sign-in is not available on this server." } });
  if (url.endsWith("/auth/handoff")) {
    const body = JSON.parse(init.body as string);
    return body.handoff === "good-code" && body.code_verifier === "v" && body.session_token === true
      ? json(200, { account, session_token: "session-1" })
      : json(400, { error: { code: "invalid_handoff", message: "This sign-in has expired or was already used. Start again." } });
  }
  return json(404, {});
}

function fakeAttempt(outcome: SocialOutcome, opened = true) {
  const calls: string[] = [];
  const attempt: SocialAttempt = {
    begin: vi.fn(async () => { calls.push("begin"); return { redirectUri: "http://127.0.0.1:5000/hoi4-agentic-setup/signed-in?state=s", codeChallenge: "c".repeat(43) }; }),
    open: vi.fn(async () => { calls.push("open"); return opened; }),
    wait: vi.fn(async () => { calls.push("wait"); return outcome; }),
    cancel: vi.fn(async () => { calls.push("cancel"); }),
  };
  return { attempt, calls };
}

afterEach(() => {
  forgetSocialReturn();
  vi.unstubAllGlobals();
});

describe("PKCE", () => {
  it("makes the RFC 7636 S256 challenge", async () => {
    expect(await codeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
});

describe("signInWithProvider", () => {
  it("starts with the attempt's redirect and challenge, waits, redeems the code and keeps the session like an email sign-in", async () => {
    const { controller, store, fetchImpl } = controllerWith(server);
    const { attempt, calls } = fakeAttempt({ status: "signed_in", handoff: "good-code", code_verifier: "v" });
    const waiting = vi.fn();
    const result = await signInWithProvider(controller, "discord", attempt, { onWaiting: waiting });
    expect(result).toEqual({ ok: true });
    expect(calls).toEqual(["begin", "open", "wait"]);
    const start = fetchImpl.mock.calls.find(([url]) => String(url).endsWith("/auth/discord/start"))!;
    expect(JSON.parse(start[1].body as string)).toEqual({ redirect_uri: "http://127.0.0.1:5000/hoi4-agentic-setup/signed-in?state=s", code_challenge: "c".repeat(43), code_challenge_method: "S256" });
    expect(start[1].headers).not.toHaveProperty("Authorization");
    expect(waiting).toHaveBeenCalledWith("https://discord.com/oauth2/authorize?state=x", true);
    expect(await store.loadToken()).toBe("session-1");
    expect(controller.state).toEqual({ status: "signed-in", account });
  });

  it("maps a provider the server does not offer and cancels the attempt", async () => {
    const { controller } = controllerWith(server);
    const { attempt, calls } = fakeAttempt({ status: "cancelled" });
    const result = await signInWithProvider(controller, "google", attempt);
    expect(result).toEqual({ ok: false, message: "Google sign-in is not available on this account server yet. Use your email address instead." });
    expect(calls).toEqual(["begin", "cancel"]);
  });

  it("maps the redirect's error reason, the timeout, a refused code and a cancel", async () => {
    const { controller, store } = controllerWith(server);
    expect(await signInWithProvider(controller, "discord", fakeAttempt({ status: "failed", reason: "discord_already_linked" }).attempt)).toEqual({ ok: false, message: "This Discord account is already linked to another account." });
    expect(await signInWithProvider(controller, "discord", fakeAttempt({ status: "timed_out" }).attempt)).toEqual({ ok: false, message: "The Discord sign-in took longer than ten minutes. Start again." });
    expect(await signInWithProvider(controller, "discord", fakeAttempt({ status: "signed_in", handoff: "used-code", code_verifier: "v" }).attempt)).toEqual({ ok: false, message: "This sign-in expired or was already used. Start again." });
    expect(await signInWithProvider(controller, "discord", fakeAttempt({ status: "cancelled" }).attempt)).toEqual({ ok: false, cancelled: true });
    expect(await store.loadToken()).toBeNull();
  });

  it("reports a local listener that could not start", async () => {
    const { controller, fetchImpl } = controllerWith(server);
    const { attempt } = fakeAttempt({ status: "cancelled" });
    attempt.begin = vi.fn(async () => { throw "Sign-in could not open a local address on this computer."; });
    expect(await signInWithProvider(controller, "github", attempt)).toEqual({ ok: false, message: "Sign-in could not open a local address on this computer." });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(attempt.cancel).toHaveBeenCalled();
  });
});

describe("error words", () => {
  it("names the provider and every reason the server sends", () => {
    expect(socialProblem("discord", "discord_denied")).toBe("Discord sign-in was cancelled.");
    expect(socialProblem("google", "google_state_mismatch")).toBe("The Google sign-in expired or was already used. Start again.");
    expect(socialProblem("github", "github_email_unavailable")).toContain("GitHub did not share a verified email address");
    expect(socialProblem("github", "github_email_conflict")).toContain("a different GitHub account");
    expect(socialProblem("google", "google_unreachable")).toBe("Google could not be reached. Try again.");
    expect(socialProblem("discord", "signup_closed")).toContain("invite-only");
    expect(socialProblem("discord", "unknown")).toBe("Discord sign-in did not finish. Try again.");
    expect(socialApiProblem("github", { kind: "rate_limited", status: 429, code: "rate_limited", message: "x" })).toBe("Too many attempts. Wait a minute and try again.");
    expect(socialApiProblem("github", { kind: "server", status: 400, code: "invalid_request", message: "x", field: "redirect_uri" })).toContain("does not accept GitHub sign-in from here");
    expect(socialApiProblem("github", { kind: "network", status: 0, code: "network", message: "Could not reach the account server." })).toBe("Could not reach the account server.");
  });
});

describe("desktop attempt", () => {
  it("drives the four commands with the attempt id and never sends the verifier", async () => {
    const invoke = vi.fn(async (command: string) => {
      if (command === "account_social_begin") return { attempt: "a1", redirectUri: "http://127.0.0.1:5000/hoi4-agentic-setup/signed-in?state=s", codeChallenge: "c".repeat(43) };
      if (command === "account_social_wait") return { status: "signed_in", handoff: "h", code_verifier: "v" };
      return undefined;
    });
    const attempt = desktopAttempt("github", invoke as never);
    expect(await attempt.begin()).toEqual({ redirectUri: "http://127.0.0.1:5000/hoi4-agentic-setup/signed-in?state=s", codeChallenge: "c".repeat(43) });
    expect(await attempt.open("https://github.com/login/oauth/authorize")).toBe(true);
    expect(await attempt.wait()).toEqual({ status: "signed_in", handoff: "h", code_verifier: "v" });
    await attempt.cancel();
    expect(invoke.mock.calls).toEqual([
      ["account_social_begin", { provider: "github" }],
      ["account_social_open", { attempt: "a1", url: "https://github.com/login/oauth/authorize" }],
      ["account_social_wait", { attempt: "a1" }],
      ["account_social_cancel"],
    ]);
  });

  it("answers false when the browser could not open, so Copy link is the way on", async () => {
    const invoke = vi.fn(async (command: string) => {
      if (command === "account_social_begin") return { attempt: "a1", redirectUri: "r", codeChallenge: "c" };
      throw "The browser could not be opened.";
    });
    const attempt = desktopAttempt("discord", invoke as never);
    await attempt.begin();
    expect(await attempt.open("https://discord.com/x")).toBe(false);
  });
});

function memoryStorage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); }, values };
}

describe("web attempt (browser redirect)", () => {
  it("comes back to this page, keeps the verifier in sessionStorage across the redirect and goes to the provider in this tab", async () => {
    const storage = memoryStorage();
    const navigate = vi.fn();
    const attempt = webAttempt("google", { pageUrl: "https://hoi4factory.app/setup/?x=1#top", storage, navigate });
    const begun = await attempt.begin();
    const redirect = new URL(begun.redirectUri);
    expect(`${redirect.origin}${redirect.pathname}`).toBe("https://hoi4factory.app/setup/");
    const state = redirect.searchParams.get(SOCIAL_RETURN_PARAM)!;
    expect(state.length).toBeGreaterThanOrEqual(22);
    expect([...redirect.searchParams.keys()]).toEqual([SOCIAL_RETURN_PARAM]);
    expect(begun.codeChallenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await attempt.open("https://accounts.google.com/o/oauth2/v2/auth?x=1")).toBe(true);
    expect(navigate).toHaveBeenCalledWith("https://accounts.google.com/o/oauth2/v2/auth?x=1");
    const saved = JSON.parse(storage.values.get(SOCIAL_STORAGE_KEY)!);
    expect(saved).toMatchObject({ provider: "google", state });
    expect(await codeChallenge(saved.verifier)).toBe(begun.codeChallenge);
    expect(begun.redirectUri).not.toContain(saved.verifier);
    const waiting = attempt.wait();
    await attempt.cancel();
    expect(await waiting).toEqual({ status: "cancelled" });
    expect(storage.values.has(SOCIAL_STORAGE_KEY)).toBe(false);
  });

  it("does not leave the page when the browser blocks sessionStorage", async () => {
    const { controller } = controllerWith(server);
    const navigate = vi.fn();
    const blocked = { getItem: () => null, setItem: () => { throw new Error("blocked"); }, removeItem: () => undefined };
    const attempt = webAttempt("discord", { pageUrl: "https://hoi4factory.app/setup/", storage: blocked, navigate });
    const result = await signInWithProvider(controller, "discord", attempt);
    expect(result).toEqual({ ok: false, message: "This browser blocks the storage the sign-in needs. Allow site data for this page, or use your email address." });
    expect(navigate).not.toHaveBeenCalled();
  });

  it("reads the return once, removes it from the address and keeps the rest", () => {
    const replaceState = vi.fn();
    const location = { search: `?keep=1&${SOCIAL_RETURN_PARAM}=s1&handoff=h1`, pathname: "/setup/", hash: "#top" };
    expect(takeSocialReturn(location, { replaceState })).toEqual({ state: "s1", handoff: "h1", error: null });
    expect(replaceState).toHaveBeenCalledWith(null, "", "/setup/?keep=1#top");
    expect(takeSocialReturn({ search: "", pathname: "/setup/", hash: "" }, { replaceState })).toEqual({ state: "s1", handoff: "h1", error: null });
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(readSocialReturn("?handoff=h1")).toBeNull();
    expect(webRedirectUri("https://hoi4factory.app/setup/?a=1#b", "s")).toBe(`https://hoi4factory.app/setup/?${SOCIAL_RETURN_PARAM}=s`);
  });

  it("redeems the return with the saved verifier once, and refuses another tab's or an old sign-in", async () => {
    const storage = memoryStorage();
    const save = (state: string, startedAt = 1_000) => storage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify({ provider: "discord", state, verifier: "v", startedAt }));
    const { controller, store } = controllerWith(server);
    // Login CSRF: a return this tab did not start finds no saved sign-in.
    expect(await finishSocialReturn(controller, { state: "s1", handoff: "good-code", error: null }, storage, 2_000)).toEqual({ ok: false, message: "This sign-in could not be matched to this browser tab. Start again." });
    save("other");
    expect((await finishSocialReturn(controller, { state: "s1", handoff: "good-code", error: null }, storage, 2_000)).ok).toBe(false);
    save("s1", 0);
    expect((await finishSocialReturn(controller, { state: "s1", handoff: "good-code", error: null }, storage, 11 * 60_000)).ok).toBe(false);
    save("s1");
    expect(await finishSocialReturn(controller, { state: "s1", handoff: null, error: "discord_denied" }, storage, 2_000)).toEqual({ ok: false, message: "Discord sign-in was cancelled." });
    expect(await store.loadToken()).toBeNull();
    save("s1");
    expect(await finishSocialReturn(controller, { state: "s1", handoff: "good-code", error: null }, storage, 2_000)).toEqual({ ok: true });
    expect(await store.loadToken()).toBe("session-1");
    // The verifier is gone, so the same return cannot be replayed.
    expect(storage.values.has(SOCIAL_STORAGE_KEY)).toBe(false);
    expect((await finishSocialReturn(controller, { state: "s1", handoff: "good-code", error: null }, storage, 2_000)).ok).toBe(false);
  });
});

describe("desktop Content Security Policy", () => {
  it("lets the webview reach the account server for start and handoff, and nothing on loopback", () => {
    const csp: string = (tauriConfig as { app: { security: { csp: string } } }).app.security.csp;
    const connect = /connect-src ([^;]+)/.exec(csp)?.[1].split(/\s+/) ?? [];
    expect(connect).toContain("https://api.hoi4factory.app");
    // The loopback listener is reached by the system browser, never by the webview.
    expect(connect.some((source) => source.startsWith("http://127.0.0.1"))).toBe(false);
  });
});
