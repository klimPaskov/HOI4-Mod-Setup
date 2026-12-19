import { describe, expect, it } from "vitest";
import { AccountsClient } from "./client";
import { normalizeServerUrl, ServerConfig } from "./config";

interface Call { url: string; init: RequestInit }

function fake(status: number, body: unknown) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}
const config = new ServerConfig("https://accounts.example.test");

describe("accounts client", () => {
  it("signs in with a session token request and no bearer header", async () => {
    const { calls, fetchImpl } = fake(200, { account: { id: "a", email: "a@b.c", email_verified: true }, session_token: "tok" });
    const client = new AccountsClient({ config, getToken: () => "old", fetchImpl });
    const result = await client.signIn("a@b.c", "pw");
    expect(result).toMatchObject({ ok: true, value: { sessionToken: "tok" } });
    expect(calls[0].url).toBe("https://accounts.example.test/api/v1/auth/signin");
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ email: "a@b.c", password: "pw", session_token: true });
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("confirms an email address with the mail's token and no bearer header", async () => {
    const { calls, fetchImpl } = fake(204, null);
    const result = await new AccountsClient({ config, getToken: () => "tok", fetchImpl }).verifyEmail("a-b_c");
    expect(result).toEqual({ ok: true, value: null });
    expect(calls[0].url).toBe("https://accounts.example.test/api/v1/auth/verify-email");
    expect(calls[0].init.method).toBe("POST");
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ token: "a-b_c" });
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("passes on the server's message when the confirmation link is spent", async () => {
    const { fetchImpl } = fake(400, { error: { code: "invalid_token", message: "This link has expired." } });
    const result = await new AccountsClient({ config, getToken: () => null, fetchImpl }).verifyEmail("old");
    expect(result).toMatchObject({ ok: false, error: { message: "This link has expired." } });
  });

  it("reports whether the sign-up mail went out", async () => {
    const { fetchImpl } = fake(201, { account: { id: "a", email: "a@b.c", email_verified: false }, session_token: "t", verification_email_sent: false });
    const result = await new AccountsClient({ config, getToken: () => null, fetchImpl }).signUp("a@b.c", "pw");
    expect(result).toMatchObject({ ok: true, value: { verificationEmailSent: false } });
  });

  it("sends the bearer token on account calls", async () => {
    const { calls, fetchImpl } = fake(200, { sessions: [] });
    await new AccountsClient({ config, getToken: () => "tok", fetchImpl }).listSessions();
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("returns the server's record on a version conflict", async () => {
    const current = { id: "p", version: 4 };
    const { fetchImpl } = fake(409, { error: { code: "version_conflict", message: "changed" }, current });
    const result = await new AccountsClient({ config, getToken: () => "t", fetchImpl }).putProject({ id: "p", name: "n", mod_folder: "m", git_remote: null, config: {}, preferences: {} }, 2);
    expect(result).toMatchObject({ ok: false, error: { kind: "conflict", current } });
  });

  it("finds the conflict record inside the error envelope too", async () => {
    const current = { id: "p", version: 4 };
    const { fetchImpl } = fake(409, { error: { code: "version_conflict", message: "x", current } });
    const result = await new AccountsClient({ config, getToken: () => "t", fetchImpl }).deleteProject("p", 1);
    expect(result).toMatchObject({ ok: false, error: { kind: "conflict", current } });
  });

  it("maps mail_unavailable, 401 and 429", async () => {
    const a = fake(503, { error: { code: "mail_unavailable", message: "no mail" } });
    expect(await new AccountsClient({ config, getToken: () => null, fetchImpl: a.fetchImpl }).requestPasswordReset("a@b.c")).toMatchObject({ ok: false, error: { kind: "mail_unavailable" } });
    const b = fake(401, { error: { code: "unauthenticated", message: "no" } });
    expect(await new AccountsClient({ config, getToken: () => "t", fetchImpl: b.fetchImpl }).me()).toMatchObject({ ok: false, error: { kind: "unauthenticated" } });
    const c = fake(429, { error: { code: "rate_limited", message: "slow" } });
    expect(await new AccountsClient({ config, getToken: () => null, fetchImpl: c.fetchImpl }).signIn("a", "b")).toMatchObject({ ok: false, error: { kind: "rate_limited" } });
  });

  it("returns a network error when fetch throws", async () => {
    const fetchImpl = (async () => { throw new TypeError("offline"); }) as unknown as typeof fetch;
    expect(await new AccountsClient({ config, getToken: () => null, fetchImpl }).me()).toMatchObject({ ok: false, error: { kind: "network" } });
  });

  it("refuses to call when no server is configured", async () => {
    const result = await new AccountsClient({ config: new ServerConfig(""), getToken: () => null }).me();
    expect(result).toMatchObject({ ok: false, error: { code: "not_configured" } });
  });

  it("uses the delete and export shapes of the contract", async () => {
    const { calls, fetchImpl } = fake(204, null);
    const client = new AccountsClient({ config, getToken: () => "t", fetchImpl });
    await client.deleteAccount({ confirmEmail: "a@b.c" });
    await client.deleteProject("p 1", 3);
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ confirm_email: "a@b.c" });
    expect(calls[1].url).toBe("https://accounts.example.test/api/v1/sync/projects/p%201?version=3");
  });
});

describe("profile", () => {
  it("sends only the fields given with PATCH and returns the account", async () => {
    const changed = { id: "a", email: "a@b.c", email_verified: true, display_name: "Ana", avatar_color: "teal" };
    const { calls, fetchImpl } = fake(200, { account: changed });
    const client = new AccountsClient({ config, getToken: () => "tok", fetchImpl });
    expect(await client.updateProfile({ display_name: "Ana" })).toEqual({ ok: true, value: changed });
    expect(calls[0].url).toBe("https://accounts.example.test/api/v1/account/profile");
    expect(calls[0].init.method).toBe("PATCH");
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ display_name: "Ana" });
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    await client.updateProfile({ avatar_color: null });
    expect(JSON.parse(calls[1].init.body as string)).toEqual({ avatar_color: null });
  });

  it("names the refused field from affected_ids", async () => {
    const { fetchImpl } = fake(400, { error: { code: "invalid_input", message: "Use 80 characters or fewer.", affected_ids: { field: "display_name" } } });
    const result = await new AccountsClient({ config, getToken: () => "tok", fetchImpl }).updateProfile({ display_name: "x".repeat(81) });
    expect(result).toEqual({ ok: false, error: { kind: "server", status: 400, code: "invalid_input", message: "Use 80 characters or fewer.", field: "display_name" } });
  });

  it("reports a 404 while the profile route is not live", async () => {
    const { fetchImpl } = fake(404, { error: { code: "not_found", message: "Not found." } });
    const result = await new AccountsClient({ config, getToken: () => "tok", fetchImpl }).updateProfile({ avatar_color: "red" });
    expect(result).toMatchObject({ ok: false, error: { status: 404 } });
  });
});

describe("server address", () => {
  it("normalizes and lets settings override the build default", () => {
    expect(normalizeServerUrl("https://x.example.test/api/v1/")).toBe("https://x.example.test");
    expect(normalizeServerUrl("ftp://x")).toBeNull();
    expect(normalizeServerUrl("not a url")).toBeNull();
    const c = new ServerConfig("https://default.example.test");
    expect(c.url).toBe("https://default.example.test");
    expect(c.setOverride("https://other.example.test/")).toBe(true);
    expect(c.url).toBe("https://other.example.test");
    expect(c.setOverride("nope")).toBe(false);
    c.setOverride("");
    expect(c.url).toBe("https://default.example.test");
  });
});
