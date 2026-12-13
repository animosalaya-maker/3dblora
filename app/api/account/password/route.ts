import { NextRequest, NextResponse } from "next/server";
import argon2 from "argon2";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentSession, revokeUserSessions } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { validateNewPassword } from "@/lib/password-policy";
import { hashPassword, recordAudit } from "@/lib/account-service";
import { passwordChangedEmail } from "@/lib/email-templates";
import { sendEmail } from "@/lib/mailer";
import { NO_STORE, jsonError, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";

const schema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().max(200)
}).strict();

/** Changes the password after re-checking the current one; other devices are signed out. */
export async function POST(request: NextRequest) {
  const blocked = untrustedOrigin(request);
  if (blocked) return blocked;
  const current = await getCurrentSession();
  if (!current) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    const limit = await enforceRateLimit(`password-change:${current.user.id}`, "auth");
    if (!limit.success) return jsonError("محاولات كثيرة، حاول لاحقاً.", 429);
    const body = await readJson(request, schema, 2_000, "أدخل كلمة المرور الحالية والجديدة.");
    if (!body.ok) return body.response;

    const user = await db.user.findUnique({
      where: { id: current.user.id },
      select: { id: true, email: true, displayName: true, passwordHash: true }
    });
    if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
    if (!user.passwordHash) {
      return jsonError("حسابك مرتبط بـ Google بدون كلمة مرور. استخدم «نسيت كلمة المرور» لإضافة كلمة مرور عبر بريدك.", 409, { kind: "no_password" });
    }
    if (!(await argon2.verify(user.passwordHash, body.data.currentPassword))) {
      return jsonError("كلمة المرور الحالية غير صحيحة.", 400, { kind: "wrong_password" });
    }
    const problem = validateNewPassword(body.data.newPassword, { email: user.email, displayName: user.displayName });
    if (problem) return jsonError(problem, 400, { kind: "weak_password" });
    if (await argon2.verify(user.passwordHash, body.data.newPassword)) {
      return jsonError("كلمة المرور الجديدة يجب أن تختلف عن الحالية.", 400, { kind: "same_password" });
    }

    await db.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(body.data.newPassword), passwordChangedAt: new Date() }
    });
    const signedOut = await revokeUserSessions(user.id, current.sessionId);
    await recordAudit(user.id, "PASSWORD_CHANGED", user.id, { otherSessionsRevoked: signedOut });
    await sendEmail(user.email, passwordChangedEmail({ name: user.displayName })).catch(() => undefined);
    return NextResponse.json({ changed: true, otherSessionsRevoked: signedOut, message: "تم تغيير كلمة المرور وتسجيل الخروج من الأجهزة الأخرى." }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر تغيير كلمة المرور حالياً.");
  }
}
