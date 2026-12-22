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
  status: z.enum(["all", "NEW", "OPEN", "CLOSED"]).optional().default("all"),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1)
});

/** Support inbox for administrators: newest first, searchable by text or sender email, with counts per status. */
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
    const where: Prisma.SupportTicketWhereInput = {
      ...(status !== "all" ? { status } : {}),
      ...(q ? { OR: [{ message: { contains: q, mode: "insensitive" } }, { user: { email: { contains: q, mode: "insensitive" } } }] } : {})
    };
    const [total, tickets, counts] = await Promise.all([
      db.supportTicket.count({ where }),
      db.supportTicket.findMany({ where, orderBy: { updatedAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
        select: { id: true, topic: true, message: true, page: true, status: true, createdAt: true, updatedAt: true, user: { select: { email: true, displayName: true } },
          replies: { orderBy: { createdAt: "asc" }, select: { id: true, body: true, fromStaff: true, createdAt: true, author: { select: { email: true } } } } } }),
      db.supportTicket.groupBy({ by: ["status"], _count: { _all: true } })
    ]);
    return NextResponse.json({ total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), tickets, counts: Object.fromEntries(counts.map(c => [c.status, c._count._all])) }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر تحميل رسائل الدعم.");
  }
}
