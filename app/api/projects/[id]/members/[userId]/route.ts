import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectCan, PROJECT_MEMBER_ROLES } from "@/lib/project-access";
import { jsonError, NO_STORE, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; userId: string }> };
const roleSchema = z.object({ role: z.enum(PROJECT_MEMBER_ROLES as unknown as ["EDITOR", "REVIEWER", "VIEWER"]) }).strict();

/** Owner changes a member's role. */
export async function PATCH(request: NextRequest, context: Context) {
  const bad = untrustedOrigin(request); if (bad) return bad;
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    if (!(await enforceRateLimit(user.id, "projects")).success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const { id, userId } = await context.params;
    const role = await getProjectAccess(user.id, id);
    if (!role) return jsonError("المشروع غير موجود.", 404);
    if (!projectCan(role, "manage")) return jsonError("إدارة الأعضاء متاحة لمالك المشروع فقط.", 403);
    const body = await readJson(request, roleSchema, 1000, "الصلاحية غير صالحة.");
    if (!body.ok) return body.response;
    const updated = await db.$transaction(async (tx) => {
      const result = await tx.projectMember.updateMany({ where: { projectId: id, userId }, data: { role: body.data.role } });
      if (result.count !== 1) return false;
      await tx.auditEvent.create({ data: { actorId: user.id, action: "project.member_role_changed", targetType: "project", targetId: id, metadata: { userId, role: body.data.role } } });
      return true;
    });
    if (!updated) return jsonError("العضو غير موجود في هذا المشروع.", 404);
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر تعديل صلاحية العضو.");
  }
}

/** Owner removes a member, or a member leaves the project. The owner cannot be removed. */
export async function DELETE(request: NextRequest, context: Context) {
  const bad = untrustedOrigin(request); if (bad) return bad;
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    if (!(await enforceRateLimit(user.id, "projects")).success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const { id, userId } = await context.params;
    const role = await getProjectAccess(user.id, id);
    if (!role) return jsonError("المشروع غير موجود.", 404);
    const leaving = userId === user.id;
    if (!leaving && !projectCan(role, "manage")) return jsonError("إدارة الأعضاء متاحة لمالك المشروع فقط.", 403);
    if (leaving && role === "OWNER") return jsonError("لا يمكن لمالك المشروع مغادرته.", 400);
    const removed = await db.$transaction(async (tx) => {
      const result = await tx.projectMember.deleteMany({ where: { projectId: id, userId } });
      if (result.count !== 1) return false;
      await tx.auditEvent.create({ data: { actorId: user.id, action: leaving ? "project.member_left" : "project.member_removed", targetType: "project", targetId: id, metadata: { userId } } });
      return true;
    });
    if (!removed) return jsonError("العضو غير موجود في هذا المشروع.", 404);
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر إزالة العضو.");
  }
}
