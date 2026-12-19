// A fake account server shared by two devices, for the tests of the Setup defaults (setup-defaults*.test.tsx).
import { vi } from "vitest";
import { AccountsClient } from "./client";
import { ServerConfig } from "./config";
import { MemorySyncStore, SyncEngine } from "./sync";

export const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

/** One account server shared by two devices: GET, PUT and the per-key PATCH of /sync/preferences. */
export function server() {
  let preferences: Record<string, unknown> = {};
  let version = 1;
  const state = { down: false, methods: [] as string[], bodies: [] as unknown[] };
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    if (state.down) throw new TypeError("Failed to fetch");
    if (url.endsWith("/sync/projects")) return json(200, { projects: [] });
    if (url.endsWith("/sync/preferences")) {
      if (init.method !== "GET") { state.methods.push(init.method ?? "GET"); state.bodies.push(JSON.parse(init.body as string)); }
      if (init.method === "PATCH") {
        const body = JSON.parse(init.body as string) as { set: Record<string, unknown>; remove: string[] };
        preferences = { ...preferences, ...body.set };
        for (const key of body.remove) delete preferences[key];
        version += 1;
      }
      return json(200, { preferences, version });
    }
    return json(404, {});
  });
  const device = () => {
    const client = new AccountsClient({ config: new ServerConfig("https://accounts.example.test"), getToken: () => "tok", fetchImpl: fetchImpl as never });
    return new SyncEngine({ client, store: new MemorySyncStore(), isSignedIn: () => true });
  };
  /** Another device or the site changes one key directly on the server. */
  const elsewhere = (key: string, value: unknown) => { preferences = { ...preferences, [key]: value }; version += 1; };
  return { device, state, elsewhere, fetchImpl };
}
