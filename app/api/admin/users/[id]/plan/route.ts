import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { PLAN_IDS } from "@/lib/plans";
import { NO_STORE, jsonError, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";

const bodySchema = z.object({
  plan: z.enum(PLAN_IDS),
  /** ISO date; null or missing = no end date. Ignored for FREE. */
  expiresAt: z.string().datetime({ offset: true }).nullable().optional()
}).strict();
type Context = { params: Promise<{ id: string }> };

/** Admin assigns a subscription plan (payment is handled outside the site for now). */
export async function POST(request: NextRequest, context: Context) {
  const blocked = untrustedOrigin(request);
  if (blocked) return blocked;
  const actor = await getCurrentUser();
  if (!actor) return jsonError("يلزم تسجيل الدخول.", 401);
  if (actor.role !== "ADMIN") return jsonError("ليس لديك صلاحية تنفيذ هذا الإجراء.", 403);
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return jsonError("معرّف المستخدم غير صالح.", 400);
  try {
    const limit = await enforceRateLimit(`admin-plan:${actor.id}`, "admin");
    if (!limit.success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const body = await readJson(request, bodySchema, 1_000, "الخطة أو تاريخ الانتهاء غير صالح.");
    if (!body.ok) return body.response;
    const expiresAt = body.data.plan === "FREE" || !body.data.expiresAt ? null : new Date(body.data.expiresAt);
    if (expiresAt && expiresAt.getTime() <= Date.now()) return jsonError("تاريخ الانتهاء يجب أن يكون في المستقبل.", 400);
    const target = await db.user.findUnique({ where: { id }, select: { id: true, email: true, plan: true, planExpiresAt: true } });
    if (!target) return jsonError("المستخدم غير موجود.", 404);
    await db.user.update({ where: { id }, data: { plan: body.data.plan, planExpiresAt: expiresAt } });
    await db.auditEvent.create({ data: { actorId: actor.id, action: "USER_PLAN_CHANGED", targetType: "user", targetId: id, metadata: { email: target.email, previousPlan: target.plan, nextPlan: body.data.plan, expiresAt: expiresAt?.toISOString() ?? null } } });
    return NextResponse.json({ user: { id, plan: body.data.plan, planExpiresAt: expiresAt }, message: "تم تحديث خطة الاشتراك." }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر تحديث خطة الاشتراك.");
  }
}
