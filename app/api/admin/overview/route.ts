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

  const [users, projects, activeProjects, recentUsers, recentProjects, auditEvents] = await Promise.all([
    db.user.count(),
    db.project.count(),
    db.project.count({ where: { status: "ACTIVE" } }),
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
    metrics: { users, projects, activeProjects },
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
