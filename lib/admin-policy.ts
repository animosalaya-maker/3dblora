export type ManagedRole = "USER" | "ADMIN";

export type AdminRoleChangeInput = {
  actorId: string;
  targetId: string;
  currentRole: ManagedRole;
  nextRole: ManagedRole;
  targetDisabledAt: Date | null;
  targetEmailVerifiedAt: Date | null;
  activeAdminCount: number;
};

export type AdminRoleChangeError =
  | "NO_CHANGE"
  | "SELF_DEMOTION"
  | "TARGET_NOT_ELIGIBLE"
  | "LAST_ACTIVE_ADMIN";

/** Pure policy shared by the role-management endpoint and its tests. */
export function getAdminRoleChangeError(input: AdminRoleChangeInput): AdminRoleChangeError | null {
  if (input.currentRole === input.nextRole) return "NO_CHANGE";
  if (input.actorId === input.targetId && input.currentRole === "ADMIN" && input.nextRole === "USER") {
    return "SELF_DEMOTION";
  }
  if (input.nextRole === "ADMIN" && (input.targetDisabledAt !== null || input.targetEmailVerifiedAt === null)) {
    return "TARGET_NOT_ELIGIBLE";
  }
  if (input.currentRole === "ADMIN" && input.nextRole === "USER" && input.targetDisabledAt === null && input.activeAdminCount <= 1) {
    return "LAST_ACTIVE_ADMIN";
  }
  return null;
}
