import { cookies } from "next/headers";
import { createMfaTicket, MFA_TICKET_COOKIE, MFA_TICKET_MINUTES } from "@/lib/mfa";

/** Sets the short-lived cookie that lets /api/auth/mfa finish a sign-in after the password (or Google) step. */
export async function startMfaChallenge(userId: string) {
  const jar = await cookies();
  jar.set(MFA_TICKET_COOKIE, createMfaTicket(userId), {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/auth/mfa",
    maxAge: MFA_TICKET_MINUTES * 60
  });
}

export async function clearMfaChallenge() {
  const jar = await cookies();
  jar.set(MFA_TICKET_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/auth/mfa", maxAge: 0 });
}
