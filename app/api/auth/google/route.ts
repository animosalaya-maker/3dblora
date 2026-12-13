import { randomBytes, createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/api/auth/google",
  maxAge: 600
};

export async function GET(request: NextRequest) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const configuredOrigin = process.env.APP_ORIGIN;
  if (process.env.NODE_ENV === "production" && !configuredOrigin) {
    return NextResponse.json({ error: "GOOGLE_SIGN_IN_NOT_CONFIGURED" }, { status: 503 });
  }

  let origin: URL;
  try {
    const parsedOrigin = new URL(configuredOrigin || request.nextUrl.origin);
    if (
      !["https:", "http:"].includes(parsedOrigin.protocol) ||
      parsedOrigin.username ||
      parsedOrigin.password ||
      (process.env.NODE_ENV === "production" && parsedOrigin.protocol !== "https:")
    ) throw new Error("INVALID_APP_ORIGIN");
    origin = new URL(parsedOrigin.origin);
  } catch {
    return NextResponse.json({ error: "GOOGLE_SIGN_IN_NOT_CONFIGURED" }, { status: 503 });
  }

  if (!clientId) return NextResponse.redirect(new URL("/login?error=google_not_configured", origin));

  const state = randomBytes(32).toString("base64url");
  const nonce = randomBytes(32).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const callbackUrl = new URL("/api/auth/google/callback", origin);
  const authorizationUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorizationUrl.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl.toString(),
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account"
  }).toString();

  const response = NextResponse.redirect(authorizationUrl);
  response.cookies.set("belora_google_state", state, COOKIE_OPTIONS);
  response.cookies.set("belora_google_nonce", nonce, COOKIE_OPTIONS);
  response.cookies.set("belora_google_verifier", verifier, COOKIE_OPTIONS);
  return response;
}
