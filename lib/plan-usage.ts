import { db } from "@/lib/db";
import { effectivePlan, PLANS, type PlanId, type PlanLimits } from "@/lib/plans";

/** The plan and limits in force for a user, read from the database. */
export async function userPlan(userId: string): Promise<{ plan: PlanId; limits: PlanLimits; expiresAt: Date | null }> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { plan: true, planExpiresAt: true, role: true } });
  const plan = effectivePlan(user ?? {});
  return { plan, limits: PLANS[plan].limits, expiresAt: plan === "FREE" ? null : user?.planExpiresAt ?? null };
}

/** Projects the user owns that count toward the plan. */
export async function ownedProjectCount(userId: string): Promise<number> {
  return db.project.count({ where: { ownerId: userId } });
}
