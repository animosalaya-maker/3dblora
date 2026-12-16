import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getCurrentUser } from "@/lib/auth";
import { canManageLibrary, canReadLibrary } from "@/lib/library-permissions";
import { libraryItemInput } from "@/lib/library-validation";
import { jsonError, NO_STORE, readJson, untrustedOrigin, serviceError } from "@/lib/api-helpers";
export const runtime = "nodejs";
const include = {
  specialty: true, type: true, material: true, standard: true, source: true,
  license: true, accuracy: true, unit: true,
  measurements: { orderBy: { sortOrder: "asc" as const }, include: { unit: true } }
};
type Context = { params: Promise<{ id: string }> };
export async function GET(_request: NextRequest, context: Context) {
  const actor = await getCurrentUser();
  if (!canReadLibrary(actor)) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    const { id } = await context.params;
    const item = await db.libraryItem.findFirst({ where: { id, active: true }, include });
    if (!item) return jsonError("العنصر غير موجود.", 404);
    return NextResponse.json({ item }, { headers: NO_STORE });
  } catch (error) { return serviceError(error, "تعذر تحميل تفاصيل العنصر."); }
}
export async function PATCH(request: NextRequest, context: Context) {
  const actor = await getCurrentUser();
  if (!canManageLibrary(actor)) return jsonError("تعديل العناصر متاح للأدمن فقط.", actor ? 403 : 401);
  const originError = untrustedOrigin(request);
  if (originError) return originError;
  const parsed = await readJson(request, libraryItemInput, 16_000);
  if (!parsed.ok) return parsed.response;
  try {
    const limit = await enforceRateLimit(`library-write:${actor!.id}`, "admin");
    if (!limit.success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const { id } = await context.params;
    const data = parsed.data;
    const item = await db.$transaction(async tx => {
      await tx.libraryMeasurement.deleteMany({ where: { itemId: id } });
      return tx.libraryItem.update({
        where: { id },
        data: {
          code: data.code, name: data.name, description: data.description, studioShape: data.studioShape ?? null,
          specialty: { connect: { code: data.specialtyCode } }, type: { connect: { code: data.typeCode } },
          material: data.materialCode ? { connect: { code: data.materialCode } } : { disconnect: true },
          standard: data.standardCode ? { connect: { code: data.standardCode } } : { disconnect: true },
          source: { connect: { code: data.sourceCode } }, license: { connect: { code: data.licenseCode } },
          accuracy: { connect: { code: data.accuracyCode } }, unit: { connect: { code: data.unitCode } },
          measurements: { create: data.measurements.map((m) => ({ name: m.name, value: m.value, unit: { connect: { code: m.unitCode } } })) }
        }, include
      });
    });
    return NextResponse.json({ item }, { headers: NO_STORE });
  } catch (error) { return serviceError(error, "تعذر تعديل العنصر."); }
}
export async function DELETE(_request: NextRequest, context: Context) {
  const actor = await getCurrentUser();
  if (!canManageLibrary(actor)) return jsonError("حذف العناصر متاح للأدمن فقط.", actor ? 403 : 401);
  const originError = untrustedOrigin(_request);
  if (originError) return originError;
  try {
    const limit = await enforceRateLimit(`library-write:${actor!.id}`, "admin");
    if (!limit.success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const { id } = await context.params;
    await db.libraryItem.update({ where: { id }, data: { active: false } });
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (error) { return serviceError(error, "تعذر حذف العنصر."); }
}
