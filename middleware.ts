import { NextRequest, NextResponse } from "next/server";

const SESSION_COOKIE = "belora_session";

/**
 * Fast first gate for signed-in areas: visitors without a session cookie are sent to the
 * login page with a safe return path. Every API still validates the session server-side.
 */
export function middleware(request: NextRequest) {
  if (request.cookies.get(SESSION_COOKIE)?.value) return NextResponse.next();
  const login = new URL("/login", request.url);
  const next = request.nextUrl.pathname + request.nextUrl.search;
  if (next.length <= 300) login.searchParams.set("next", next);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/editor/:path*", "/engineering/:path*", "/account/:path*", "/admin/:path*", "/invite"]
};
