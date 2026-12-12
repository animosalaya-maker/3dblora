import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { buildCabinetCutList, cutListCsv } from "@/lib/cutlist";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });

  const { id } = await context.params;
  const project = await db.project.findFirst({
    where: { id, ownerId: user.id },
    select: { id: true, name: true, model: true }
  });
  if (!project) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });

  try {
    const parts = buildCabinetCutList(project.model);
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
      note: "قائمة قصّ أولية محسوبة من نموذج الخزانة. يجب اعتمادها بعد مراجعة قواعد التصنيع والتجميع وسماكات الظهر والتعشيق.",
      parts,
      totalPanels: parts.reduce((sum, part) => sum + part.quantity, 0)
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "نموذج المشروع غير صالح لحساب قائمة القصّ." }, { status: 422 });
  }
}
