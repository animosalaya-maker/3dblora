import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getProjectAccess } from "@/lib/project-access-server";
import { normalizeInviteEmail, projectCan, PROJECT_INVITATION_TTL_MS, PROJECT_MEMBER_LIMIT, PROJECT_ROLE_LABELS } from "@/lib/project-access";
import { generateAccountToken } from "@/lib/account-tokens";
import { publicOrigin } from "@/lib/account-service";
import { projectInvitationEmail } from "@/lib/email-templates";
import { sendEmail } from "@/lib/mailer";
import { jsonError, NO_STORE, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";
import { PLAN_LIMIT_CODE, planLimitMessage, planLimits } from "@/lib/plans";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const inviteSchema = z.object({
  email: z.string().trim().max(254).email(),
  role: z.enum(["EDITOR", "REVIEWER", "VIEWER"])
}).strict();

/**
 * Owner invites someone by email. The response contains the invitation link once, so the owner can
 * share it directly if email delivery is not configured; only its SHA-256 hash is stored.
 */
export async function POST(request: NextRequest, context: Context) {
  const bad = untrustedOrigin(request); if (bad) return bad;
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    if (!(await enforceRateLimit(user.id, "projects")).success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const { id } = await context.params;
    const role = await getProjectAccess(user.id, id);
    if (!role) return jsonError("المشروع غير موجود.", 404);
    if (!projectCan(role, "manage")) return jsonError("دعوة الأعضاء متاحة لمالك المشروع فقط.", 403);
    const body = await readJson(request, inviteSchema, 2000, "أدخل بريداً إلكترونياً وصلاحية صحيحة.");
    if (!body.ok) return body.response;
    const email = normalizeInviteEmail(body.data.email);
    if (email === user.email.toLowerCase()) return jsonError("أنت مالك المشروع بالفعل.", 400);

    const origin = publicOrigin(request.nextUrl.origin);
    if (!origin) return jsonError("عنوان الموقع العام غير مهيأ (APP_ORIGIN).", 503);
    const { token, tokenHash } = generateAccountToken();
    const now = new Date();
    const outcome = await db.$transaction(async (tx) => {
      const project = await tx.project.findUnique({ where: { id }, select: { name: true, owner: { select: { plan: true, planExpiresAt: true, role: true } }, _count: { select: { members: true } } } });
      if (!project) return "NOT_FOUND" as const;
      const existing = await tx.projectMember.findFirst({ where: { projectId: id, user: { email: { equals: email, mode: "insensitive" } } }, select: { id: true } });
      if (existing) return "ALREADY_MEMBER" as const;
      const pending = await tx.projectInvitation.count({ where: { projectId: id, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } } });
      if (project._count.members + pending >= PROJECT_MEMBER_LIMIT) return "LIMIT" as const;
      const planMembers = planLimits(project.owner).membersPerProject;
      if (project._count.members + pending >= planMembers) return { kind: "PLAN_LIMIT" as const, limit: planMembers };
      // A new invitation for the same email replaces the previous pending one.
      await tx.projectInvitation.updateMany({ where: { projectId: id, email, acceptedAt: null, revokedAt: null }, data: { revokedAt: now } });
      const invitation = await tx.projectInvitation.create({
        data: { projectId: id, email, role: body.data.role, tokenHash, invitedById: user.id, expiresAt: new Date(now.getTime() + PROJECT_INVITATION_TTL_MS) },
        select: { id: true, email: true, role: true, expiresAt: true, createdAt: true }
      });
      await tx.auditEvent.create({ data: { actorId: user.id, action: "project.invitation_created", targetType: "project", targetId: id, metadata: { email, role: body.data.role } } });
      return { invitation, projectName: project.name };
    });
    if (outcome === "NOT_FOUND") return jsonError("المشروع غير موجود.", 404);
    if (typeof outcome === "object" && "limit" in outcome && typeof outcome.limit === "number") return jsonError(planLimitMessage("membersPerProject", outcome.limit), 403, { code: PLAN_LIMIT_CODE });
    if (outcome === "ALREADY_MEMBER") return jsonError("هذا البريد عضو في المشروع بالفعل.", 409);
    if (outcome === "LIMIT") return jsonError(`الحد الأقصى ${PROJECT_MEMBER_LIMIT} عضواً ودعوة لكل مشروع.`, 400);

    const url = new URL("/invite", origin);
    url.searchParams.set("token", token);
    let emailSent = false;
    try {
      emailSent = (await sendEmail(email, projectInvitationEmail({
        inviterName: user.displayName ?? user.email,
        projectName: outcome.projectName,
        roleLabel: PROJECT_ROLE_LABELS[body.data.role],
        url: url.toString()
      }))).delivered;
    } catch { emailSent = false; }
    return NextResponse.json({ invitation: outcome.invitation, link: url.toString(), emailSent }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر إنشاء الدعوة.");
  }
}
