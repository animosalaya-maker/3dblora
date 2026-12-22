import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

/** Two-step sign-in (TOTP, RFC 6238) helpers. Secrets are stored encrypted with a key derived from AUTH_SECRET. */

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const TOTP_PERIOD = 30;
export const TOTP_DIGITS = 6;
export const RECOVERY_CODE_COUNT = 10;
export const MFA_TICKET_MINUTES = 5;
export const MFA_ISSUER = "BLORA CAD";

export function base32Encode(buffer: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buffer) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0, value = 0; const out: number[] = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index < 0) throw new Error("INVALID_BASE32");
    value = (value << 5) | index; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

/** HOTP (RFC 4226) for one counter value. */
export function hotp(secret: string, counter: number): string {
  const key = base32Decode(secret);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", key).update(message).digest();
  const offset = digest[digest.length - 1] & 15;
  const code = (digest.readUInt32BE(offset) & 0x7fffffff) % 10 ** TOTP_DIGITS;
  return String(code).padStart(TOTP_DIGITS, "0");
}

export function totpStep(now = Date.now()): number {
  return Math.floor(now / 1000 / TOTP_PERIOD);
}

export function totp(secret: string, now = Date.now()): string {
  return hotp(secret, totpStep(now));
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Checks a code against the current step and one step either side (clock drift).
 * Returns the matched step, or null. Steps at or before lastStep are refused so a code cannot be used twice.
 */
export function verifyTotp(secret: string, code: string, lastStep: number | null, now = Date.now()): number | null {
  const digits = code.replace(/\s/g, "");
  if (!new RegExp(`^\\d{${TOTP_DIGITS}}$`).test(digits)) return null;
  const current = totpStep(now);
  for (const step of [current - 1, current, current + 1]) {
    if (lastStep !== null && step <= lastStep) continue;
    if (safeEqual(hotp(secret, step), digits)) return step;
  }
  return null;
}

export function otpauthUri(secret: string, accountName: string): string {
  const label = encodeURIComponent(`${MFA_ISSUER}:${accountName}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(MFA_ISSUER)}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_PERIOD}`;
}

function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    if (process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET_NOT_CONFIGURED");
    return "belora-development-mfa-key-do-not-use";
  }
  return secret;
}

function encryptionKey(): Buffer {
  return Buffer.from(hkdfSync("sha256", authSecret(), "blora-mfa", "totp-secret-v1", 32));
}

/** AES-256-GCM; output is "v1.<iv>.<tag>.<data>" in base64url. */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function decryptSecret(stored: string): string {
  const [version, iv, tag, data] = stored.split(".");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("INVALID_MFA_SECRET");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

/** Recovery codes look like "abcd-efgh-jkmn"; only their hashes are stored. */
export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: count }, () => {
    const bytes = randomBytes(12);
    const chars = [...bytes].map(byte => alphabet[byte % alphabet.length]).join("");
    return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
  });
}

export function normalizeRecoveryCode(code: string): string {
  return code.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function hashRecoveryCode(code: string): string {
  return createHash("sha256").update("blora-recovery:" + normalizeRecoveryCode(code)).digest("hex");
}

/** Returns the hashes left after using `code`, or null if it does not match any. */
export function consumeRecoveryCode(hashes: string[], code: string): string[] | null {
  if (normalizeRecoveryCode(code).length !== 12) return null;
  const hash = hashRecoveryCode(code);
  const index = hashes.findIndex(item => safeEqual(item, hash));
  return index < 0 ? null : hashes.filter((_, i) => i !== index);
}

/** A short-lived signed ticket that proves the password step passed: "<userId>.<expiresMs>.<sig>". */
export function createMfaTicket(userId: string, now = Date.now()): string {
  const expires = now + MFA_TICKET_MINUTES * 60_000;
  const body = `${userId}.${expires}`;
  return `${body}.${createHmac("sha256", authSecret()).update("mfa-ticket:" + body).digest("base64url")}`;
}

export function readMfaTicket(ticket: string | undefined, now = Date.now()): string | null {
  if (!ticket || ticket.length > 200) return null;
  const parts = ticket.split(".");
  if (parts.length !== 3) return null;
  const [userId, expires, signature] = parts;
  const expected = createHmac("sha256", authSecret()).update(`mfa-ticket:${userId}.${expires}`).digest("base64url");
  if (!safeEqual(signature, expected)) return null;
  if (!/^\d+$/.test(expires) || Number(expires) < now) return null;
  return userId;
}

export const MFA_TICKET_COOKIE = "belora_mfa";
