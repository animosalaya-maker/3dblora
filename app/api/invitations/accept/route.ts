import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { hashAccountToken, isWellFormedAccountToken } from "@/lib/account-tokens";
import { isProjectInvitationUsable, normalizeInviteEmail, PROJECT_ROLE_LABELS } from "@/lib/project-access";
import { jsonError, NO_STORE, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";
const acceptSchema = z.object({ token: z.string().max(100) }).strict();

const invalid = () => jsonError("رابط الدعوة غير صالح أو منتهي أو تم استخدامه.", 404);

async function findInvitation(token: string) {
  if (!isWellFormedAccountToken(token)) return null;
  return db.projectInvitation.findUnique({
    where: { tokenHash: hashAccountToken(token) },
    select: {
      id: true, projectId: true, email: true, role: true, expiresAt: true, acceptedAt: true, revokedAt: true, invitedById: true,
      project: { select: { name: true, ownerId: true } },
      invitedBy: { select: { displayName: true, email: true } }
    }
  });
}

/** Preview: project name, role and whether the signed-in account matches the invited email. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    if (!(await enforceRateLimit(user.id, "projects")).success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
  } catch (error) {
    return serviceError(error, "تعذر قراءة الدعوة.");
  }
  const invitation = await findInvitation(request.nextUrl.searchParams.get("token") ?? "");
  if (!invitation || !isProjectInvitationUsable(invitation)) return invalid();
  return NextResponse.json({
    projectName: invitation.project.name,
    role: invitation.role,
    roleLabel: PROJECT_ROLE_LABELS[invitation.role],
    inviter: invitation.invitedBy.displayName ?? invitation.invitedBy.email,
    emailMatches: normalizeInviteEmail(user.email) === invitation.email
  }, { headers: NO_STORE });
}

/** Accepts an invitation for the signed-in account. The account email must match the invited email. */
export async function POST(request: NextRequest) {
  const bad = untrustedOrigin(request); if (bad) return bad;
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    if (!(await enforceRateLimit(user.id, "projects")).success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const body = await readJson(request, acceptSchema, 500);
    if (!body.ok) return body.response;
    const invitation = await findInvitation(body.data.token);
    if (!invitation || !isProjectInvitationUsable(invitation)) return invalid();
    if (normalizeInviteEmail(user.email) !== invitation.email) {
      return jsonError("هذه الدعوة مرسلة إلى بريد آخر. سجّل الدخول بالحساب الذي يملك البريد المدعو.", 403);
    }
    const now = new Date();
    const result = await db.$transaction(async (tx) => {
      const claimed = await tx.projectInvitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
        data: { acceptedAt: now }
      });
      if (claimed.count !== 1) return "INVALID" as const;
      if (invitation.project.ownerId === user.id) return "OWNER" as const;
      await tx.projectMember.upsert({
        where: { projectId_userId: { projectId: invitation.projectId, userId: user.id } },
        create: { projectId: invitation.projectId, userId: user.id, role: invitation.role, invitedById: invitation.invitedById },
        update: { role: invitation.role }
      });
      await tx.auditEvent.create({ data: { actorId: user.id, action: "project.invitation_accepted", targetType: "project", targetId: invitation.projectId, metadata: { role: invitation.role } } });
      return "OK" as const;
    });
    if (result === "INVALID") return invalid();
    return NextResponse.json({ projectId: invitation.projectId, role: result === "OWNER" ? "OWNER" : invitation.role }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر قبول الدعوة.");
  }
}
