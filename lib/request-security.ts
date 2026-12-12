import { NextRequest } from "next/server";

/**
 * Cookie-authenticated browser mutations must originate from the configured
 * public app origin. Set APP_ORIGIN to the canonical HTTPS origin in production.
 */
export function hasTrustedOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const received = new URL(origin).origin;
    const configured = process.env.APP_ORIGIN;
    if (process.env.NODE_ENV === "production" && !configured) return false;
    const expected = new URL(configured || request.nextUrl.origin).origin;
    return received === expected;
  } catch {
    return false;
  }
}
