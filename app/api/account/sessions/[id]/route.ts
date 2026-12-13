import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { clearSessionCookie, getCurrentSession } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { recordAudit } from "@/lib/account-service";
import { NO_STORE, jsonError, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

/** Revokes one of the caller's own sessions. Sessions of other users are never touched. */
export async function DELETE(request: NextRequest, context: Context) {
  const blocked = untrustedOrigin(request);
  if (blocked) return blocked;
  const current = await getCurrentSession();
  if (!current) return jsonError("يلزم تسجيل الدخول.", 401);
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return jsonError("معرّف الجلسة غير صالح.", 400);
  try {
    const limit = await enforceRateLimit(`account:${current.user.id}`, "projects");
    if (!limit.success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const result = await db.session.updateMany({
      where: { id, userId: current.user.id, revokedAt: null },
      data: { revokedAt: new Date() }
    });
    if (result.count === 0) return jsonError("الجلسة غير موجودة.", 404);
    await recordAudit(current.user.id, "SESSION_REVOKED", current.user.id);
    if (id === current.sessionId) await clearSessionCookie();
    return NextResponse.json({ revoked: true, signedOut: id === current.sessionId }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر إنهاء الجلسة.");
  }
}
