import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectCan } from "@/lib/project-access";
import { hasTrustedOrigin } from "@/lib/request-security";
import { enforceRateLimit } from "@/lib/rate-limit";
import { readRequestTextLimited } from "@/lib/request-body";

export const runtime = "nodejs";

const patchSchema = z.object({ name: z.string().trim().min(1).max(120) }).strict();

type Context = { params: Promise<{ id: string; sectionId: string }> };

export async function PATCH(request: NextRequest, context: Context) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    const roleCheck = await getProjectAccess(user.id, (await context.params).id);
    if (!roleCheck) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
    if (!projectCan(roleCheck, "manage")) return NextResponse.json({ error: "إدارة أسماء الأقسام متاحة لمالك المشروع فقط." }, { status: 403 });
    const raw = await readRequestTextLimited(request, 16_384);
    if (raw === null) return NextResponse.json({ error: "حجم الطلب أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "اسم القسم غير صالح." }, { status: 400 });
    const { id, sectionId } = await context.params;
    const section = await db.projectSection.updateMany({
      where: { id: sectionId, projectId: id },
      data: { name: parsed.data.name }
    });
    if (!section.count) return NextResponse.json({ error: "القسم غير موجود." }, { status: 404 });
    const updated = await db.projectSection.findUnique({ where: { id: sectionId } });
    return NextResponse.json({ section: updated }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    return NextResponse.json({ error: "تعذر تعديل القسم." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: Context) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    const { id, sectionId } = await context.params;
    const role = await getProjectAccess(user.id, id);
    if (!role) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
    if (!projectCan(role, "manage")) return NextResponse.json({ error: "حذف الأقسام متاح لمالك المشروع فقط." }, { status: 403 });
    const deleted = await db.$transaction(async tx => {
      const count = await tx.projectSection.count({ where: { projectId: id } });
      if (count <= 1) return "LAST_SECTION" as const;
      // The first section mirrors the project's main model; removing it would orphan that model.
      const first = await tx.projectSection.findFirst({ where: { projectId: id }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } });
      if (first?.id === sectionId) return "DEFAULT_SECTION" as const;
      const result = await tx.projectSection.deleteMany({ where: { id: sectionId, projectId: id } });
      return result.count ? "DELETED" as const : "NOT_FOUND" as const;
    });
    if (deleted === "DEFAULT_SECTION") return NextResponse.json({ error: "لا يمكن حذف القسم الرئيسي للمشروع." }, { status: 409 });
    if (deleted === "LAST_SECTION") return NextResponse.json({ error: "لا يمكن حذف القسم الأخير في المشروع." }, { status: 409 });
    if (deleted === "NOT_FOUND") return NextResponse.json({ error: "القسم غير موجود." }, { status: 404 });
    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    return NextResponse.json({ error: "تعذر حذف القسم." }, { status: 500 });
  }
}
