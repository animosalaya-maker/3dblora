import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { engineeringCategorySchema, engineeringProjectModelSchema } from "@/lib/engineering";
import { manufacturingOptionsSchema } from "@/lib/manufacturing";
import type { ManufacturingOptions } from "@/lib/manufacturing";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

async function loadManufacturingProject(request: Request, context: Context) {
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

  let body: unknown;
  try { body = await request.json(); }
  catch { return { response: NextResponse.json({ error: "بيانات إعدادات التصنيع غير صالحة." }, { status: 400 }) }; }
  const bodyRecord = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const options = manufacturingOptionsSchema.safeParse(bodyRecord.options);
  if (!options.success) return { response: NextResponse.json({ error: "راجع اسم المادة والكثافة والهدر وسعر الكيلو وسماكة القطع." }, { status: 422 }) };

  const { id } = await context.params;
  const project = await db.project.findFirst({
    where: { id, ownerId: user.id },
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

export async function POST(request: Request, context: Context) {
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
