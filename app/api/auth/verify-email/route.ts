import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { enforceRateLimit } from "@/lib/rate-limit";
import { isWellFormedAccountToken } from "@/lib/account-tokens";
import { consumeAccountToken, recordAudit } from "@/lib/account-service";
import { clientIpFromHeaders } from "@/lib/client-meta";
import { NO_STORE, jsonError, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";

const schema = z.object({ token: z.string().max(100) }).strict();

/** Confirms an email address from the single-use link sent by email. No session is required. */
export async function POST(request: NextRequest) {
  const blocked = untrustedOrigin(request);
  if (blocked) return blocked;
  try {
    const limit = await enforceRateLimit(`verify:ip:${clientIpFromHeaders(request.headers)}`, "auth");
    if (!limit.success) return jsonError("محاولات كثيرة، حاول لاحقاً.", 429);
    const body = await readJson(request, schema, 2_000);
    if (!body.ok) return body.response;
    const invalid = jsonError("رابط التأكيد غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً من صفحة حسابك.", 400);
    if (!isWellFormedAccountToken(body.data.token)) return invalid;

    const claimed = await consumeAccountToken(body.data.token, "EMAIL_VERIFY");
    if (!claimed) return invalid;
    const user = await db.user.findUnique({ where: { id: claimed.userId }, select: { id: true, disabledAt: true, emailVerifiedAt: true } });
    if (!user || user.disabledAt) return invalid;
    if (!user.emailVerifiedAt) {
      await db.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
      await recordAudit(user.id, "EMAIL_VERIFIED", user.id);
    }
    return NextResponse.json({ verified: true }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر تأكيد البريد الإلكتروني حالياً.");
  }
}
