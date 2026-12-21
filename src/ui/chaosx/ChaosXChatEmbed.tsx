// The ChaosX Bot chat bubble at the bottom right of the app and the web
// edition. The widget itself is generated from the site's source and bundled
// here. Its requests go through the accounts client, with the bearer session.

import { useEffect, useRef } from "react";
import { API_PREFIX, buildTimeServerUrl } from "../../accounts/config";
import type { AccountsClient } from "../../accounts/client";
import { useMaybeAccountServices } from "../accounts/AccountsContext";
import { isTauriRuntime } from "../../lib/tauri";
import { installChaosXChat } from "./chaosx-chat.generated";
import "./chaosx-chat.generated.css";
import "./chaosx-chat.css";

export interface ChaosXContext { page: string; project_id?: string; app_version: string; os: string; last_error?: string }

interface ChaosXApi {
  init(options: Record<string, unknown>): void;
  open(): void;
  close(): void;
}

declare global { interface Window { ChaosXChat?: ChaosXApi } }

/** Opens the chat panel in place, from anywhere (the Help page button). */
export function openChaosXChat(): void { window.ChaosXChat?.open(); }

/** A fetch-like function that sends the widget's calls through the accounts client. */
export function accountsFetch(getClient: () => AccountsClient | null): (url: string, init?: RequestInit) => Promise<Response> {
  return async (url, init) => {
    const client = getClient();
    if (!client) return new Response(JSON.stringify({ error: { code: "unauthenticated" } }), { status: 401 });
    const path = url.slice(url.indexOf("/assistant"));
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) as unknown : undefined;
    const { status, json } = await client.request(method, path, body);
    if (status === 0) throw new TypeError("network");
    return new Response(status === 204 ? null : JSON.stringify(json), { status, headers: { "Content-Type": "application/json" } });
  };
}

export function ChaosXChatEmbed({ getContext, onSignIn }: { getContext: () => ChaosXContext; onSignIn: () => void }) {
  const services = useMaybeAccountServices();
  const client = useRef<AccountsClient | null>(null);
  client.current = services?.controller.client ?? null;
  const context = useRef(getContext);
  context.current = getContext;
  const signIn = useRef(onSignIn);
  signIn.current = onSignIn;
  useEffect(() => {
    installChaosXChat();
    window.ChaosXChat?.init({
      api: `${buildTimeServerUrl()}${API_PREFIX}`,
      surface: isTauriRuntime() ? "desktop" : "web",
      onSignIn: () => signIn.current(),
      getContext: () => context.current(),
      bottom: "84px",
      fetch: accountsFetch(() => client.current),
    });
    // The widget builds one bubble for the page and keeps it, so nothing is removed on unmount.
  }, []);
  return null;
}
