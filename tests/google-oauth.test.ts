import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { verifyGoogleIdToken } from "../lib/google-oauth";

const clientId = "belora-test-client.apps.googleusercontent.com";
const nonce = "test-oauth-nonce";
const now = Math.floor(Date.now() / 1000);
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "belora-test-key", alg: "RS256", use: "sig" };

function base64url(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function makeToken(overrides: Record<string, unknown> = {}) {
  const header = base64url({ alg: "RS256", typ: "JWT", kid: "belora-test-key" });
  const payload = base64url({
    iss: "https://accounts.google.com",
    aud: clientId,
    exp: now + 300,
    iat: now,
    nonce,
    sub: "google-subject-123",
    email: "person@example.com",
    email_verified: true,
    name: "Belora Tester",
    ...overrides
  });
  const input = `${header}.${payload}`;
  const signature = sign("RSA-SHA256", Buffer.from(input), privateKey).toString("base64url");
  return `${input}.${signature}`;
}

async function withGoogleKeys<T>(run: () => Promise<T>) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({ keys: [jwk] }), {
    status: 200,
    headers: { "Content-Type": "application/json" }
  })) as typeof fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("accepts a signed, verified Google identity token for this client and nonce", async () => {
  await withGoogleKeys(async () => {
    const identity = await verifyGoogleIdToken(makeToken(), nonce, clientId);
    assert.deepEqual(identity, {
      subject: "google-subject-123",
      email: "person@example.com",
      displayName: "Belora Tester"
    });
  });
});

test("rejects a token signed with a different OAuth nonce", async () => {
  await withGoogleKeys(async () => {
    await assert.rejects(() => verifyGoogleIdToken(makeToken(), "another-nonce", clientId), /GOOGLE_TOKEN_INVALID/);
  });
});

test("rejects a token issued for a different OAuth client", async () => {
  await withGoogleKeys(async () => {
    await assert.rejects(() => verifyGoogleIdToken(makeToken(), nonce, "another-client"), /GOOGLE_TOKEN_INVALID/);
  });
});

test("rejects an expired Google identity token", async () => {
  await withGoogleKeys(async () => {
    await assert.rejects(() => verifyGoogleIdToken(makeToken({ exp: now - 1 }), nonce, clientId), /GOOGLE_TOKEN_INVALID/);
  });
});

test("rejects an unverified Google email", async () => {
  await withGoogleKeys(async () => {
    await assert.rejects(() => verifyGoogleIdToken(makeToken({ email_verified: false }), nonce, clientId), /GOOGLE_TOKEN_INVALID/);
  });
});

test("requires the authorized party to match when the audience has multiple clients", async () => {
  await withGoogleKeys(async () => {
    await assert.rejects(() => verifyGoogleIdToken(
      makeToken({ aud: [clientId, "another-client"] }),
      nonce,
      clientId
    ), /GOOGLE_TOKEN_INVALID/);
  });
});

test("accepts a multiple-audience token only when its authorized party matches", async () => {
  await withGoogleKeys(async () => {
    const identity = await verifyGoogleIdToken(
      makeToken({ aud: [clientId, "another-client"], azp: clientId }),
      nonce,
      clientId
    );
    assert.equal(identity.subject, "google-subject-123");
  });
});


test("rejects a mismatched authorized party claim even with a single audience", async () => {
  await withGoogleKeys(async () => {
    await assert.rejects(
      () => verifyGoogleIdToken(makeToken({ azp: "another-client" }), nonce, clientId),
      /GOOGLE_TOKEN_INVALID/
    );
  });
});

test("rejects a token with a modified signature", async () => {
  await withGoogleKeys(async () => {
    const token = makeToken();
    const [header, payload, signature] = token.split(".");
    const replacement = signature.startsWith("A") ? "B" : "A";
    await assert.rejects(
      () => verifyGoogleIdToken(`${header}.${payload}.${replacement}${signature.slice(1)}`, nonce, clientId),
      /GOOGLE_TOKEN_INVALID/
    );
  });
});
