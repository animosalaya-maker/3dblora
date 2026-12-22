import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { startMfaChallenge } from "@/lib/mfa-session";
import { recordAudit } from "@/lib/account-service";
import { sessionMetaFrom } from "@/lib/api-helpers";
import { verifyGoogleIdToken } from "@/lib/google-oauth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { authAccountRateLimitKey } from "@/lib/auth-rate-limit-key";

export const runtime = "nodejs";

const COOKIE_PATH = "/api/auth/google";

function clearOAuthCookies(response: NextResponse) {
  for (const name of ["belora_google_state", "belora_google_nonce", "belora_google_verifier"]) {
    response.cookies.set(name, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: COOKIE_PATH,
      expires: new Date(0)
    });
  }
  return response;
}

function loginError(origin: string, code: string) {
  return clearOAuthCookies(NextResponse.redirect(new URL(`/login?error=${code}`, origin)));
}

function resolveAppOrigin(request: NextRequest): string | null {
  if (!process.env.APP_ORIGIN && process.env.NODE_ENV === "production") return null;
  try {
    const parsed = new URL(process.env.APP_ORIGIN || request.nextUrl.origin);
    if (!["https:", "http:"].includes(parsed.protocol) || parsed.username || parsed.password) return null;
    if (process.env.NODE_ENV === "production" && parsed.protocol !== "https:") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const origin = resolveAppOrigin(request);
  if (!origin) return new NextResponse("Google sign-in is not configured.", { status: 503 });
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const state = request.nextUrl.searchParams.get("state");
  const code = request.nextUrl.searchParams.get("code");
  const providerError = request.nextUrl.searchParams.get("error");

  if (providerError || !state || !code) return loginError(origin, "google_cancelled");
  if (!clientId || !clientSecret || (process.env.NODE_ENV === "production" && !process.env.APP_ORIGIN)) {
    return loginError(origin, "google_not_configured");
  }

  const expectedState = request.cookies.get("belora_google_state")?.value;
  const nonce = request.cookies.get("belora_google_nonce")?.value;
  const verifier = request.cookies.get("belora_google_verifier")?.value;
  if (!expectedState || state !== expectedState || !nonce || !verifier) {
    return loginError(origin, "google_session_expired");
  }

  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const limit = await enforceRateLimit(`ip:${ip}`, "auth");
    if (!limit.success) return loginError(origin, "google_try_later");

    const callbackUrl = new URL("/api/auth/google/callback", origin).toString();
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: callbackUrl,
        grant_type: "authorization_code",
        code_verifier: verifier
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000)
    });
    if (!tokenResponse.ok) return loginError(origin, "google_failed");
    const tokenData = await tokenResponse.json() as { id_token?: string };
    if (!tokenData.id_token) return loginError(origin, "google_failed");

    const identity = await verifyGoogleIdToken(tokenData.id_token, nonce, clientId);
    const accountLimit = await enforceRateLimit(authAccountRateLimitKey(identity.email), "auth");
    if (!accountLimit.success) return loginError(origin, "google_try_later");

    let user = await db.user.findUnique({ where: { googleSubject: identity.subject } });
    if (!user) {
      const existingEmail = await db.user.findUnique({
        where: { email: identity.email },
        select: { id: true }
      });
      if (existingEmail) return loginError(origin, "google_email_exists");

      try {
        user = await db.user.create({
          data: {
            email: identity.email,
            googleSubject: identity.subject,
            displayName: identity.displayName,
            emailVerifiedAt: new Date()
          }
        });
      } catch (error) {
        if (!(typeof error === "object" && error !== null && "code" in error && error.code === "P2002")) throw error;
        user = await db.user.findUnique({ where: { googleSubject: identity.subject } });
      }
    }

    if (!user || user.disabledAt) return loginError(origin, "google_account_unavailable");
    if (!user.emailVerifiedAt) {
      await db.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
    }
    const meta = sessionMetaFrom(request);
    if (user.mfaEnabledAt) {
      await startMfaChallenge(user.id);
      return clearOAuthCookies(NextResponse.redirect(new URL("/login?mfa=1", origin)));
    }
    await createSession(user.id, meta);
    await recordAudit(user.id, "USER_LOGIN", user.id, { method: "google" }, meta.ipHash);
    return clearOAuthCookies(NextResponse.redirect(new URL("/", origin)));
  } catch {
    return loginError(origin, "google_failed");
  }
}
