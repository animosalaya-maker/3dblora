import { visibleMessagesWhere } from "@/lib/project-collab";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectCan } from "@/lib/project-access";
import { jsonError, NO_STORE, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; messageId: string }> };
const patchSchema = z.object({ resolved: z.boolean() }).strict();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Marks an element comment resolved / open (reviewers and above). */
export async function PATCH(request: NextRequest, context: Context) {
  const bad = untrustedOrigin(request); if (bad) return bad;
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    if (!(await enforceRateLimit(user.id, "projects")).success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const { id, messageId } = await context.params;
    const role = await getProjectAccess(user.id, id);
    if (!role) return jsonError("المشروع غير موجود.", 404);
    if (!projectCan(role, "review")) return jsonError("صلاحيتك لا تسمح بذلك.", 403);
    if (!UUID.test(messageId)) return jsonError("الرسالة غير موجودة.", 404);
    const parsed = await readJson(request, patchSchema, 200);
    if (!parsed.ok) return parsed.response;
    const result = await db.projectMessage.updateMany({ where: { ...visibleMessagesWhere(id, user.id), id: messageId }, data: { resolvedAt: parsed.data.resolved ? new Date() : null } });
    if (result.count !== 1) return jsonError("الرسالة غير موجودة.", 404);
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر تحديث الرسالة.");
  }
}

/** Authors delete their own messages; the owner can delete any message. */
export async function DELETE(request: NextRequest, context: Context) {
  const bad = untrustedOrigin(request); if (bad) return bad;
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    if (!(await enforceRateLimit(user.id, "projects")).success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const { id, messageId } = await context.params;
    const role = await getProjectAccess(user.id, id);
    if (!role) return jsonError("المشروع غير موجود.", 404);
    if (!UUID.test(messageId)) return jsonError("الرسالة غير موجودة.", 404);
    // The owner moderates team messages; private messages can only be deleted by their author.
    const where = projectCan(role, "manage")
      ? { id: messageId, projectId: id, deletedAt: null, OR: [{ recipientId: null }, { authorId: user.id }] }
      : { id: messageId, projectId: id, deletedAt: null, authorId: user.id };
    const result = await db.projectMessage.updateMany({ where, data: { deletedAt: new Date() } });
    if (result.count !== 1) return jsonError("لا يمكنك حذف هذه الرسالة.", 403);
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر حذف الرسالة.");
  }
}
