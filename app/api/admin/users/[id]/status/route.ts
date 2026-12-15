import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasTrustedOrigin } from "@/lib/request-security";
import { readRequestTextLimited } from "@/lib/request-body";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const bodySchema = z.object({ enabled: z.boolean() }).strict();
type Context = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: Context) {
  if (!hasTrustedOrigin(request)) {
    return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  }

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (actor.role !== "ADMIN") {
    return NextResponse.json({ error: "ليس لديك صلاحية تنفيذ هذا الإجراء." }, { status: 403 });
  }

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
  if (!parsed.success) {
    return NextResponse.json({ error: "حالة الحساب المطلوبة غير صالحة." }, { status: 400 });
  }
  if (id === actor.id && !parsed.data.enabled) {
    return NextResponse.json({ error: "لا يمكنك تعطيل حسابك الإداري الحالي." }, { status: 409 });
  }

  try {
    const limit = await enforceRateLimit(`admin:${actor.id}`, "admin");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });

    const result = await db.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id },
        select: { id: true, email: true, role: true, disabledAt: true }
      });
      if (!target) return null;

      if (!parsed.data.enabled && target.role === "ADMIN") {
        const activeAdmins = await tx.user.count({ where: { role: "ADMIN", disabledAt: null } });
        if (activeAdmins <= 1) throw new Error("LAST_ACTIVE_ADMIN");
      }

      const disabledAt = parsed.data.enabled ? null : (target.disabledAt ?? new Date());
      await tx.user.update({
        where: { id },
        data: { disabledAt }
      });
      if (!parsed.data.enabled) {
        await tx.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() }
        });
      }
      await tx.auditEvent.create({
        data: {
          actorId: actor.id,
          action: parsed.data.enabled ? "USER_ENABLED" : "USER_DISABLED",
          targetType: "user",
          targetId: id,
          metadata: { email: target.email }
        }
      });
      return { id: target.id, email: target.email, disabledAt };
    });

    if (!result) return NextResponse.json({ error: "المستخدم غير موجود." }, { status: 404 });
    return NextResponse.json({
      user: result,
      message: parsed.data.enabled ? "تم تفعيل الحساب." : "تم تعطيل الحساب وإنهاء جلساته."
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    if (error instanceof Error && error.message === "LAST_ACTIVE_ADMIN") {
      return NextResponse.json({ error: "لا يمكن تعطيل آخر حساب إداري نشط." }, { status: 409 });
    }
    return NextResponse.json({ error: "تعذر تحديث حالة الحساب." }, { status: 500 });
  }
}
