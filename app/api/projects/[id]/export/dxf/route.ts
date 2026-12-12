import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { buildCabinetDxf } from "@/lib/dxf";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const { id } = await context.params;
  const project = await db.project.findFirst({
    where: { id, ownerId: user.id },
    select: { name: true, model: true }
  });
  if (!project) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
  try {
    const dxf = buildCabinetDxf(project.model);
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
