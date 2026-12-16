import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectCan } from "@/lib/project-access";
import { jsonError, NO_STORE, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; invitationId: string }> };

/** Owner cancels a pending invitation; the link stops working immediately. */
export async function DELETE(request: NextRequest, context: Context) {
  const bad = untrustedOrigin(request); if (bad) return bad;
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    if (!(await enforceRateLimit(user.id, "projects")).success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const { id, invitationId } = await context.params;
    const role = await getProjectAccess(user.id, id);
    if (!role) return jsonError("المشروع غير موجود.", 404);
    if (!projectCan(role, "manage")) return jsonError("إدارة الدعوات متاحة لمالك المشروع فقط.", 403);
    if (!/^[0-9a-f-]{36}$/i.test(invitationId)) return jsonError("الدعوة غير موجودة.", 404);
    const result = await db.projectInvitation.updateMany({ where: { id: invitationId, projectId: id, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    if (result.count !== 1) return jsonError("الدعوة غير موجودة أو لم تعد قيد الانتظار.", 404);
    await db.auditEvent.create({ data: { actorId: user.id, action: "project.invitation_revoked", targetType: "project", targetId: id, metadata: { invitationId } } }).catch(() => undefined);
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر إلغاء الدعوة.");
  }
}
