import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/request-security";
import { readRequestTextLimited } from "@/lib/request-body";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { hashPassword, publicOrigin, recordAudit, sendVerificationEmail } from "@/lib/account-service";
import { sessionMetaFrom } from "@/lib/api-helpers";
import { validateNewPassword } from "@/lib/password-policy";
import { enforceRateLimit } from "@/lib/rate-limit";
import { authAccountRateLimitKey } from "@/lib/auth-rate-limit-key";

export const runtime = "nodejs";

const schema = z.object({
  email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()),
  password: z.string().min(12).max(128),
  displayName: z.string().trim().min(2).max(80).optional()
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
    if (!parsed.success) return NextResponse.json({ error: "بيانات التسجيل غير صالحة. كلمة المرور يجب أن تكون 12 حرفاً على الأقل." }, { status: 400 });

    const accountLimit = await enforceRateLimit(authAccountRateLimitKey(parsed.data.email), "auth");
    if (!accountLimit.success) return NextResponse.json({ error: "محاولات كثيرة لهذا الحساب، حاول لاحقاً." }, { status: 429 });

    const existing = await db.user.findUnique({ where: { email: parsed.data.email }, select: { id: true } });
    if (existing) return NextResponse.json({ error: "تعذر إنشاء الحساب بهذه البيانات." }, { status: 409 });

    const passwordProblem = validateNewPassword(parsed.data.password, { email: parsed.data.email, displayName: parsed.data.displayName });
    if (passwordProblem) return NextResponse.json({ error: passwordProblem }, { status: 400 });

    const passwordHash = await hashPassword(parsed.data.password);
    const user = await db.user.create({
      data: { email: parsed.data.email, passwordHash, displayName: parsed.data.displayName, passwordChangedAt: new Date() },
      select: { id: true, email: true, displayName: true }
    });
    const meta = sessionMetaFrom(request);
    await createSession(user.id, meta);
    await recordAudit(user.id, "USER_REGISTERED", user.id, {}, meta.ipHash);

    // Best effort: the account works immediately; verification can be re-sent from the account page.
    let verificationEmailSent = false;
    const origin = publicOrigin(request.nextUrl.origin);
    if (origin) {
      try { verificationEmailSent = (await sendVerificationEmail(user, origin)).delivered; } catch { verificationEmailSent = false; }
    }
    return NextResponse.json({ user, verificationEmailSent }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "تعذر إنشاء الحساب بهذه البيانات." }, { status: 409 });
    }
    if (error instanceof Error && (error.message === "RATE_LIMIT_NOT_CONFIGURED" || error.message === "AUTH_SECRET_NOT_CONFIGURED")) {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر إكمال التسجيل حالياً." }, { status: 500 });
  }
}
