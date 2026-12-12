import { NextResponse } from "next/server";
import { revokeCurrentSession } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST() {
  await revokeCurrentSession();
  return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
}
