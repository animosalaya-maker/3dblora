import { LOCK_ERROR, lockViolations } from "@/lib/element-locks";
import { PRUNE_EVERY, pruneVersions } from "@/lib/version-retention";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { hasTrustedOrigin } from "@/lib/request-security";
import { readModelRequestText } from "@/lib/request-body";
import { z } from "zod";
import { db } from "@/lib/db";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectCan, type ProjectRole } from "@/lib/project-access";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { isProjectModelValidForCategory } from "@/lib/project-model";
import { isStaleProjectSave, projectSaveConflictMessage } from "@/lib/project-save-conflict";

export const runtime = "nodejs";

const saveSchema = z.object({
  model: z.record(z.string(), z.unknown()),
  note: z.string().trim().max(240).optional(),
  baseVersion: z.number().int().min(0).max(2_147_483_647).optional()
}).strict();

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });

  const { id } = await context.params;
  if (!await getProjectAccess(user.id, id)) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });

  const versions = await db.projectVersion.findMany({
    where: { projectId: id },
    orderBy: { version: "desc" },
    take: 50,
    select: { id: true, version: true, note: true, createdAt: true, model: true, author: { select: { displayName: true } } }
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

    let rawBody: string | null;
    try { rawBody = await readModelRequestText(request); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
    if (rawBody === null) return NextResponse.json({ error: "حجم بيانات التصميم أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 });
    }
    const parsed = saveSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "مواصفات التصميم غير صالحة." }, { status: 400 });

    const { id } = await context.params;
    let result: { id: string; version: number; note: string | null; createdAt: Date } | null | "INVALID_MODEL" | "FORBIDDEN" | { conflict: number } | { locked: string[] } = null;
    for (let attempt = 0; ; attempt++) {
      try {
        result = await db.$transaction(async (tx) => {
      const project = await tx.project.findUnique({
        where: { id },
        select: { id: true, category: true, model: true, ownerId: true, members: { where: { userId: user.id }, select: { role: true }, take: 1 } }
      });
      if (!project) return null;
      const role: ProjectRole | null = project.ownerId === user.id ? "OWNER" : project.members[0]?.role ?? null;
      if (!role) return null;
      if (!projectCan(role, "edit")) return "FORBIDDEN" as const;
      if (!isProjectModelValidForCategory(project.category, parsed.data.model)) return "INVALID_MODEL" as const;
      const locked = lockViolations(project.model, parsed.data.model, role === "OWNER");
      if (locked.length) return { locked };

      const latest = await tx.projectVersion.findFirst({
        where: { projectId: id },
        orderBy: { version: "desc" },
        select: { version: true }
      });
      if (isStaleProjectSave(parsed.data.baseVersion, latest?.version)) return { conflict: latest?.version ?? 0 };
      const nextVersion = (latest?.version ?? 0) + 1;

      await tx.project.update({
        where: { id },
        data: { model: parsed.data.model as Prisma.InputJsonObject }
      });
      const version = await tx.projectVersion.create({
        data: {
          projectId: id,
          version: nextVersion,
          model: parsed.data.model as Prisma.InputJsonObject,
          note: parsed.data.note ?? "حفظ التصميم",
          authorId: user.id
        },
        select: { id: true, version: true, note: true, createdAt: true }
      });
      // Mirror legacy project-level saves into the default section so older
      // editors and integrations remain compatible with section-based workspaces.
      const defaultSection = await tx.projectSection.findFirst({
        where: { projectId: id },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: { id: true }
      });
      if (defaultSection) {
        const sectionLatest = await tx.projectSectionVersion.findFirst({
          where: { sectionId: defaultSection.id },
          orderBy: { version: "desc" },
          select: { version: true }
        });
        await tx.projectSectionVersion.create({
          data: {
            sectionId: defaultSection.id,
            version: (sectionLatest?.version ?? 0) + 1,
            model: parsed.data.model as Prisma.InputJsonObject,
            note: parsed.data.note ?? "حفظ التصميم",
            authorId: user.id
          }
        });
        await tx.projectSection.update({
          where: { id: defaultSection.id },
          data: { model: parsed.data.model as Prisma.InputJsonObject }
        });
      }
      return version;
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
        break;
      } catch (error) {
        const retryable = error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === "P2034" || error.code === "P2002");
        if (!retryable || attempt >= 2) throw error;
      }
    }

    if (!result) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
    if (result === "FORBIDDEN") return NextResponse.json({ error: "صلاحيتك في هذا المشروع للقراءة فقط؛ لا يمكنك حفظ نسخة جديدة." }, { status: 403 });
    if (result && typeof result === "object" && "locked" in result) return NextResponse.json({ error: LOCK_ERROR + result.locked.join("، "), code: "ELEMENT_LOCKED" }, { status: 403 });
    if (result === "INVALID_MODEL") return NextResponse.json({ error: "مواصفات التصميم لا تطابق تخصص المشروع." }, { status: 400 });
    if ("conflict" in result) {
      return NextResponse.json(
        { error: projectSaveConflictMessage(result.conflict), code: "VERSION_CONFLICT", latestVersion: result.conflict },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }
    // old autosaves are thinned out now and then (owner-approved retention, lib/version-retention.ts)
    if (result.version % PRUNE_EVERY === 0) {
      await pruneVersions(db, { projectId: id });
      for (const section of await db.projectSection.findMany({ where: { projectId: id }, select: { id: true } }).catch(() => [])) await pruneVersions(db, { sectionId: section.id });
    }
    return NextResponse.json({ version: result }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر حفظ نسخة التصميم." }, { status: 500 });
  }
}
