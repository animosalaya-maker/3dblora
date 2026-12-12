import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { buildCabinetCutListDetailed, buildCabinetMaterialsList, cutListCsv, materialsListCsv } from "@/lib/cutlist";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Context) {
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
    where: { id, ownerId: user.id },
    select: { id: true, name: true, model: true }
  });
  if (!project) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });

  try {
    const result = buildCabinetCutListDetailed(project.model);
    const parts = result.parts;
    const materials = buildCabinetMaterialsList(project.model);
    if (request.nextUrl.searchParams.get("format") === "materials-csv") {
      return new NextResponse(materialsListCsv(materials), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="belora-materials-list.csv"',
          "Cache-Control": "no-store"
        }
      });
    }
    if (request.nextUrl.searchParams.get("format") === "csv") {
      return new NextResponse(cutListCsv(parts), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="belora-cut-list.csv"',
          "Cache-Control": "no-store"
        }
      });
    }
    return NextResponse.json({
      project: { id: project.id, name: project.name },
      units: "mm",
      note: "قائمة قصّ تقديرية وفق افتراضات تركيب محددة، وليست مخطط تصنيع نهائي.",
      assumptions: result.assumptions,
      warnings: result.warnings,
      parts,
      materials,
      totalMaterials: materials.length,
      totalPanels: parts.reduce((sum, part) => sum + part.quantity, 0)
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "نموذج المشروع غير صالح لحساب قائمة القصّ." }, { status: 422 });
  }
}
