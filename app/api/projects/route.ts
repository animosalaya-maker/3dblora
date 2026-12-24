import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { hasTrustedOrigin } from "@/lib/request-security";
import { z } from "zod";
import { db } from "@/lib/db";
import { accessibleProjectWhere } from "@/lib/project-access";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { isProjectModelValidForCategory, projectCategorySchema } from "@/lib/project-model";
import { readModelRequestText } from "@/lib/request-body";
import { ownedProjectCount, userPlan } from "@/lib/plan-usage";
import { PLAN_LIMIT_CODE, planLimitMessage } from "@/lib/plans";

export const runtime = "nodejs";

function defaultDiscipline(category: string): "FURNITURE" | "ELECTRONICS" | "MECHANICAL" | "CUSTOM" {
  if (["table", "chair", "bed", "shelf", "wardrobe", "kitchen", "bedroom", "desk", "cabinet"].includes(category)) return "FURNITURE";
  if (category === "electronics") return "ELECTRONICS";
  if (["mechanical", "hydraulic-seat", "bicycle", "scooter", "wheelchair"].includes(category)) return "MECHANICAL";
  return "CUSTOM";
}

function defaultSectionName(discipline: ReturnType<typeof defaultDiscipline>): string {
  if (discipline === "FURNITURE") return "Furniture";
  if (discipline === "ELECTRONICS") return "Electronics";
  if (discipline === "MECHANICAL") return "Mechanical";
  return "General";
}

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: projectCategorySchema.default("wardrobe"),
  model: z.record(z.string(), z.unknown()).optional()
}).strict();

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const rows = await db.project.findMany({
    where: accessibleProjectWhere(user.id),
    orderBy: { updatedAt: "desc" },
    take: 100,
    select: {
      id: true, name: true, category: true, status: true, model: true, createdAt: true, updatedAt: true, ownerId: true,
      owner: { select: { displayName: true } },
      members: { where: { userId: user.id }, select: { role: true }, take: 1 }
    }
  });
  const projects = rows.map(({ ownerId, owner, members, ...project }) => ({
    ...project,
    role: ownerId === user.id ? "OWNER" : members[0]?.role ?? "VIEWER",
    ...(ownerId === user.id ? {} : { ownerName: owner.displayName ?? null })
  }));
  return NextResponse.json({ projects }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });

  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    let rawBody: string | null;
    try { rawBody = await readModelRequestText(request); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
    if (rawBody === null) return NextResponse.json({ error: "حجم بيانات المشروع أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(rawBody); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "بيانات المشروع غير صالحة." }, { status: 400 });    if (parsed.data.model !== undefined && !isProjectModelValidForCategory(parsed.data.category, parsed.data.model)) {
      return NextResponse.json({ error: "مواصفات النموذج لا تطابق تخصص المشروع أو تتجاوز الحدود." }, { status: 400 });
    }

    const discipline = defaultDiscipline(parsed.data.category);
    const plan = await userPlan(user.id);
    if (await ownedProjectCount(user.id) >= plan.limits.projects) {
      return NextResponse.json({ error: planLimitMessage("projects", plan.limits.projects), code: PLAN_LIMIT_CODE, plan: plan.plan }, { status: 403 });
    }
    const project = await db.project.create({
      data: {
        ownerId: user.id,
        name: parsed.data.name,
        category: parsed.data.category,
        model: (parsed.data.model ?? {}) as Prisma.InputJsonObject,
        sections: {
          create: {
            name: defaultSectionName(discipline),
            discipline,
            model: (parsed.data.model ?? {}) as Prisma.InputJsonObject,
            sortOrder: 0
          }
        }
      },
      select: {
        id: true, name: true, category: true, status: true, createdAt: true, updatedAt: true,
        sections: { select: { id: true, name: true, discipline: true }, take: 1 }
      }
    });
    return NextResponse.json({ project }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر إنشاء المشروع." }, { status: 500 });
  }
}
