import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { enforceRateLimit } from "@/lib/rate-limit";
import { hashAccountToken, isAccountTokenUsable, isWellFormedAccountToken } from "@/lib/account-tokens";
import { consumeAccountToken, hashPassword, recordAudit } from "@/lib/account-service";
import { revokeUserSessions } from "@/lib/auth";
import { validateNewPassword } from "@/lib/password-policy";
import { passwordChangedEmail } from "@/lib/email-templates";
import { sendEmail } from "@/lib/mailer";
import { clientIpFromHeaders, hashClientIp } from "@/lib/client-meta";
import { NO_STORE, jsonError, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";

const schema = z.object({ token: z.string().max(100), password: z.string().max(200) }).strict();

/** Sets a new password from a reset link, then signs the account out everywhere. */
export async function POST(request: NextRequest) {
  const blocked = untrustedOrigin(request);
  if (blocked) return blocked;
  try {
    const ip = clientIpFromHeaders(request.headers);
    const limit = await enforceRateLimit(`reset:ip:${ip}`, "auth");
    if (!limit.success) return jsonError("محاولات كثيرة، حاول لاحقاً.", 429);
    const body = await readJson(request, schema, 2_000);
    if (!body.ok) return body.response;
    const invalid = jsonError("رابط إعادة التعيين غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً.", 400, { kind: "invalid_token" });
    if (!isWellFormedAccountToken(body.data.token)) return invalid;

    // Look the token up first so a rejected password does not burn the link.
    const record = await db.accountToken.findUnique({
      where: { tokenHash: hashAccountToken(body.data.token) },
      select: { purpose: true, expiresAt: true, usedAt: true, user: { select: { id: true, email: true, displayName: true, disabledAt: true, emailVerifiedAt: true } } }
    });
    if (!record || record.purpose !== "PASSWORD_RESET" || !isAccountTokenUsable(record) || record.user.disabledAt) return invalid;

    const problem = validateNewPassword(body.data.password, { email: record.user.email, displayName: record.user.displayName });
    if (problem) return jsonError(problem, 400, { kind: "weak_password" });

    const claimed = await consumeAccountToken(body.data.token, "PASSWORD_RESET");
    if (!claimed || claimed.userId !== record.user.id) return invalid;

    const now = new Date();
    await db.user.update({
      where: { id: record.user.id },
      data: {
        passwordHash: await hashPassword(body.data.password),
        passwordChangedAt: now,
        // Following the emailed link proves control of the address.
        emailVerifiedAt: record.user.emailVerifiedAt ?? now
      }
    });
    await revokeUserSessions(record.user.id);
    await recordAudit(record.user.id, "PASSWORD_RESET_COMPLETED", record.user.id, {}, hashClientIp(ip));
    await sendEmail(record.user.email, passwordChangedEmail({ name: record.user.displayName })).catch(() => undefined);
    return NextResponse.json({ reset: true }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر تعيين كلمة المرور حالياً.");
  }
}
