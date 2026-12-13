import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { publicOrigin, sendVerificationEmail } from "@/lib/account-service";
import { emailDeliveryMode } from "@/lib/mailer";
import { NO_STORE, jsonError, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const blocked = untrustedOrigin(request);
  if (blocked) return blocked;
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  if (user.emailVerifiedAt) return NextResponse.json({ alreadyVerified: true }, { headers: NO_STORE });
  if (emailDeliveryMode() === "disabled") return jsonError("خدمة إرسال البريد غير مهيأة بعد.", 503, { kind: "email_not_configured" });
  try {
    const limit = await enforceRateLimit(`verify-resend:${user.id}`, "auth");
    if (!limit.success) return jsonError("أرسلنا رسائل كثيرة مؤخراً. انتظر قليلاً ثم حاول مجدداً.", 429);
    const origin = publicOrigin(request.nextUrl.origin);
    if (!origin) return jsonError("عنوان الموقع غير مهيأ.", 503);
    const result = await sendVerificationEmail(user, origin);
    if (!result.delivered) return jsonError("تعذر إرسال رسالة التأكيد حالياً. حاول لاحقاً.", 502);
    return NextResponse.json({ sent: true }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر إرسال رسالة التأكيد حالياً.");
  }
}
