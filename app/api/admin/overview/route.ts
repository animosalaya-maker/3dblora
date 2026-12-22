import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { AI_LIMITS, enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (user.role !== "ADMIN") return NextResponse.json({ error: "ليس لديك صلاحية الوصول." }, { status: 403 });

  try {
    const limit = await enforceRateLimit(`admin-read:${user.id}`, "adminRead");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });

  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const [users, activeUsers, verifiedUsers, disabledUsers, newUsers7d, projects, activeProjects, draftProjects, archivedProjects, newProjects7d, activeSessions, recentUsers, recentProjects] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { disabledAt: null } }),
    db.user.count({ where: { emailVerifiedAt: { not: null } } }),
    db.user.count({ where: { disabledAt: { not: null } } }),
    db.user.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
    db.project.count(),
    db.project.count({ where: { status: "ACTIVE" } }),
    db.project.count({ where: { status: "DRAFT" } }),
    db.project.count({ where: { status: "ARCHIVED" } }),
    db.project.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
    db.session.count({ where: { revokedAt: null, expiresAt: { gt: now }, user: { disabledAt: null } } }),
    db.user.findMany({
      orderBy: { createdAt: "desc" }, take: 8,
      select: { id: true, email: true, displayName: true, role: true, createdAt: true, disabledAt: true }
    }),
    db.project.findMany({
      orderBy: { updatedAt: "desc" }, take: 8,
      select: { id: true, name: true, category: true, status: true, updatedAt: true, owner: { select: { email: true } } }
    })
  ]);

  // AI usage (spec §6.6): requests sent to the assistant in the last 24 hours, and the heaviest accounts.
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const [aiRequests24h, aiTop] = await Promise.all([
    db.assistantMessage.count({ where: { role: "USER", createdAt: { gte: dayAgo } } }),
    db.assistantMessage.groupBy({ by: ["authorId"], where: { role: "USER", createdAt: { gte: dayAgo }, authorId: { not: null } }, _count: { _all: true }, orderBy: { _count: { authorId: "desc" } }, take: 5 })
  ]);
  const topUsers = aiTop.length ? await db.user.findMany({ where: { id: { in: aiTop.map(row => row.authorId!) } }, select: { id: true, email: true } }) : [];
  const aiUsage = {
    requests24h: aiRequests24h,
    limits: AI_LIMITS,
    topUsers: aiTop.map(row => ({ email: topUsers.find(item => item.id === row.authorId)?.email ?? "—", requests: row._count._all }))
  };

  return NextResponse.json({
    aiUsage,
    metrics: { users, activeUsers, verifiedUsers, disabledUsers, newUsers7d, projects, activeProjects, draftProjects, archivedProjects, newProjects7d, activeSessions },
    recentUsers,
    recentProjects
  }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر تحميل لوحة الإدارة حالياً." }, { status: 503 });
  }
}
