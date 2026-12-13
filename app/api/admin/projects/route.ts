import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { NO_STORE, jsonError, serviceError } from "@/lib/api-helpers";

export const runtime = "nodejs";
const PAGE_SIZE = 20;
const querySchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  status: z.enum(["all", "DRAFT", "ACTIVE", "ARCHIVED"]).optional().default("all"),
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
    const { q, status, page } = parsed.data;
    const where: Prisma.ProjectWhereInput = {
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { owner: { email: { contains: q, mode: "insensitive" } } }] } : {}),
      ...(status !== "all" ? { status } : {})
    };
    const [total, projects] = await Promise.all([
      db.project.count({ where }),
      db.project.findMany({
        where, orderBy: { updatedAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
        select: {
          id: true, name: true, category: true, status: true, createdAt: true, updatedAt: true,
          owner: { select: { id: true, email: true, displayName: true } },
          _count: { select: { versions: true } }
        }
      })
    ]);
    return NextResponse.json({
      page, pageSize: PAGE_SIZE, total,
      projects: projects.map(({ _count, ...project }) => ({ ...project, versions: _count.versions }))
    }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر تحميل المشاريع.");
  }
}
