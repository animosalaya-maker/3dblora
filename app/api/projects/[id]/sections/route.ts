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

const disciplineSchema = z.enum([
  "ARCHITECTURE", "STRUCTURAL", "FURNITURE", "MECHANICAL", "ELECTRICAL",
  "PLUMBING", "HVAC", "SOLAR", "ELECTRONICS", "CUSTOM"
]);
const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  discipline: disciplineSchema,
  model: z.record(z.string(), z.unknown()).optional()
}).strict();

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const { id } = await context.params;
  if (!await getProjectAccess(user.id, id)) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
  const sections = await db.projectSection.findMany({
    where: { projectId: id },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: { versions: { orderBy: { version: "desc" }, take: 1, select: { version: true } } }
  });
  return NextResponse.json({
    sections: sections.map(({ versions, ...section }) => ({ ...section, latestVersion: versions[0]?.version ?? 0 }))
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest, context: Context) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const { id } = await context.params;
  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    const role = await getProjectAccess(user.id, id);
    if (!role) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
    if (!projectCan(role, "edit")) return NextResponse.json({ error: "صلاحيتك لا تسمح بإضافة قسم." }, { status: 403 });
    let raw: string | null;
    try { raw = await readModelRequestText(request); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
    if (raw === null) return NextResponse.json({ error: "حجم بيانات القسم أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "بيانات القسم غير صالحة." }, { status: 400 });
    const project = await db.project.findUnique({ where: { id }, select: { category: true } });
    if (!project || !isSectionModelValid(parsed.data.model ?? {}, project.category, false)) return NextResponse.json({ error: "مواصفات التصميم غير صالحة لهذا القسم." }, { status: 400 });
    const count = await db.projectSection.count({ where: { projectId: id } });
    if (count >= 30) return NextResponse.json({ error: "وصل المشروع إلى الحد الأقصى وهو 30 قسماً." }, { status: 409 });
    const section = await db.projectSection.create({
      data: {
        projectId: id,
        name: parsed.data.name,
        discipline: parsed.data.discipline,
        model: (parsed.data.model ?? {}) as Prisma.InputJsonObject,
        sortOrder: count
      }
    });
    return NextResponse.json({ section: { ...section, latestVersion: 0 } }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "يوجد قسم بهذا الاسم داخل المشروع." }, { status: 409 });
    }
    return NextResponse.json({ error: "تعذر إنشاء القسم." }, { status: 500 });
  }
}
