import { test } from "node:test";
import assert from "node:assert/strict";
import { base32Decode, base32Encode, consumeRecoveryCode, createMfaTicket, decryptSecret, encryptSecret, generateRecoveryCodes, hashRecoveryCode, hotp, otpauthUri, readMfaTicket, totp, verifyTotp } from "../lib/mfa";

// RFC 6238 appendix B test secret (ASCII "12345678901234567890").
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

test("base32 round trip", () => {
  const data = Buffer.from([0, 1, 2, 250, 255, 17, 99]);
  assert.deepEqual(base32Decode(base32Encode(data)), data);
});

test("HOTP matches RFC 4226 vectors", () => {
  const expected = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"];
  expected.forEach((code, counter) => assert.equal(hotp(RFC_SECRET, counter), code));
});

test("TOTP matches RFC 6238 SHA1 vectors (6 digits)", () => {
  assert.equal(totp(RFC_SECRET, 59_000), "287082");
  assert.equal(totp(RFC_SECRET, 1111111109_000), "081804");
  assert.equal(totp(RFC_SECRET, 1234567890_000), "005924");
});

test("verifyTotp accepts ±1 step, refuses reuse and wrong codes", () => {
  const now = 1_800_000_000_000;
  const step = Math.floor(now / 30000);
  assert.equal(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step), null, now), step);
  assert.equal(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step - 1), null, now), step - 1);
  assert.equal(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step + 2), null, now), null);
  assert.equal(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step), step, now), null);
  assert.equal(verifyTotp(RFC_SECRET, "12345", null, now), null);
});

test("secrets are encrypted and authenticated", () => {
  const stored = encryptSecret("JBSWY3DPEHPK3PXP");
  assert.notEqual(stored.includes("JBSWY3DPEHPK3PXP"), true);
  assert.equal(decryptSecret(stored), "JBSWY3DPEHPK3PXP");
  const parts = stored.split(".");
  // flip the first character: every bit of it is significant (the last base64 character may only carry padding bits)
  parts[3] = (parts[3][0] === "A" ? "B" : "A") + parts[3].slice(1);
  assert.throws(() => decryptSecret(parts.join(".")));
});

test("recovery codes are single use", () => {
  const codes = generateRecoveryCodes();
  assert.equal(new Set(codes).size, 10);
  const hashes = codes.map(hashRecoveryCode);
  const left = consumeRecoveryCode(hashes, codes[3].toUpperCase().replace(/-/g, " "));
  assert.ok(left);
  assert.equal(left.length, 9);
  assert.equal(consumeRecoveryCode(left, codes[3]), null);
  assert.equal(consumeRecoveryCode(hashes, "aaaa-bbbb-cccc"), null);
});

test("MFA tickets are signed and expire", () => {
  const ticket = createMfaTicket("user-1", 1000);
  assert.equal(readMfaTicket(ticket, 2000), "user-1");
  assert.equal(readMfaTicket(ticket, 1000 + 6 * 60_000), null);
  assert.equal(readMfaTicket(ticket.replace("user-1", "user-2"), 2000), null);
});

test("otpauth link names the issuer and account", () => {
  const uri = otpauthUri("ABC", "a@b.co");
  assert.match(uri, /^otpauth:\/\/totp\/BLORA%20CAD%3Aa%40b\.co\?secret=ABC&issuer=BLORA%20CAD/);
});
