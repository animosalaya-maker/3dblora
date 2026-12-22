import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { isSessionActive } from "@/lib/session-policy";

const COOKIE_NAME = "belora_session";
const SESSION_DAYS = 14;
/** lastSeenAt is refreshed at most this often to avoid a write on every request. */
const LAST_SEEN_REFRESH_MS = 5 * 60 * 1000;

export type SessionMeta = { userAgent?: string | null; ipHash?: string | null };

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    expires
  };
}

export async function createSession(userId: string, meta: SessionMeta = {}) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const session = await db.session.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt,
      userAgent: meta.userAgent ?? null,
      ipHash: meta.ipHash ?? null
    },
    select: { id: true }
  });
  const jar = await cookies();
  jar.set(COOKIE_NAME, token, cookieOptions(expiresAt));
  return session.id;
}

/** Returns the active session id and its user, or null. */
export async function getCurrentSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE_NAME)?.value;
  if (!token || token.length > 100) return null;

  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      id: true,
      expiresAt: true,
      revokedAt: true,
      lastSeenAt: true,
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
          role: true,
          disabledAt: true,
          emailVerifiedAt: true,
          plan: true,
          planExpiresAt: true
        }
      }
    }
  });

  if (!session || !isSessionActive({
    expiresAt: session.expiresAt,
    revokedAt: session.revokedAt,
    userDisabledAt: session.user.disabledAt
  })) {
    return null;
  }

  if (Date.now() - session.lastSeenAt.getTime() > LAST_SEEN_REFRESH_MS) {
    await db.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
  }
  return { sessionId: session.id, user: session.user };
}

export async function getCurrentUser() {
  const current = await getCurrentSession();
  return current?.user ?? null;
}

/** Revokes every active session of a user, optionally keeping one (e.g. the current device). */
export async function revokeUserSessions(userId: string, exceptSessionId?: string) {
  const result = await db.session.updateMany({
    where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
    data: { revokedAt: new Date() }
  });
  return result.count;
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.set(COOKIE_NAME, "", cookieOptions(new Date(0)));
}

export async function revokeCurrentSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE_NAME)?.value;
  if (token) {
    await db.session.updateMany({
      where: { tokenHash: hashToken(token), revokedAt: null },
      data: { revokedAt: new Date() }
    });
  }
  await clearSessionCookie();
}
