import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { NO_STORE, jsonError, serviceError } from "@/lib/api-helpers";

export const runtime = "nodejs";

const PAGE_SIZE = 20;
const querySchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  status: z.enum(["all", "active", "disabled", "unverified"]).optional().default("all"),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1)
});

/** Searchable, paginated account list for administrators. */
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
    const where: Prisma.UserWhereInput = {
      ...(q ? { OR: [{ email: { contains: q, mode: "insensitive" } }, { displayName: { contains: q, mode: "insensitive" } }] } : {}),
      ...(status === "active" ? { disabledAt: null } : {}),
      ...(status === "disabled" ? { disabledAt: { not: null } } : {}),
      ...(status === "unverified" ? { emailVerifiedAt: null } : {})
    };
    const [total, users] = await Promise.all([
      db.user.count({ where }),
      db.user.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        select: {
          id: true, email: true, displayName: true, role: true, createdAt: true, disabledAt: true,
          emailVerifiedAt: true, googleSubject: true, passwordHash: true, plan: true, planExpiresAt: true,
          _count: { select: { projects: true } },
          sessions: { orderBy: { lastSeenAt: "desc" }, take: 1, select: { lastSeenAt: true } }
        }
      })
    ]);
    return NextResponse.json({
      page,
      pageSize: PAGE_SIZE,
      total,
      users: users.map(({ googleSubject, passwordHash, sessions, _count, ...user }) => ({
        ...user,
        signInMethods: [passwordHash ? "password" : null, googleSubject ? "google" : null].filter(Boolean),
        projects: _count.projects,
        lastSeenAt: sessions[0]?.lastSeenAt ?? null
      }))
    }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر تحميل الحسابات.");
  }
}
