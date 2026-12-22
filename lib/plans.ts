/** Subscription plans and their limits. Payment is not connected yet: an admin assigns plans by hand. */

export const PLAN_IDS = ["FREE", "PRO", "TEAM"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export type PlanLimits = {
  /** Projects a user can own (deleted projects do not count). */
  projects: number;
  /** Assistant (Gemini) requests per day. */
  aiPerDay: number;
  /** Members plus pending invitations on one project owned by the user. */
  membersPerProject: number;
  /** Production package: full ZIP for the workshop, casting/moulding tools, printable sheet. */
  productionZip: boolean;
  molds: boolean;
  productionPrint: boolean;
};

export const PLANS: Record<PlanId, { label: string; limits: PlanLimits }> = {
  FREE: { label: "مجاني", limits: { projects: 25, aiPerDay: 100, membersPerProject: 5, productionZip: false, molds: false, productionPrint: false } },
  PRO: { label: "احترافي", limits: { projects: 300, aiPerDay: 300, membersPerProject: 20, productionZip: true, molds: true, productionPrint: false } },
  TEAM: { label: "فرق", limits: { projects: 2000, aiPerDay: 1000, membersPerProject: 50, productionZip: true, molds: true, productionPrint: true } }
};

export const PLAN_LIMIT_CODE = "PLAN_LIMIT";

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (PLAN_IDS as readonly string[]).includes(value);
}

/** The plan in force: an expired paid plan falls back to FREE; admins always get TEAM limits. */
export function effectivePlan(user: { plan?: string | null; planExpiresAt?: Date | string | null; role?: string | null }, now = Date.now()): PlanId {
  if (user.role === "ADMIN") return "TEAM";
  if (!isPlanId(user.plan) || user.plan === "FREE") return "FREE";
  if (user.planExpiresAt && new Date(user.planExpiresAt).getTime() <= now) return "FREE";
  return user.plan;
}

export function planLimits(user: Parameters<typeof effectivePlan>[0], now = Date.now()): PlanLimits {
  return PLANS[effectivePlan(user, now)].limits;
}

export function planLimitMessage(kind: "projects" | "aiPerDay" | "membersPerProject", limit: number): string {
  if (kind === "projects") return `وصلت إلى حد المشاريع في خطتك (${limit} مشروع). احذف مشروعاً أو رقِّ خطتك.`;
  if (kind === "membersPerProject") return `وصلت إلى حد أعضاء المشروع في خطتك (${limit} عضو).`;
  return `وصلت إلى الحد اليومي لطلبات المساعد في خطتك (${limit} طلب). يتجدد الحد غداً.`;
}
