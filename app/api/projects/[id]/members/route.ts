import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectCan } from "@/lib/project-access";
import { jsonError, NO_STORE } from "@/lib/api-helpers";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

/** Members of a project. Every member sees names and roles; only the owner sees emails and pending invitations. */
export async function GET(_request: NextRequest, context: Context) {
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  const { id } = await context.params;
  const role = await getProjectAccess(user.id, id);
  if (!role) return jsonError("المشروع غير موجود.", 404);
  const manage = projectCan(role, "manage");
  const project = await db.project.findUnique({
    where: { id },
    select: {
      owner: { select: { id: true, email: true, displayName: true } },
      members: { orderBy: { createdAt: "asc" }, select: { role: true, createdAt: true, user: { select: { id: true, email: true, displayName: true } } } },
      ...(manage ? { invitations: {
        where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
        select: { id: true, email: true, role: true, expiresAt: true, createdAt: true }
      } } : {})
    }
  });
  if (!project) return jsonError("المشروع غير موجود.", 404);
  const person = (value: { id: string; email: string; displayName: string | null }) => ({
    id: value.id,
    displayName: value.displayName ?? (manage || value.id === user.id ? value.email : "عضو"),
    ...(manage || value.id === user.id ? { email: value.email } : {})
  });
  return NextResponse.json({
    role,
    userId: user.id,
    members: [
      { ...person(project.owner), role: "OWNER" },
      ...project.members.map(member => ({ ...person(member.user), role: member.role, since: member.createdAt }))
    ],
    invitations: "invitations" in project ? project.invitations : []
  }, { headers: NO_STORE });
}
