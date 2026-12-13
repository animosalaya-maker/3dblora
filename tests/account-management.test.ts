import test from "node:test";
import assert from "node:assert/strict";
import {
  ACCOUNT_TOKEN_TTL_MS,
  accountActionUrl,
  accountTokenExpiry,
  generateAccountToken,
  hashAccountToken,
  isAccountTokenUsable,
  isWellFormedAccountToken
} from "../lib/account-tokens";
import { validateNewPassword, PASSWORD_MIN_LENGTH } from "../lib/password-policy";
import { describeUserAgent, hashClientIp, normalizeUserAgent, clientIpFromHeaders } from "../lib/client-meta";
import { safeNextPath } from "../lib/safe-redirect";
import { escapeHtml, passwordChangedEmail, passwordResetEmail, verificationEmail } from "../lib/email-templates";
import { emailDeliveryMode } from "../lib/mailer";

test("account tokens are random, URL-safe, and stored only as SHA-256 hashes", () => {
  const a = generateAccountToken();
  const b = generateAccountToken();
  assert.notEqual(a.token, b.token);
  assert.ok(isWellFormedAccountToken(a.token));
  assert.equal(a.tokenHash, hashAccountToken(a.token));
  assert.match(a.tokenHash, /^[0-9a-f]{64}$/);
  assert.notEqual(a.tokenHash, a.token);
  assert.equal(isWellFormedAccountToken("short"), false);
  assert.equal(isWellFormedAccountToken("a".repeat(42) + "!"), false);
  assert.equal(isWellFormedAccountToken(null), false);
});

test("account tokens expire by purpose and cannot be reused", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  assert.equal(accountTokenExpiry("PASSWORD_RESET", now).getTime() - now.getTime(), 30 * 60 * 1000);
  assert.equal(accountTokenExpiry("EMAIL_VERIFY", now).getTime() - now.getTime(), ACCOUNT_TOKEN_TTL_MS.EMAIL_VERIFY);
  const expiresAt = accountTokenExpiry("PASSWORD_RESET", now);
  assert.equal(isAccountTokenUsable({ expiresAt, usedAt: null }, now), true);
  assert.equal(isAccountTokenUsable({ expiresAt, usedAt: now }, now), false);
  assert.equal(isAccountTokenUsable({ expiresAt, usedAt: null }, new Date(expiresAt.getTime() + 1)), false);
});

test("account action links stay on the canonical origin", () => {
  const url = new URL(accountActionUrl("https://belora.alaya.business", "/reset-password", "abc_DEF-123"));
  assert.equal(url.origin, "https://belora.alaya.business");
  assert.equal(url.pathname, "/reset-password");
  assert.equal(url.searchParams.get("token"), "abc_DEF-123");
});

test("password policy enforces length and rejects weak or personal passwords", () => {
  assert.equal(validateNewPassword("Strong-Cabinet-2026", { email: "user@example.com" }), null);
  assert.match(validateNewPassword("short", {}) ?? "", new RegExp(String(PASSWORD_MIN_LENGTH)));
  assert.ok(validateNewPassword("a".repeat(129)));
  assert.ok(validateNewPassword("            "));
  assert.ok(validateNewPassword("aaaaaaaaaaaaaaa"));
  assert.ok(validateNewPassword("ababababababab"));
  assert.ok(validateNewPassword("password1234"));
  assert.ok(validateNewPassword("mahmoud-secret-99", { email: "mahmoud@example.com" }));
  assert.ok(validateNewPassword("x-SaraAhmad-2026", { displayName: "Sara Ahmad" }));
  assert.ok(validateNewPassword(12345678901234 as unknown));
});

test("client metadata is privacy-preserving and readable", () => {
  const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
  assert.equal(describeUserAgent(ua), "Chrome على Windows");
  assert.equal(describeUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"), "Safari على iOS");
  assert.equal(describeUserAgent("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 EdgA/131 Edg/131"), "Edge على Android");
  assert.equal(describeUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0; rv:133.0) Gecko/20100101 Firefox/133.0"), "Firefox على macOS");
  assert.equal(describeUserAgent(null), "متصفح غير معروف");
  assert.equal(normalizeUserAgent("x".repeat(400))?.length, 255);
  assert.equal(normalizeUserAgent("a\u0000b"), "a b");
  assert.equal(normalizeUserAgent(""), null);
  const hashed = hashClientIp("203.0.113.9");
  assert.match(hashed, /^[0-9a-f]{64}$/);
  assert.ok(!hashed.includes("203.0.113.9"));
  assert.equal(clientIpFromHeaders(new Headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.2" })), "198.51.100.1");
  assert.equal(clientIpFromHeaders(new Headers()), "unknown");
});

test("post-login redirects only allow internal app sections", () => {
  assert.equal(safeNextPath("/editor?project=abc"), "/editor?project=abc");
  assert.equal(safeNextPath("/account"), "/account");
  assert.equal(safeNextPath("/admin"), "/admin");
  assert.equal(safeNextPath("/"), "/");
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "/api/auth/logout", "javascript:alert(1)", "/login", "/editor\u0000", "/unknown", "", null, undefined, "/" + "a".repeat(400)]) {
    assert.equal(safeNextPath(bad as string), "/", String(bad));
  }
});

test("email templates escape user content and carry the action link", () => {
  assert.equal(escapeHtml(`<script>"&'`), "&lt;script&gt;&quot;&amp;&#39;");
  const verify = verificationEmail({ name: "<b>Ali</b>", url: "https://belora.alaya.business/verify-email?token=abc" });
  assert.ok(verify.html.includes("&lt;b&gt;Ali&lt;/b&gt;"));
  assert.ok(!verify.html.includes("<b>Ali</b>"));
  assert.ok(verify.text.includes("https://belora.alaya.business/verify-email?token=abc"));
  assert.ok(verify.html.includes('dir="rtl"'));
  const reset = passwordResetEmail({ url: "https://belora.alaya.business/reset-password?token=xyz" });
  assert.ok(reset.text.includes("reset-password?token=xyz"));
  assert.ok(reset.subject.length > 0);
  assert.ok(!passwordChangedEmail({ name: null }).html.includes("token"));
});

test("email delivery mode never logs links on a public origin", () => {
  assert.equal(emailDeliveryMode({ RESEND_API_KEY: "re_x", EMAIL_FROM: "BELORA <no-reply@alaya.business>" } as unknown as NodeJS.ProcessEnv), "resend");
  assert.equal(emailDeliveryMode({ EMAIL_DELIVERY: "log", APP_ORIGIN: "http://localhost:3000" } as unknown as NodeJS.ProcessEnv), "log");
  assert.equal(emailDeliveryMode({ EMAIL_DELIVERY: "log", APP_ORIGIN: "https://belora.alaya.business" } as unknown as NodeJS.ProcessEnv), "disabled");
  assert.equal(emailDeliveryMode({ RESEND_API_KEY: "re_x" } as unknown as NodeJS.ProcessEnv), "disabled");
  assert.equal(emailDeliveryMode({} as unknown as NodeJS.ProcessEnv), "disabled");
});
