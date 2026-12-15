import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasTrustedOrigin } from "@/lib/request-security";
import { readRequestTextLimited } from "@/lib/request-body";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
const bodySchema = z.object({ status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]) }).strict();
type Context = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: Context) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (actor.role !== "ADMIN") return NextResponse.json({ error: "ليس لديك صلاحية تنفيذ هذا الإجراء." }, { status: 403 });

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "معرّف المشروع غير صالح." }, { status: 400 });
  let raw: string | null;
  try { raw = await readRequestTextLimited(request, 2_000); }
  catch { return NextResponse.json({ error: "تعذرت قراءة الطلب." }, { status: 400 }); }
  if (raw === null) return NextResponse.json({ error: "حجم الطلب أكبر من الحد المسموح." }, { status: 413 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 }); }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "حالة المشروع غير صالحة." }, { status: 400 });

  try {
    const limit = await enforceRateLimit(`admin-project:${actor.id}`, "admin");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    const result = await db.$transaction(async (tx) => {
      const currentActor = await tx.user.findUnique({ where: { id: actor.id }, select: { role: true, disabledAt: true } });
      if (!currentActor || currentActor.role !== "ADMIN" || currentActor.disabledAt) return { kind: "NOT_AUTHORIZED" as const };
      const project = await tx.project.findUnique({ where: { id }, select: { id: true, name: true, status: true, ownerId: true } });
      if (!project) return { kind: "NOT_FOUND" as const };
      if (project.status === parsed.data.status) return { kind: "UNCHANGED" as const, project };
      const updated = await tx.project.update({ where: { id }, data: { status: parsed.data.status }, select: { id: true, name: true, status: true, ownerId: true } });
      await tx.auditEvent.create({
        data: {
          actorId: actor.id, action: "ADMIN_PROJECT_STATUS_CHANGED", targetType: "project", targetId: id,
          metadata: { name: project.name, ownerId: project.ownerId, previousStatus: project.status, nextStatus: parsed.data.status }
        }
      });
      return { kind: "UPDATED" as const, project: updated };
    });
    if (result.kind === "NOT_AUTHORIZED") return NextResponse.json({ error: "لم تعد تملك صلاحية الإدارة." }, { status: 403 });
    if (result.kind === "NOT_FOUND") return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
    return NextResponse.json({ project: result.project, message: result.kind === "UPDATED" ? "تم تحديث حالة المشروع." : "المشروع على الحالة المطلوبة بالفعل." }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    return NextResponse.json({ error: "تعذر تحديث حالة المشروع." }, { status: 500 });
  }
}
