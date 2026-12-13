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

test("different secrets produce unlinkable account rate-limit keys", () => {
  const previous = process.env.AUTH_SECRET;
  try {
    process.env.AUTH_SECRET = "test-secret-one";
    const first = authAccountRateLimitKey("user@example.com");
    process.env.AUTH_SECRET = "test-secret-two";
    const second = authAccountRateLimitKey("user@example.com");
    assert.notEqual(first, second);
  } finally {
    if (previous === undefined) Reflect.deleteProperty(process.env, "AUTH_SECRET");
    else process.env.AUTH_SECRET = previous;
  }
});

test("production requires an explicit AUTH_SECRET", () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousSecret = process.env.AUTH_SECRET;
  try {
    Reflect.set(process.env, "NODE_ENV", "production");
    delete process.env.AUTH_SECRET;
    assert.throws(() => authAccountRateLimitKey("user@example.com"), /AUTH_SECRET_NOT_CONFIGURED/);
  } finally {
    if (previousNodeEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", previousNodeEnv);
    if (previousSecret === undefined) Reflect.deleteProperty(process.env, "AUTH_SECRET");
    else Reflect.set(process.env, "AUTH_SECRET", previousSecret);
  }
});

test("different accounts receive different rate-limit keys", () => {
  assert.notEqual(authAccountRateLimitKey("one@example.com"), authAccountRateLimitKey("two@example.com"));
});
