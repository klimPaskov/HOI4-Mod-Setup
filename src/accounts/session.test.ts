import { describe, expect, it } from "vitest";
import { AccountController, KeyStoreSessionStore, MemorySessionStore } from "./session";
import { ServerConfig } from "./config";

function json(status: number, body: unknown) { return new Response(JSON.stringify(body), { status }); }

describe("session store", () => {
  it("the desktop store only uses the three key store commands", async () => {
    const calls: Array<[string, Record<string, unknown> | undefined]> = [];
    const kept = new Map<string, string>();
    const store = new KeyStoreSessionStore((async (command: string, args?: Record<string, unknown>) => {
      calls.push([command, args]);
      if (command === "account_secret_store") kept.set(args!.name as string, args!.value as string);
      if (command === "account_secret_read") return kept.get(args!.name as string) ?? null;
      if (command === "account_secret_clear") kept.delete(args!.name as string);
      return true;
    }) as never);
    await store.saveToken("tok");
    expect(await store.loadToken()).toBe("tok");
    await store.clearToken();
    expect(await store.loadToken()).toBeNull();
    expect(new Set(calls.map(([command]) => command))).toEqual(new Set(["account_secret_store", "account_secret_read", "account_secret_clear"]));
  });
});

describe("account controller", () => {
  const config = () => new ServerConfig("https://accounts.example.test");

  it("starts signed out with no token", async () => {
    const controller = new AccountController({ store: new MemorySessionStore(), config: config(), fetchImpl: (async () => json(500, {})) as never });
    await controller.start();
    expect(controller.state.status).toBe("signed-out");
  });

  it("signs in, saves the token and signs out", async () => {
    const store = new MemorySessionStore();
    const fetchImpl = (async (url: string) => url.endsWith("/auth/signin")
      ? json(200, { account: { id: "a", email: "a@b.c", email_verified: true }, session_token: "tok" })
      : new Response(null, { status: 204 })) as never;
    const controller = new AccountController({ store, config: config(), fetchImpl });
    await controller.start();
    expect((await controller.signIn("a@b.c", "pw")).ok).toBe(true);
    expect(controller.state.status).toBe("signed-in");
    expect(await store.loadToken()).toBe("tok");
    await controller.signOut();
    expect(controller.state.status).toBe("signed-out");
    expect(await store.loadToken()).toBeNull();
  });

  it("keeps the sign-in when the server cannot be reached, and drops it when the token is refused", async () => {
    const store = new MemorySessionStore();
    await store.saveToken("tok");
    const offline = new AccountController({ store, config: config(), fetchImpl: (async () => { throw new TypeError("down"); }) as never });
    await offline.start();
    expect(offline.state.status).toBe("signed-in");
    const refused = new AccountController({ store, config: config(), fetchImpl: (async () => json(401, { error: { code: "unauthenticated", message: "x" } })) as never });
    await refused.start();
    expect(refused.state.status).toBe("signed-out");
    expect(await store.loadToken()).toBeNull();
  });

  it("saves a server address override and reads it back", async () => {
    const store = new MemorySessionStore();
    const first = new AccountController({ store, config: config() });
    expect(await first.setServerUrl("https://mine.example.test")).toBe(true);
    expect(await first.setServerUrl("nope")).toBe(false);
    const second = new AccountController({ store, config: config(), fetchImpl: (async () => json(500, {})) as never });
    await second.start();
    expect(second.config.url).toBe("https://mine.example.test");
  });
});
