import { LOCK_ERROR, lockViolations } from "@/lib/element-locks";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { hasTrustedOrigin } from "@/lib/request-security";
import { z } from "zod";
import { db } from "@/lib/db";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectCan, type ProjectRole } from "@/lib/project-access";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { isProjectModelValidForCategory, projectCategorySchema } from "@/lib/project-model";
import { readModelRequestText } from "@/lib/request-body";

export const runtime = "nodejs";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  category: projectCategorySchema.optional(),
  status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).optional(),
  model: z.record(z.string(), z.unknown()).optional()
}).strict().refine((data) => Object.keys(data).length > 0);

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const { id } = await context.params;
  const role = await getProjectAccess(user.id, id);
  if (!role) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
  const found = await db.project.findUnique({
    where: { id },
    select: { id: true, name: true, category: true, status: true, model: true, createdAt: true, updatedAt: true }
  });
  if (!found) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
  const project = { ...found, role };
  const latest = await db.projectVersion.findFirst({
    where: { projectId: id },
    orderBy: { version: "desc" },
    select: { version: true }
  });
  return NextResponse.json({ project: { ...project, latestVersion: latest?.version ?? 0 } }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest, context: Context) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    let rawBody: string | null;
    try { rawBody = await readModelRequestText(request); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
    if (rawBody === null) return NextResponse.json({ error: "حجم بيانات التعديل أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(rawBody); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "بيانات التعديل غير صالحة." }, { status: 400 });
    const { id } = await context.params;
    const { model, ...fields } = parsed.data;
    const result = await db.$transaction(async (tx) => {
      const current = await tx.project.findUnique({
        where: { id },
        select: { category: true, model: true, ownerId: true, members: { where: { userId: user.id }, select: { role: true }, take: 1 } }
      });
      if (!current) return "NOT_FOUND" as const;
      const role: ProjectRole | null = current.ownerId === user.id ? "OWNER" : current.members[0]?.role ?? null;
      if (!role) return "NOT_FOUND" as const;
      // Editors may rename and change the design; category and status belong to the owner.
      if ((fields.category !== undefined || fields.status !== undefined) && !projectCan(role, "manage")) return "FORBIDDEN" as const;
      if ((fields.name !== undefined || model !== undefined) && !projectCan(role, "edit")) return "FORBIDDEN" as const;

      if (model !== undefined) {
        const locked = lockViolations(current.model, model, role === "OWNER");
        if (locked.length) return { locked } as const;
      }
      const targetCategory = parsed.data.category ?? current.category;
      if ((parsed.data.category !== undefined || model !== undefined) &&
          !isProjectModelValidForCategory(targetCategory, model ?? current.model)) {
        return "INVALID_MODEL" as const;
      }

      const updateData: Prisma.ProjectUpdateManyMutationInput = {
        ...fields,
        ...(model !== undefined ? { model: model as Prisma.InputJsonObject } : {})
      };
      await tx.project.updateMany({ where: { id }, data: updateData });
      return tx.project.findFirst({
        where: { id },
        select: { id: true, name: true, category: true, status: true, model: true, updatedAt: true }
      });
    });
    if (result === "NOT_FOUND" || !result) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
    if (result === "FORBIDDEN") return NextResponse.json({ error: "صلاحيتك في هذا المشروع لا تسمح بهذا التعديل." }, { status: 403 });
    if (result && typeof result === "object" && "locked" in result) return NextResponse.json({ error: LOCK_ERROR + result.locked.join("، "), code: "ELEMENT_LOCKED" }, { status: 403 });
    if (result === "INVALID_MODEL") return NextResponse.json({ error: "لا يمكن تغيير تخصص المشروع لأن النموذج الحالي لا يطابق التخصص الجديد. حدّث النموذج والتخصص معاً." }, { status: 400 });
    return NextResponse.json({ project: result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر تعديل المشروع." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: Context) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    const { id } = await context.params;
    const deleted = await db.$transaction(async (tx) => {
      const project = await tx.project.findFirst({
        where: { id, ownerId: user.id },
        select: { name: true, category: true }
      });
      if (!project) return false;

      const result = await tx.project.deleteMany({ where: { id, ownerId: user.id } });
      if (result.count === 0) return false;

      await tx.auditEvent.create({
        data: {
          actorId: user.id,
          action: "project.deleted",
          targetType: "project",
          targetId: id,
          metadata: { name: project.name, category: project.category }
        }
      });
      return true;
    });
    if (!deleted) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر حذف المشروع." }, { status: 500 });
  }
}
