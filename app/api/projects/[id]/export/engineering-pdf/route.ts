import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { accessibleProjectWhere } from "@/lib/project-access";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { engineeringCategorySchema, engineeringProjectModelSchema } from "@/lib/engineering";
import { buildEngineeringPdf } from "@/lib/engineering-pdf";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات التصدير كثيرة، حاول لاحقاً." }, { status: 429 });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    return NextResponse.json({ error: "تعذر التحقق من حدّ الطلبات." }, { status: 503 });
  }

  const { id } = await context.params;
  const project = await db.project.findFirst({
    where: { id, ...accessibleProjectWhere(user.id) },
    select: { name: true, category: true, model: true }
  });
  if (!project) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });

  const category = engineeringCategorySchema.safeParse(project.category);
  const parsed = engineeringProjectModelSchema.safeParse(project.model);
  if (!category.success || !parsed.success || parsed.data.kind !== project.category) {
    return NextResponse.json({ error: "هذا التصدير متاح لمشاريع الهندسة ذات المواصفات الصحيحة فقط." }, { status: 422 });
  }

  try {
    const bytes = await buildEngineeringPdf(parsed.data, project.name);
    const filename = project.name.replace(/[^a-zA-Z0-9-_]/g, "_").slice(0, 50) || "belora-engineering";
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "attachment; filename=" + filename + "-concept.pdf",
        "Cache-Control": "no-store"
      }
    });
  } catch {
    return NextResponse.json({ error: "تعذر إنشاء ملف PDF للمشروع الهندسي." }, { status: 422 });
  }
}
