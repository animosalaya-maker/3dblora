import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { hasTrustedOrigin } from "@/lib/request-security";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { cabinetModelSchema } from "@/lib/cutlist";
import { engineeringProjectModelSchema } from "@/lib/engineering";

export const runtime = "nodejs";

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.enum(["wardrobe", "kitchen", "bedroom", "desk", "cabinet", "electronics", "wheelchair", "mechanical"]).default("wardrobe"),
  model: z.record(z.unknown()).optional()
}).strict();

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const projects = await db.project.findMany({
    where: { ownerId: user.id },
    orderBy: { updatedAt: "desc" },
    take: 100,
    select: { id: true, name: true, category: true, status: true, model: true, createdAt: true, updatedAt: true }
  });
  return NextResponse.json({ projects }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });

  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    const rawBody = await request.text();
    if (rawBody.length > 1_000_000) return NextResponse.json({ error: "حجم بيانات المشروع أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(rawBody); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "بيانات المشروع غير صالحة." }, { status: 400 });
    if (parsed.data.model !== undefined) {
      const valid = ["electronics", "wheelchair", "mechanical"].includes(parsed.data.category)
        ? engineeringProjectModelSchema.safeParse(parsed.data.model).success
        : cabinetModelSchema.safeParse(parsed.data.model).success;
      if (!valid) return NextResponse.json({ error: "مواصفات النموذج الهندسي غير صالحة أو خارج الحدود." }, { status: 400 });
    }

    const project = await db.project.create({
      data: {
        ownerId: user.id,
        name: parsed.data.name,
        category: parsed.data.category,
        model: (parsed.data.model ?? {}) as Prisma.InputJsonObject
      },
      select: { id: true, name: true, category: true, status: true, createdAt: true, updatedAt: true }
    });
    return NextResponse.json({ project }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر إنشاء المشروع." }, { status: 500 });
  }
}
