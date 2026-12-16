import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getCurrentUser } from "@/lib/auth";
import { canManageLibrary, canReadLibrary } from "@/lib/library-permissions";
import { buildLibraryWhere } from "@/lib/library-query";
import { libraryItemInput } from "@/lib/library-validation";
import { jsonError, NO_STORE, readJson, untrustedOrigin, serviceError } from "@/lib/api-helpers";
export const runtime = "nodejs";
const PAGE_SIZE = 24;
const filtersSchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  specialty: z.string().trim().max(40).optional(),
  type: z.string().trim().max(40).optional(),
  material: z.string().trim().max(40).optional(),
  standard: z.string().trim().max(80).optional(),
  source: z.string().trim().max(50).optional(),
  size: z.coerce.number().positive().max(1_000_000).optional(),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1)
});
const include = {
  specialty: true, type: true, material: true, standard: true, source: true,
  license: true, accuracy: true, unit: true,
  measurements: { orderBy: { sortOrder: "asc" as const }, include: { unit: true } }
};
export async function GET(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!canReadLibrary(actor)) return jsonError("يلزم تسجيل الدخول لقراءة المكتبة.", 401);
  const parsed = filtersSchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return jsonError("معايير البحث غير صالحة.", 400);
  try {
    const limit = await enforceRateLimit(`library-read:${actor!.id}`, "projects");
    if (!limit.success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const { page, ...filters } = parsed.data;
    const where = buildLibraryWhere(filters);
    const [total, items, specialties, types, materials, standards, sources] = await Promise.all([
      db.libraryItem.count({ where }),
      db.libraryItem.findMany({ where, include, orderBy: [{ specialty: { name: "asc" } }, { name: "asc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
      db.librarySpecialty.findMany({ orderBy: { name: "asc" } }),
      db.libraryType.findMany({ orderBy: { name: "asc" } }),
      db.libraryMaterial.findMany({ orderBy: { name: "asc" } }),
      db.libraryStandard.findMany({ orderBy: { code: "asc" } }),
      db.librarySource.findMany({ orderBy: { name: "asc" } })
    ]);
    return NextResponse.json({ items, page, pageSize: PAGE_SIZE, total, pages: Math.ceil(total / PAGE_SIZE), filters: { specialties, types, materials, standards, sources } }, { headers: NO_STORE });
  } catch (error) { return serviceError(error, "تعذر تحميل المكتبة الهندسية."); }
}
export async function POST(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!canManageLibrary(actor)) return jsonError("إضافة العناصر متاحة للأدمن فقط.", actor ? 403 : 401);
  const originError = untrustedOrigin(request);
  if (originError) return originError;
  const parsed = await readJson(request, libraryItemInput, 16_000);
  if (!parsed.ok) return parsed.response;
  try {
    const limit = await enforceRateLimit(`library-write:${actor!.id}`, "admin");
    if (!limit.success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const data = parsed.data;
    const item = await db.libraryItem.create({
      data: {
        code: data.code, name: data.name, description: data.description, studioShape: data.studioShape ?? null,
        specialty: { connect: { code: data.specialtyCode } }, type: { connect: { code: data.typeCode } },
        ...(data.materialCode ? { material: { connect: { code: data.materialCode } } } : {}),
        ...(data.standardCode ? { standard: { connect: { code: data.standardCode } } } : {}),
        source: { connect: { code: data.sourceCode } }, license: { connect: { code: data.licenseCode } },
        accuracy: { connect: { code: data.accuracyCode } }, unit: { connect: { code: data.unitCode } },
        measurements: { create: data.measurements.map((m) => ({ name: m.name, value: new Prisma.Decimal(m.value), unit: { connect: { code: m.unitCode } } })) }
      }, include
    });
    return NextResponse.json({ item }, { status: 201, headers: NO_STORE });
  } catch (error) { return serviceError(error, "تعذرت إضافة العنصر؛ تحقق من الرموز المرجعية وعدم تكرار الرمز."); }
}
