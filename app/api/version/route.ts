import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** The running build, so open pages can tell that a newer version has been deployed. */
export function GET() {
  return NextResponse.json({ build: process.env.NEXT_PUBLIC_BUILD_ID ?? "dev" }, { headers: { "Cache-Control": "no-store" } });
}
