import assert from "node:assert/strict";
import test from "node:test";
import { expectedSha256, linkFromMail, newestMessageTo, resetTokenFromMail, serverEnvironment, uniqueEmail } from "./accounts_acceptance_support.mjs";

test("an address is unique per run and safe to type", () => {
  const first = uniqueEmail("web", "linux", "123", "aa");
  assert.equal(first, "acc-web-linux-123-aa@example.com");
  assert.notEqual(first, uniqueEmail("web", "linux", "123", "bb"));
});

test("the newest mail to the address is chosen, whatever its case", () => {
  const list = { messages: [
    { ID: "old", Created: "2026-12-19T10:00:00Z", To: [{ Address: "Me@example.com" }] },
    { ID: "other", Created: "2026-12-19T12:00:00Z", To: [{ Address: "other@example.com" }] },
    { ID: "new", Created: "2026-12-19T11:00:00Z", To: [{ Address: "me@example.com" }] },
  ] };
  assert.equal(newestMessageTo(list, "me@example.com").ID, "new");
  assert.equal(newestMessageTo(list, "nobody@example.com"), undefined);
  assert.equal(newestMessageTo({}, "me@example.com"), undefined);
});

test("the reset and verify links are read from the mail and decoded", () => {
  const reset = linkFromMail("Open http://127.0.0.1:4173/setup/?reset_token=abc_DEF-123 to continue", "reset_token");
  assert.deepEqual(reset, { url: "http://127.0.0.1:4173/setup/?reset_token=abc_DEF-123", token: "abc_DEF-123" });
  assert.equal(resetTokenFromMail("x http://h/p?reset_token=a%2Bb%3D&next=1"), "a+b=");
  assert.equal(linkFromMail("http://h/p?verify_token=v1", "reset_token"), undefined);
  assert.equal(linkFromMail("http://h/p?verify_token=v1", "verify_token").token, "v1");
  assert.equal(resetTokenFromMail("no link here"), undefined);
});

test("a hash is read from a .sha256 line or a digest", () => {
  const hash = "f4c0d62fcb32faa9747037990dc7667a255224055c9ed482511448fd85e94e20";
  assert.equal(expectedSha256(`${hash}  setup-accounts\n`), hash);
  assert.equal(expectedSha256(`sha256:${hash.toUpperCase()}`), hash);
  assert.equal(expectedSha256("nothing"), undefined);
});

test("the server environment carries the settings the inputs name", () => {
  const env = serverEnvironment({ listen: "127.0.0.1:8787", databaseUrl: "postgres://u@127.0.0.1/d", smtpPort: 1025, origins: ["http://127.0.0.1:4173", "tauri://localhost"], webLinkBase: "http://127.0.0.1:4173/app/" });
  assert.equal(env.FACTORY_ENV, "development");
  assert.equal(env.FACTORY_SMTP_URL, "smtp://127.0.0.1:1025");
  assert.equal(env.FACTORY_ALLOWED_ORIGINS, "http://127.0.0.1:4173,tauri://localhost");
  assert.equal(env.FACTORY_RESET_LINK, "http://127.0.0.1:4173/app/?reset_token={token}");
  assert.equal(env.FACTORY_VERIFY_LINK, "http://127.0.0.1:4173/app/?verify_token={token}");
  assert.equal(env.FACTORY_SIGNUP_ALLOWLIST, undefined);
  assert.equal(env.FACTORY_SKIP_MIGRATIONS, undefined);
});
