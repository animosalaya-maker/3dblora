import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { accessibleProjectWhere } from "@/lib/project-access";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { buildCabinetDxf, buildFurnitureProductDxf } from "@/lib/dxf";
import type { FurnitureProductSpec } from "@/lib/furniture-products";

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
    where: { id, ...accessibleProjectWhere(user.id) },
    select: { name: true, model: true }
  });
  if (!project) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
  let selectedModel = project.model;
  const sectionId = request.nextUrl.searchParams.get("sectionId");
  if (sectionId) {
    const section = await db.projectSection.findFirst({
      where: { id: sectionId, projectId: id },
      select: { model: true }
    });
    if (!section) return NextResponse.json({ error: "قسم المشروع غير موجود." }, { status: 404 });
    selectedModel = section.model;
  }
  try {
    const model = selectedModel as Record<string, unknown>;
    const savedFurniture = model.furniture && typeof model.furniture === "object" ? model.furniture as Record<string, unknown> : model;
    const cabinetModel = {
      width: model.width, height: model.height, depth: model.depth,
      doors: model.doors, shelves: model.shelves, thickness: model.thickness, finish: model.finish
    };
    const dxf = ["table", "chair", "bed", "shelf"].includes(String(savedFurniture.kind))
      ? buildFurnitureProductDxf(savedFurniture as unknown as FurnitureProductSpec)
      : buildCabinetDxf(cabinetModel);
    const filename = project.name.replace(/[^a-zA-Z0-9-_]/g, "_").slice(0, 50) || "belora-project";
    return new NextResponse(dxf, {
      headers: {
        "Content-Type": "application/dxf; charset=utf-8",
        "Content-Disposition": 'attachment; filename="' + filename + '.dxf"',
        "Cache-Control": "no-store"
      }
    });
  } catch {
    return NextResponse.json({ error: "تعذر إنشاء DXF: نموذج المشروع غير صالح." }, { status: 422 });
  }
}
