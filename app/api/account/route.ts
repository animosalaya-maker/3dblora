import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentSession } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { describeUserAgent } from "@/lib/client-meta";
import { emailDeliveryMode } from "@/lib/mailer";
import { recordAudit } from "@/lib/account-service";
import { NO_STORE, jsonError, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";
import { effectivePlan, PLANS } from "@/lib/plans";
import { ownedProjectCount } from "@/lib/plan-usage";

export const runtime = "nodejs";

/** Profile, security status and active sessions of the signed-in account. */
export async function GET() {
  const current = await getCurrentSession();
  if (!current) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    const limit = await enforceRateLimit(`account:${current.user.id}`, "projects");
    if (!limit.success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const [profile, sessions] = await Promise.all([
      db.user.findUnique({
        where: { id: current.user.id },
        select: {
          id: true, email: true, displayName: true, role: true, createdAt: true,
          emailVerifiedAt: true, passwordChangedAt: true, passwordHash: true, googleSubject: true, plan: true, planExpiresAt: true
        }
      }),
      db.session.findMany({
        where: { userId: current.user.id, revokedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { lastSeenAt: "desc" },
        take: 30,
        select: { id: true, createdAt: true, lastSeenAt: true, userAgent: true, expiresAt: true }
      })
    ]);
    if (!profile) return jsonError("يلزم تسجيل الدخول.", 401);
    const { passwordHash, googleSubject, plan: storedPlan, planExpiresAt, ...safe } = profile;
    const planId = effectivePlan({ plan: storedPlan, planExpiresAt, role: profile.role });
    const plan = { id: planId, label: PLANS[planId].label, limits: PLANS[planId].limits, expiresAt: planId === "FREE" ? null : planExpiresAt, usage: { projects: await ownedProjectCount(profile.id) } };
    return NextResponse.json({
      account: { ...safe, hasPassword: Boolean(passwordHash), googleLinked: Boolean(googleSubject) },
      plan,
      sessions: sessions.map((session) => ({
        id: session.id,
        device: describeUserAgent(session.userAgent),
        createdAt: session.createdAt,
        lastSeenAt: session.lastSeenAt,
        expiresAt: session.expiresAt,
        current: session.id === current.sessionId
      })),
      emailConfigured: emailDeliveryMode() !== "disabled"
    }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر تحميل بيانات الحساب.");
  }
}

const profileSchema = z.object({
  displayName: z.string().trim().min(2).max(80)
}).strict();

export async function PATCH(request: NextRequest) {
  const blocked = untrustedOrigin(request);
  if (blocked) return blocked;
  const current = await getCurrentSession();
  if (!current) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    const limit = await enforceRateLimit(`account:${current.user.id}`, "projects");
    if (!limit.success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const body = await readJson(request, profileSchema, 2_000, "الاسم يجب أن يكون بين 2 و80 حرفاً.");
    if (!body.ok) return body.response;
    const user = await db.user.update({
      where: { id: current.user.id },
      data: { displayName: body.data.displayName },
      select: { id: true, email: true, displayName: true }
    });
    await recordAudit(current.user.id, "PROFILE_UPDATED", current.user.id);
    return NextResponse.json({ user, message: "تم حفظ الملف الشخصي." }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر حفظ الملف الشخصي.");
  }
}
