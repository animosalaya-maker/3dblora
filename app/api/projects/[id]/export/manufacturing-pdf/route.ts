import { NextRequest, NextResponse } from "next/server";
import { hasTrustedOrigin } from "@/lib/request-security";
import { db } from "@/lib/db";
import { accessibleProjectWhere } from "@/lib/project-access";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { readRequestTextLimited } from "@/lib/request-body";
import { engineeringCategorySchema, engineeringProjectModelSchema } from "@/lib/engineering";
import { manufacturingOptionsSchema } from "@/lib/manufacturing";
import type { ManufacturingOptions } from "@/lib/manufacturing";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

async function loadManufacturingProject(request: NextRequest, context: Context) {
  if (!hasTrustedOrigin(request)) return { response: NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 }) };
  const user = await getCurrentUser();
  if (!user) return { response: NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 }) };
  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return { response: NextResponse.json({ error: "طلبات التصدير كثيرة، حاول لاحقاً." }, { status: 429 }) };
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return { response: NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 }) };
    }
    return { response: NextResponse.json({ error: "تعذر التحقق من حدّ الطلبات." }, { status: 503 }) };
  }

  const raw = await readRequestTextLimited(request, 10_000);
  if (raw === null) return { response: NextResponse.json({ error: "حجم إعدادات التصنيع أكبر من الحد المسموح." }, { status: 413 }) };
  let body: unknown;
  try { body = JSON.parse(raw); }
  catch { return { response: NextResponse.json({ error: "بيانات إعدادات التصنيع غير صالحة." }, { status: 400 }) }; }
  const bodyRecord = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const options = manufacturingOptionsSchema.safeParse(bodyRecord.options);
  if (!options.success) return { response: NextResponse.json({ error: "راجع اسم المادة والكثافة والهدر وسعر الكيلو وسماكة القطع." }, { status: 422 }) };

  const { id } = await context.params;
  const project = await db.project.findFirst({
    where: { id, ...accessibleProjectWhere(user.id) },
    select: { name: true, category: true, model: true }
  });
  if (!project) return { response: NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 }) };

  const category = engineeringCategorySchema.safeParse(project.category);
  const parsed = engineeringProjectModelSchema.safeParse(project.model);
  if (!category.success || !parsed.success || parsed.data.kind !== project.category) {
    return { response: NextResponse.json({ error: "هذا التصدير متاح لمشاريع الهندسة ذات المواصفات الصحيحة فقط." }, { status: 422 }) };
  }

  return { project, model: parsed.data, options: options.data as ManufacturingOptions };
}

import { buildManufacturingPdf } from "@/lib/manufacturing-pdf";

export async function POST(request: NextRequest, context: Context) {
  const loaded = await loadManufacturingProject(request, context);
  if ("response" in loaded) return loaded.response;
  try {
    const bytes = await buildManufacturingPdf(loaded.model, loaded.project.name, loaded.options);
    const filename = loaded.project.name.replace(/[^a-zA-Z0-9-_]/g, "_").slice(0, 50) || "belora-manufacturing";
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "attachment; filename=" + filename + "-manufacturing.pdf",
        "Cache-Control": "no-store"
      }
    });
  } catch {
    return NextResponse.json({ error: "تعذر إنشاء ملف التصنيع PDF." }, { status: 422 });
  }
}
