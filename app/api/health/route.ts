import { NextResponse } from "next/server";
import { Redis } from "@upstash/redis";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    return NextResponse.json({ status: "unavailable", reason: "dependencies_not_configured" }, {
      status: 503,
      headers: { "Cache-Control": "no-store" }
    });
  }

  try {
    const redis = new Redis({ url, token });
    await Promise.all([
      db.$queryRaw`SELECT 1`,
      redis.ping()
    ]);
    return NextResponse.json({ status: "ok", database: "reachable", redis: "reachable" }, {
      status: 200,
      headers: { "Cache-Control": "no-store" }
    });
  } catch {
    return NextResponse.json({ status: "unavailable" }, {
      status: 503,
      headers: { "Cache-Control": "no-store" }
    });
  }
}
