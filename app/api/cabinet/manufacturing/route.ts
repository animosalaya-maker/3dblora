import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hasTrustedOrigin } from "@/lib/request-security";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { readRequestTextLimited } from "@/lib/request-body";
import { cabinetModelSchema, buildCabinetCutListDetailed, buildCabinetMaterialsList } from "@/lib/cutlist";
import { buildCabinetManufacturingPdf, buildCabinetSheetDxf, defaultCabinetSheetOptions } from "@/lib/cabinet-manufacturing-export";

export const runtime = "nodejs";

const sheetOptionsSchema = z.object({
  sheetWidthMm: z.number().finite().min(100).max(10000),
  sheetHeightMm: z.number().finite().min(100).max(10000),
  marginMm: z.number().finite().min(0).max(100),
  gapMm: z.number().finite().min(0).max(50),
  allowRotation: z.boolean()
}).strict();

const requestSchema = z.object({
  format: z.enum(["pdf", "dxf"]),
  projectName: z.string().trim().min(1).max(120).default("Cabinet project"),
  model: cabinetModelSchema,
  options: sheetOptionsSchema.default({ ...defaultCabinetSheetOptions, allowRotation: defaultCabinetSheetOptions.allowRotation ?? false })
}).strict();

export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) {
    return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });

  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات التصدير كثيرة، حاول لاحقاً." }, { status: 429 });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر التحقق من حدّ الطلبات." }, { status: 503 });
  }

  const raw = await readRequestTextLimited(request, 10_000);
  if (raw === null) return NextResponse.json({ error: "حجم إعدادات التصنيع أكبر من الحد المسموح." }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "بيانات التصنيع غير صالحة." }, { status: 400 });
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "راجع أبعاد الخزانة وعدد الأبواب والرفوف وإعدادات اللوح." }, { status: 422 });

  try {
    const { format, projectName, model, options } = parsed.data;
    const cutList = buildCabinetCutListDetailed(model);
    const materials = buildCabinetMaterialsList(model);
    const filename = projectName.replace(/[^a-zA-Z0-9-_]/g, "_").slice(0, 50) || "belora-cabinet";

    if (format === "dxf") {
      const dxf = buildCabinetSheetDxf(cutList.parts, options);
      return new NextResponse(dxf, {
        headers: {
          "Content-Type": "application/dxf; charset=utf-8",
          "Content-Disposition": "attachment; filename=" + filename + "-cabinet-layout.dxf",
          "Cache-Control": "no-store"
        }
      });
    }

    const bytes = await buildCabinetManufacturingPdf(projectName, cutList, materials, options);
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "attachment; filename=" + filename + "-cabinet-manufacturing.pdf",
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    const message = error instanceof RangeError ? error.message : "تعذر إنشاء ملفات تصنيع الخزانة.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
