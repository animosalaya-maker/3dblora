import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/request-security";
import argon2 from "argon2";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { authAccountRateLimitKey } from "@/lib/auth-rate-limit-key";

export const runtime = "nodejs";

const schema = z.object({
  email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(128)
}).strict();

export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const limit = await enforceRateLimit(`ip:${ip}`, "auth");
    if (!limit.success) return NextResponse.json({ error: "محاولات كثيرة، حاول لاحقاً." }, { status: 429 });

    const rawBody = await request.text();
    if (rawBody.length > 10_000) return NextResponse.json({ error: "حجم الطلب أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(rawBody); } catch { return NextResponse.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 }); }
    const parsed = schema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "بيانات الدخول غير صالحة." }, { status: 400 });

    const accountLimit = await enforceRateLimit(authAccountRateLimitKey(parsed.data.email), "auth");
    if (!accountLimit.success) return NextResponse.json({ error: "محاولات كثيرة لهذا الحساب، حاول لاحقاً." }, { status: 429 });

    const user = await db.user.findUnique({ where: { email: parsed.data.email } });
    const valid = user && !user.disabledAt && typeof user.passwordHash === "string" && await argon2.verify(user.passwordHash, parsed.data.password);
    if (!valid || !user) return NextResponse.json({ error: "البريد الإلكتروني أو كلمة المرور غير صحيحة." }, { status: 401 });

    await createSession(user.id);
    return NextResponse.json({
      user: { id: user.id, email: user.email, displayName: user.displayName, role: user.role }
    }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && (error.message === "RATE_LIMIT_NOT_CONFIGURED" || error.message === "AUTH_SECRET_NOT_CONFIGURED")) {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر تسجيل الدخول حالياً." }, { status: 500 });
  }
}
