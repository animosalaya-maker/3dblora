import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { NO_STORE, jsonError, serviceError } from "@/lib/api-helpers";

export const runtime = "nodejs";
const PAGE_SIZE = 25;
const querySchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  action: z.string().trim().max(80).optional().default(""),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1)
});

export async function GET(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor) return jsonError("يلزم تسجيل الدخول.", 401);
  if (actor.role !== "ADMIN") return jsonError("ليس لديك صلاحية الوصول.", 403);
  const parsed = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return jsonError("معايير البحث غير صالحة.", 400);
  try {
    const limit = await enforceRateLimit(`admin-read:${actor.id}`, "adminRead");
    if (!limit.success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const { q, action, page } = parsed.data;
    const where: Prisma.AuditEventWhereInput = {
      ...(action ? { action } : {}),
      ...(q ? {
        OR: [
          { action: { contains: q, mode: "insensitive" } },
          { targetType: { contains: q, mode: "insensitive" } },
          { targetId: { contains: q, mode: "insensitive" } },
          { actor: { is: { email: { contains: q, mode: "insensitive" } } } }
        ]
      } : {})
    };
    const [total, events] = await Promise.all([
      db.auditEvent.count({ where }),
      db.auditEvent.findMany({
        where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
        select: {
          id: true, action: true, targetType: true, targetId: true, metadata: true, createdAt: true,
          actor: { select: { email: true, displayName: true } }
        }
      })
    ]);
    return NextResponse.json({ page, pageSize: PAGE_SIZE, total, events }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر تحميل سجل النشاط.");
  }
}
