import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasTrustedOrigin } from "@/lib/request-security";
import { readRequestTextLimited } from "@/lib/request-body";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getAdminRoleChangeError, type ManagedRole } from "@/lib/admin-policy";

export const runtime = "nodejs";

const bodySchema = z.object({ role: z.enum(["USER", "ADMIN"]) }).strict();
type Context = { params: Promise<{ id: string }> };

const policyMessages: Record<string, string> = {
  NO_CHANGE: "الدور المحدد هو الدور الحالي بالفعل.",
  SELF_DEMOTION: "لا يمكنك إزالة صلاحية الإدارة من حسابك الحالي.",
  TARGET_NOT_ELIGIBLE: "لا يمكن ترقية حساب معطّل أو غير مؤكّد البريد إلى مسؤول.",
  LAST_ACTIVE_ADMIN: "لا يمكن إزالة صلاحية آخر مسؤول نشط."
};

export async function POST(request: NextRequest, context: Context) {
  if (!hasTrustedOrigin(request)) {
    return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  }

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (actor.role !== "ADMIN") return NextResponse.json({ error: "ليس لديك صلاحية تنفيذ هذا الإجراء." }, { status: 403 });

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "معرّف المستخدم غير صالح." }, { status: 400 });
  }

  let raw: string | null;
  try { raw = await readRequestTextLimited(request, 2_000); }
  catch { return NextResponse.json({ error: "تعذرت قراءة الطلب." }, { status: 400 }); }
  if (raw === null) return NextResponse.json({ error: "حجم الطلب أكبر من الحد المسموح." }, { status: 413 });

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "الدور المطلوب غير صالح." }, { status: 400 });

  try {
    const limit = await enforceRateLimit(`admin-role:${actor.id}`, "admin");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });

    const result = await db.$transaction(async (tx) => {
      const currentActor = await tx.user.findUnique({
        where: { id: actor.id },
        select: { role: true, disabledAt: true }
      });
      if (!currentActor || currentActor.role !== "ADMIN" || currentActor.disabledAt) {
        return { kind: "NOT_AUTHORIZED" as const };
      }

      const target = await tx.user.findUnique({
        where: { id },
        select: { id: true, email: true, role: true, disabledAt: true, emailVerifiedAt: true }
      });
      if (!target) return { kind: "NOT_FOUND" as const };

      const nextRole = parsed.data.role as ManagedRole;
      const activeAdminCount = await tx.user.count({ where: { role: "ADMIN", disabledAt: null } });
      const policyError = getAdminRoleChangeError({
        actorId: actor.id,
        targetId: target.id,
        currentRole: target.role,
        nextRole,
        targetDisabledAt: target.disabledAt,
        targetEmailVerifiedAt: target.emailVerifiedAt,
        activeAdminCount
      });
      if (policyError) return { kind: "POLICY" as const, code: policyError };

      await tx.user.update({ where: { id }, data: { role: nextRole } });
      await tx.auditEvent.create({
        data: {
          actorId: actor.id,
          action: nextRole === "ADMIN" ? "USER_PROMOTED_TO_ADMIN" : "USER_DEMOTED_FROM_ADMIN",
          targetType: "user",
          targetId: id,
          metadata: { email: target.email, previousRole: target.role, nextRole }
        }
      });
      return { kind: "UPDATED" as const, user: { id: target.id, role: nextRole } };
    }, { isolationLevel: "Serializable" });

    if (result.kind === "NOT_AUTHORIZED") return NextResponse.json({ error: "لم تعد تملك صلاحية الإدارة." }, { status: 403 });
    if (result.kind === "NOT_FOUND") return NextResponse.json({ error: "المستخدم غير موجود." }, { status: 404 });
    if (result.kind === "POLICY") return NextResponse.json({ error: policyMessages[result.code] }, { status: 409 });
    return NextResponse.json({ user: result.user, message: "تم تحديث صلاحية الحساب." }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر تحديث صلاحية الحساب." }, { status: 500 });
  }
}
