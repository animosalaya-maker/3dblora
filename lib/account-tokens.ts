import { createHash, randomBytes } from "node:crypto";

export type AccountTokenPurpose = "EMAIL_VERIFY" | "PASSWORD_RESET";

/** Verification links stay valid for a day; password-reset links only for 30 minutes. */
export const ACCOUNT_TOKEN_TTL_MS: Record<AccountTokenPurpose, number> = {
  EMAIL_VERIFY: 24 * 60 * 60 * 1000,
  PASSWORD_RESET: 30 * 60 * 1000
};

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** SHA-256 hex digest; only this digest is stored, never the raw token. */
export function hashAccountToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** 256-bit random, URL-safe token plus its storage hash. */
export function generateAccountToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashAccountToken(token) };
}

export function isWellFormedAccountToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

export function accountTokenExpiry(purpose: AccountTokenPurpose, now: Date = new Date()): Date {
  return new Date(now.getTime() + ACCOUNT_TOKEN_TTL_MS[purpose]);
}

export function isAccountTokenUsable(token: { expiresAt: Date; usedAt: Date | null }, now: Date = new Date()): boolean {
  return token.usedAt === null && token.expiresAt.getTime() > now.getTime();
}

/** Builds an absolute link on the canonical origin, e.g. https://belora.example/reset-password?token=… */
export function accountActionUrl(origin: string, path: "/verify-email" | "/reset-password", token: string): string {
  const url = new URL(path, origin);
  url.searchParams.set("token", token);
  return url.toString();
}
