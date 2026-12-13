import { NextRequest, NextResponse } from "next/server";
import { getCurrentSession, revokeUserSessions } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { recordAudit } from "@/lib/account-service";
import { NO_STORE, jsonError, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";

/** Signs out every other device and keeps the current session. */
export async function DELETE(request: NextRequest) {
  const blocked = untrustedOrigin(request);
  if (blocked) return blocked;
  const current = await getCurrentSession();
  if (!current) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    const limit = await enforceRateLimit(`account:${current.user.id}`, "projects");
    if (!limit.success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const revoked = await revokeUserSessions(current.user.id, current.sessionId);
    await recordAudit(current.user.id, "SESSIONS_REVOKED_OTHERS", current.user.id, { count: revoked });
    return NextResponse.json({ revoked, message: revoked ? `تم تسجيل الخروج من ${revoked} جهاز آخر.` : "لا توجد أجهزة أخرى مسجّلة." }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر تسجيل الخروج من الأجهزة الأخرى.");
  }
}
