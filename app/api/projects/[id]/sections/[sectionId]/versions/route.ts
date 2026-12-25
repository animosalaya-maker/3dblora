import { LOCK_ERROR, lockViolations } from "@/lib/element-locks";
import { PRUNE_EVERY, pruneVersions } from "@/lib/version-retention";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectCan } from "@/lib/project-access";
import { hasTrustedOrigin } from "@/lib/request-security";
import { readModelRequestText } from "@/lib/request-body";
import { enforceRateLimit } from "@/lib/rate-limit";
import { isSectionModelValid } from "@/lib/project-model";

export const runtime = "nodejs";

const saveSchema = z.object({
  model: z.record(z.string(), z.unknown()),
  note: z.string().trim().max(240).optional(),
  baseVersion: z.number().int().min(0).max(2_147_483_647).optional()
}).strict();

type Context = { params: Promise<{ id: string; sectionId: string }> };

export async function GET(_request: NextRequest, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const { id, sectionId } = await context.params;
  if (!await getProjectAccess(user.id, id)) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
  const section = await db.projectSection.findFirst({ where: { id: sectionId, projectId: id }, select: { id: true } });
  if (!section) return NextResponse.json({ error: "القسم غير موجود." }, { status: 404 });
  const versions = await db.projectSectionVersion.findMany({
    where: { sectionId },
    orderBy: { version: "desc" },
    take: 50,
    select: { id: true, version: true, model: true, note: true, createdAt: true }
  });
  return NextResponse.json({ versions }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest, context: Context) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    let raw: string | null;
    try { raw = await readModelRequestText(request); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
    if (raw === null) return NextResponse.json({ error: "حجم بيانات التصميم أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
    const parsed = saveSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "مواصفات التصميم غير صالحة." }, { status: 400 });
    const { id, sectionId } = await context.params;
    const role = await getProjectAccess(user.id, id);
    if (!role) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
    if (!projectCan(role, "edit")) return NextResponse.json({ error: "صلاحيتك للقراءة فقط؛ لا يمكنك حفظ القسم." }, { status: 403 });

    const result = await db.$transaction(async tx => {
      const section = await tx.projectSection.findFirst({
        where: { id: sectionId, projectId: id },
        select: { id: true, model: true, sortOrder: true }
      });
      if (!section) return { kind: "NOT_FOUND" as const };
      const project = await tx.project.findUnique({ where: { id }, select: { category: true } });
      const firstSection = await tx.projectSection.findFirst({
        where: { projectId: id },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: { id: true }
      });
      if (!project || !isSectionModelValid(parsed.data.model, project.category, firstSection?.id === sectionId)) return { kind: "INVALID_MODEL" as const };
      const locked = lockViolations(section.model, parsed.data.model, role === "OWNER");
      if (locked.length) return { kind: "LOCKED" as const, locked };
      const latest = await tx.projectSectionVersion.findFirst({
        where: { sectionId },
        orderBy: { version: "desc" },
        select: { version: true }
      });
      const latestVersion = latest?.version ?? 0;
      if (parsed.data.baseVersion !== undefined && parsed.data.baseVersion !== latestVersion) {
        return { kind: "CONFLICT" as const, latestVersion };
      }
      const version = await tx.projectSectionVersion.create({
        data: {
          sectionId,
          version: latestVersion + 1,
          model: parsed.data.model as Prisma.InputJsonObject,
          note: parsed.data.note ?? "حفظ القسم",
          authorId: user.id
        },
        select: { id: true, version: true, note: true, createdAt: true, model: true }
      });
      await tx.projectSection.update({
        where: { id: sectionId },
        data: { model: parsed.data.model as Prisma.InputJsonObject }
      });
      // Only the project's default section is mirrored to the legacy project
      // snapshot. Saving another discipline must never overwrite that snapshot
      // or make older editors/exports mistake its model for the active section.
      const defaultSection = await tx.projectSection.findFirst({
        where: { projectId: id },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: { id: true }
      });
      let projectVersion: { id: string; version: number; note: string | null; createdAt: Date } | null = null;
      if (defaultSection?.id === sectionId) {
        const projectLatest = await tx.projectVersion.findFirst({
          where: { projectId: id }, orderBy: { version: "desc" }, select: { version: true }
        });
        projectVersion = await tx.projectVersion.create({
          data: {
            projectId: id,
            version: (projectLatest?.version ?? 0) + 1,
            model: parsed.data.model as Prisma.InputJsonObject,
            note: parsed.data.note ?? "حفظ القسم: " + sectionId,
            authorId: user.id
          },
          select: { id: true, version: true, note: true, createdAt: true }
        });
        await tx.project.update({
          where: { id }, data: { model: parsed.data.model as Prisma.InputJsonObject }
        });
      }
      return { kind: "SAVED" as const, version, projectVersion };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (result.kind === "NOT_FOUND") return NextResponse.json({ error: "القسم غير موجود." }, { status: 404 });
    if (result.kind === "LOCKED") return NextResponse.json({ error: LOCK_ERROR + result.locked.join("، "), code: "ELEMENT_LOCKED" }, { status: 403 });
    if (result.kind === "INVALID_MODEL") return NextResponse.json({ error: "مواصفات التصميم غير صالحة لهذا القسم." }, { status: 400 });
    if (result.kind === "CONFLICT") return NextResponse.json({
      error: "تم حفظ نسخة أحدث من هذا القسم. أعد تحميله قبل الحفظ.",
      code: "VERSION_CONFLICT",
      latestVersion: result.latestVersion
    }, { status: 409, headers: { "Cache-Control": "no-store" } });
    // old autosaves are thinned out now and then (owner-approved retention, lib/version-retention.ts)
    if (result.version.version % PRUNE_EVERY === 0) await pruneVersions(db, { sectionId });
    if (result.projectVersion && result.projectVersion.version % PRUNE_EVERY === 0) await pruneVersions(db, { projectId: id });
    return NextResponse.json({ version: result.version, projectVersion: result.projectVersion }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2034" || error.code === "P2002")) {
      return NextResponse.json({ error: "تعارض حفظ متزامن؛ أعد تحميل القسم وحاول مجدداً.", code: "VERSION_CONFLICT" }, { status: 409 });
    }
    return NextResponse.json({ error: "تعذر حفظ نسخة القسم." }, { status: 500 });
  }
}
