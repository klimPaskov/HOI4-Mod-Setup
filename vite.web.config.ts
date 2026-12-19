import { defineConfig } from "vite";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const freeAssistant = JSON.parse(readFileSync(new URL("./src/free-assistant.json", import.meta.url), "utf8")) as { endpoint: string | null };

/** The account server (D-403): the public service, and the build's own when VITE_HOI4_ACCOUNTS_URL names one. */
export const ACCOUNT_ORIGINS = [...new Set(["https://api.hoi4factory.app", ...accountsOrigin(process.env.VITE_HOI4_ACCOUNTS_URL)])];

function accountsOrigin(value: string | undefined): string[] {
  if (!value?.trim()) return [];
  try { return [new URL(value.trim()).origin]; } catch { return []; }
}

/**
 * WEB_BASE sets the path the page is served at, and WEB_OUT_DIR the folder it is
 * built into. WEB_EMBEDDED=1 builds the page for the HOI4 Factory website
 * (hoi4factory.app/setup/): the site's top bar replaces Setup's title bar.
 */
export const WEB_EMBEDDED = process.env.WEB_EMBEDDED === "1";
const outDir = process.env.WEB_OUT_DIR ? fileURLToPath(new URL(`./${process.env.WEB_OUT_DIR.replace(/\/+$/, "")}/`, import.meta.url)) : fileURLToPath(new URL("./dist-web", import.meta.url));

/** Hosts the web edition may contact. Mod files never leave the page. */
export const WEB_CONNECT_SOURCES = [
  "https://api.github.com",
  "https://raw.githubusercontent.com",
  // The HOI4 account service (sign-in and sync, D-403), the build-time default of the account client.
  "https://api.hoi4factory.app",
  // Setup-assistant routes; only the one the user chooses is contacted, with
  // the API key they entered.
  "https://api.anthropic.com",
  "https://generativelanguage.googleapis.com",
  "https://api.x.ai",
  "https://api.deepseek.com",
  "https://open.bigmodel.cn",
  // OpenRouter sign-in and requests with the user's own OpenRouter key.
  "https://openrouter.ai",
  // Accounts: sign-in and project sync.
  ...ACCOUNT_ORIGINS,
  // The free assistant relay, once it is deployed.
  ...(freeAssistant.endpoint ? [new URL(freeAssistant.endpoint).origin] : []),
  // The optional account server (sign-in and sync), and a build's own address when it sets one.
  "https://api.hoi4factory.app",
  ...(process.env.VITE_HOI4_ACCOUNTS_URL ? [new URL(process.env.VITE_HOI4_ACCOUNTS_URL).origin] : []),
  // A local model server the user runs, on this computer only.
  "http://127.0.0.1:*",
  "http://localhost:*",
];

export const WEB_CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${WEB_CONNECT_SOURCES.join(" ")}`,
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join("; ");

/** The policy is added only to the built page; the dev server injects
 * inline scripts for hot reload. */
function contentSecurityPolicy(): Plugin {
  return {
    name: "web-content-security-policy",
    apply: "build",
    transformIndexHtml(html) {
      return html.replace(
        "<meta charset=\"UTF-8\" />",
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${WEB_CONTENT_SECURITY_POLICY}" />`,
      );
    },
  };
}

const root = fileURLToPath(new URL("./web", import.meta.url));

// The dev server runs at the root; a build and its preview use the Pages path.
export default defineConfig(({ command, isPreview }) => ({
  root,
  base: command === "build" || isPreview ? process.env.WEB_BASE ?? "/HOI4-Mod-Setup/app/" : "/",
  plugins: [react(), contentSecurityPolicy()],
  define: { "import.meta.env.VITE_WEB_EMBEDDED": JSON.stringify(WEB_EMBEDDED ? "1" : "") },
  publicDir: fileURLToPath(new URL("./web/public", import.meta.url)),
  server: {
    host: "localhost",
    port: 1430,
    strictPort: true,
    fs: { allow: [fileURLToPath(new URL(".", import.meta.url))] },
  },
  worker: { format: "es" },
  build: {
    outDir,
    emptyOutDir: true,
    target: "es2022",
    sourcemap: false,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./web/index.html", import.meta.url)),
        "openrouter-callback": fileURLToPath(new URL("./web/openrouter-callback.html", import.meta.url)),
      },
    },
  },
}));
