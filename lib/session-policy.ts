export type SessionValidityInput = {
  expiresAt: Date;
  revokedAt: Date | null;
  userDisabledAt: Date | null;
};

/** A session is usable only while unrevoked, unexpired, and owned by an active account. */
export function isSessionActive(session: SessionValidityInput, now: Date = new Date()): boolean {
  return session.revokedAt === null
    && session.expiresAt.getTime() > now.getTime()
    && session.userDisabledAt === null;
}
