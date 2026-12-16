import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getProjectAccess } from "@/lib/project-access-server";
import { jsonError, NO_STORE } from "@/lib/api-helpers";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

const LABELS: Record<string, string> = {
  "project.invitation_created": "أرسل دعوة",
  "project.invitation_revoked": "ألغى دعوة",
  "project.invitation_accepted": "انضم إلى المشروع",
  "project.member_role_changed": "غيّر صلاحية عضو",
  "project.member_removed": "أزال عضواً",
  "project.member_left": "غادر المشروع"
};

/** Merged history of saved versions (with author) and team events, newest first. */
export async function GET(_request: NextRequest, context: Context) {
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  const { id } = await context.params;
  if (!await getProjectAccess(user.id, id)) return jsonError("المشروع غير موجود.", 404);
  const [versions, events] = await Promise.all([
    db.projectVersion.findMany({ where: { projectId: id }, orderBy: { version: "desc" }, take: 50, select: { version: true, note: true, createdAt: true, author: { select: { displayName: true, email: true } } } }),
    db.auditEvent.findMany({ where: { targetType: "project", targetId: id, action: { in: Object.keys(LABELS) } }, orderBy: { createdAt: "desc" }, take: 50, select: { action: true, createdAt: true, actor: { select: { displayName: true, email: true } } } })
  ]);
  const name = (person: { displayName: string | null; email: string } | null) => person ? person.displayName ?? person.email.split("@")[0] : "عضو سابق";
  const activity = [
    ...versions.map(item => ({ kind: "version" as const, at: item.createdAt, who: item.author ? name(item.author) : "—", text: "حفظ النسخة " + item.version + (item.note ? " · " + item.note : "") })),
    ...events.map(item => ({ kind: "team" as const, at: item.createdAt, who: name(item.actor), text: LABELS[item.action] ?? item.action }))
  ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 80);
  return NextResponse.json({ activity }, { headers: NO_STORE });
}
