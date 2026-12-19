import { createHash, randomBytes } from "node:crypto";

// Pure helpers of the accounts acceptance (scripts/run_accounts_acceptance.mjs), kept apart so a node test covers them.

/** An address no other run uses: the server rate-limits sign-ups and resets per address. */
export function uniqueEmail(edition, platform, runId = process.env.GITHUB_RUN_ID ?? "local", random = randomBytes(4).toString("hex")) {
  const clean = (value) => String(value).toLowerCase().replace(/[^a-z0-9]/g, "");
  return `acc-${clean(edition)}-${clean(platform)}-${clean(runId)}-${random}@example.com`;
}

/** A password that satisfies a length rule and is never reused. It is test data and is redacted from result.json. */
export function newPassword(random = randomBytes(9).toString("hex")) {
  return `Ac-${random}-Zq9`;
}

/** The newest Mailpit message sent to an address, from the body of GET /api/v1/messages. */
export function newestMessageTo(list, address) {
  const wanted = address.toLowerCase();
  const messages = (list?.messages ?? []).filter((message) => (message.To ?? []).some((to) => String(to.Address ?? "").toLowerCase() === wanted));
  messages.sort((a, b) => String(b.Created ?? "").localeCompare(String(a.Created ?? "")));
  return messages[0];
}

/** The reset token in a mail's text, taken from the link after reset-password?token= . */
export function resetTokenFromMail(text) {
  const match = /reset-password\?token=([^\s"'<>&]+)/.exec(String(text ?? ""));
  if (!match) return undefined;
  try { return decodeURIComponent(match[1]); } catch { return match[1]; }
}

/** The expected hash from a `<hash>  <name>` line or a bare hash, as a .sha256 file or a release digest holds it. */
export function expectedSha256(text) {
  const match = /\b([0-9a-f]{64})\b/i.exec(String(text ?? ""));
  return match?.[1].toLowerCase();
}

export function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

/** The account server's environment, exactly as the accounts-1 inputs list it. */
export function serverEnvironment({ listen, databaseUrl, smtpPort, origins, base = {} }) {
  return {
    ...base,
    FACTORY_ENV: "development",
    FACTORY_LISTEN: listen,
    DATABASE_URL: databaseUrl,
    FACTORY_SMTP_URL: `smtp://127.0.0.1:${smtpPort}`,
    FACTORY_ALLOWED_ORIGINS: origins.join(","),
  };
}
