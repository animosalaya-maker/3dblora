import test from "node:test";
import assert from "node:assert/strict";
import { authAccountRateLimitKey } from "../lib/auth-rate-limit-key";

test("account rate-limit keys normalize email casing and whitespace", () => {
  assert.equal(authAccountRateLimitKey("  USER@Example.com "), authAccountRateLimitKey("user@example.com"));
});

test("account rate-limit keys do not expose the email address", () => {
  const key = authAccountRateLimitKey("private.user@example.com");
  assert.match(key, /^account:[a-f0-9]{64}$/);
  assert.equal(key.includes("private.user"), false);
});

test("different accounts receive different rate-limit keys", () => {
  assert.notEqual(authAccountRateLimitKey("one@example.com"), authAccountRateLimitKey("two@example.com"));
});
