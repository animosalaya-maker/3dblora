import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { enforceRateLimit } from "@/lib/rate-limit";
import { authAccountRateLimitKey } from "@/lib/auth-rate-limit-key";
import { publicOrigin, recordAudit, sendPasswordResetEmail } from "@/lib/account-service";
import { emailDeliveryMode } from "@/lib/mailer";
import { clientIpFromHeaders, hashClientIp } from "@/lib/client-meta";
import { NO_STORE, jsonError, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";

const schema = z.object({
  email: z.string().trim().email().max(254).transform((v) => v.toLowerCase())
}).strict();

const GENERIC = "إذا كان هذا البريد مسجلاً لدينا فستصلك رسالة تحتوي على رابط لإعادة تعيين كلمة المرور خلال دقائق.";

/** Always answers with the same message so it cannot be used to discover registered emails. */
export async function POST(request: NextRequest) {
  const blocked = untrustedOrigin(request);
  if (blocked) return blocked;
  if (emailDeliveryMode() === "disabled") return jsonError("خدمة إرسال البريد غير مهيأة بعد. تواصل مع الدعم.", 503, { kind: "email_not_configured" });
  try {
    const ip = clientIpFromHeaders(request.headers);
    const limit = await enforceRateLimit(`forgot:ip:${ip}`, "auth");
    if (!limit.success) return jsonError("محاولات كثيرة، حاول لاحقاً.", 429);
    const body = await readJson(request, schema, 2_000, "أدخل بريداً إلكترونياً صالحاً.");
    if (!body.ok) return body.response;
    const accountLimit = await enforceRateLimit(`forgot:${authAccountRateLimitKey(body.data.email)}`, "auth");
    if (!accountLimit.success) return NextResponse.json({ message: GENERIC }, { headers: NO_STORE });

    const user = await db.user.findUnique({
      where: { email: body.data.email },
      select: { id: true, email: true, displayName: true, disabledAt: true }
    });
    const origin = publicOrigin(request.nextUrl.origin);
    if (user && !user.disabledAt && origin) {
      await sendPasswordResetEmail(user, origin).catch(() => undefined);
      await recordAudit(null, "PASSWORD_RESET_REQUESTED", user.id, {}, hashClientIp(ip));
    }
    return NextResponse.json({ message: GENERIC }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر معالجة الطلب حالياً.");
  }
}
