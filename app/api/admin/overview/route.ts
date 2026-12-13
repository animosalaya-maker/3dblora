import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";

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
    const [
      users, activeUsers, verifiedUsers, disabledUsers, newUsers7d,
      projects, activeProjects, draftProjects, archivedProjects, newProjects7d,
      activeSessions, recentUsers, recentProjects, auditEvents
    ] = await Promise.all([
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
      }),
      db.auditEvent.findMany({
        orderBy: { createdAt: "desc" }, take: 12,
        select: { id: true, action: true, targetType: true, targetId: true, createdAt: true }
      })
    ]);

    return NextResponse.json({
      metrics: {
        users, activeUsers, verifiedUsers, disabledUsers, newUsers7d,
        projects, activeProjects, draftProjects, archivedProjects, newProjects7d, activeSessions
      },
      recentUsers,
      recentProjects,
      auditEvents
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر تحميل لوحة الإدارة حالياً." }, { status: 503 });
  }
}
