import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/request-security";
import { readRequestTextLimited } from "@/lib/request-body";
import argon2 from "argon2";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { dummyPasswordHash, recordAudit } from "@/lib/account-service";
import { sessionMetaFrom } from "@/lib/api-helpers";
import { enforceRateLimit } from "@/lib/rate-limit";
import { authAccountRateLimitKey } from "@/lib/auth-rate-limit-key";
import { startMfaChallenge } from "@/lib/mfa-session";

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

    const rawBody = await readRequestTextLimited(request, 10000);
    if (rawBody === null) return NextResponse.json({ error: "حجم الطلب أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(rawBody); } catch { return NextResponse.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 }); }
    const parsed = schema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "بيانات الدخول غير صالحة." }, { status: 400 });

    const accountLimit = await enforceRateLimit(authAccountRateLimitKey(parsed.data.email), "auth");
    if (!accountLimit.success) return NextResponse.json({ error: "محاولات كثيرة لهذا الحساب، حاول لاحقاً." }, { status: 429 });

    const user = await db.user.findUnique({ where: { email: parsed.data.email } });
    // Always run one Argon2 verification so response time does not reveal whether the account exists.
    const hashToCheck = user && !user.disabledAt && typeof user.passwordHash === "string" ? user.passwordHash : await dummyPasswordHash();
    const matches = await argon2.verify(hashToCheck, parsed.data.password);
    const valid = matches && user && !user.disabledAt && typeof user.passwordHash === "string";
    if (!valid || !user) return NextResponse.json({ error: "البريد الإلكتروني أو كلمة المرور غير صحيحة." }, { status: 401 });

    const meta = sessionMetaFrom(request);
    if (user.mfaEnabledAt) {
      // Password is right; the session is created only after the second step (/api/auth/mfa).
      await startMfaChallenge(user.id);
      return NextResponse.json({ mfaRequired: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
    }
    await createSession(user.id, meta);
    await recordAudit(user.id, "USER_LOGIN", user.id, { method: "password" }, meta.ipHash);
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
