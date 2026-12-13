import argon2 from "argon2";
import { db } from "@/lib/db";
import {
  accountActionUrl,
  accountTokenExpiry,
  generateAccountToken,
  hashAccountToken,
  type AccountTokenPurpose
} from "@/lib/account-tokens";
import { passwordResetEmail, verificationEmail } from "@/lib/email-templates";
import { sendEmail } from "@/lib/mailer";

export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1
} as const;

export function hashPassword(password: string) {
  return argon2.hash(password, ARGON2_OPTIONS);
}

let dummyHash: Promise<string> | null = null;
/** A real Argon2id hash of a random secret, used to equalise login timing for unknown accounts. */
export function dummyPasswordHash() {
  dummyHash ??= argon2.hash(`belora-dummy-${Math.random()}-${Date.now()}`, ARGON2_OPTIONS);
  return dummyHash;
}

/** Canonical public origin used in emailed links. Never derived from request headers in production. */
export function publicOrigin(fallback?: string): string | null {
  const configured = process.env.APP_ORIGIN;
  if (configured) {
    try { return new URL(configured).origin; } catch { return null; }
  }
  if (process.env.NODE_ENV === "production") return null;
  return fallback ?? null;
}

/** Creates a fresh single-use token and invalidates any older unused token of the same purpose. */
export async function issueAccountToken(userId: string, purpose: AccountTokenPurpose) {
  const { token, tokenHash } = generateAccountToken();
  const now = new Date();
  await db.$transaction([
    db.accountToken.updateMany({
      where: { userId, purpose, usedAt: null },
      data: { usedAt: now }
    }),
    db.accountToken.create({
      data: { userId, purpose, tokenHash, expiresAt: accountTokenExpiry(purpose, now) }
    })
  ]);
  return token;
}

/**
 * Atomically marks a token as used and returns its owner, or null when the token is
 * unknown, of another purpose, expired or already used.
 */
export async function consumeAccountToken(token: string, purpose: AccountTokenPurpose) {
  const tokenHash = hashAccountToken(token);
  const now = new Date();
  const record = await db.accountToken.findUnique({
    where: { tokenHash },
    select: { id: true, userId: true, purpose: true }
  });
  if (!record || record.purpose !== purpose) return null;
  const claimed = await db.accountToken.updateMany({
    where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now }
  });
  return claimed.count === 1 ? { userId: record.userId } : null;
}

export async function sendVerificationEmail(user: { id: string; email: string; displayName: string | null }, origin: string) {
  const token = await issueAccountToken(user.id, "EMAIL_VERIFY");
  const url = accountActionUrl(origin, "/verify-email", token);
  return sendEmail(user.email, verificationEmail({ name: user.displayName, url }));
}

export async function sendPasswordResetEmail(user: { id: string; email: string; displayName: string | null }, origin: string) {
  const token = await issueAccountToken(user.id, "PASSWORD_RESET");
  const url = accountActionUrl(origin, "/reset-password", token);
  return sendEmail(user.email, passwordResetEmail({ name: user.displayName, url }));
}

export async function recordAudit(actorId: string | null, action: string, targetId: string | null, metadata: Record<string, string | number | boolean | null> = {}, ipHash?: string | null) {
  await db.auditEvent.create({
    data: { actorId, action, targetType: "user", targetId, metadata, ipHash: ipHash ?? null }
  }).catch(() => undefined);
}
