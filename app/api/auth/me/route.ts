import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { effectivePlan, PLANS } from "@/lib/plans";

export const runtime = "nodejs";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ user: null }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const plan = effectivePlan(user);
  return NextResponse.json({ user: { ...user, plan, planLimits: PLANS[plan].limits } }, { headers: { "Cache-Control": "no-store" } });
}
