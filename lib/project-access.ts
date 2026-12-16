/**
 * Project roles and what each may do. The owner is `projects.owner_id`; other members are rows in
 * `project_members`. Every project route must resolve access through `getProjectAccess` — the UI only
 * mirrors these rules, it never enforces them.
 */
export type ProjectRole = "OWNER" | "EDITOR" | "REVIEWER" | "VIEWER";
export type ProjectMemberRole = Exclude<ProjectRole, "OWNER">;
export type ProjectCapability =
  | "read"        // open the project, its versions and exports
  | "edit"        // save new versions / change the model and name
  | "review"      // reserved for comments and review notes
  | "manage"      // invite, change roles, remove members, change category/status
  | "delete";     // delete the project

const CAPABILITIES: Record<ProjectRole, ReadonlySet<ProjectCapability>> = {
  OWNER: new Set(["read", "edit", "review", "manage", "delete"]),
  EDITOR: new Set(["read", "edit", "review"]),
  REVIEWER: new Set(["read", "review"]),
  VIEWER: new Set(["read"])
};

export const PROJECT_MEMBER_ROLES: readonly ProjectMemberRole[] = ["EDITOR", "REVIEWER", "VIEWER"];
export const PROJECT_ROLE_LABELS: Record<ProjectRole, string> = {
  OWNER: "مالك",
  EDITOR: "محرر",
  REVIEWER: "مراجع",
  VIEWER: "مشاهد"
};
/** At most this many members (besides the owner) and pending invitations per project. */
export const PROJECT_MEMBER_LIMIT = 50;
export const PROJECT_INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function projectCan(role: ProjectRole | null | undefined, capability: ProjectCapability): boolean {
  return !!role && CAPABILITIES[role].has(capability);
}

export function isProjectMemberRole(value: unknown): value is ProjectMemberRole {
  return typeof value === "string" && (PROJECT_MEMBER_ROLES as readonly string[]).includes(value);
}

export function normalizeInviteEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** Prisma filter for every project the user can open (owned or shared). */
export function accessibleProjectWhere(userId: string) {
  return { OR: [{ ownerId: userId }, { members: { some: { userId } } }] };
}

export function isProjectInvitationUsable(
  invitation: { expiresAt: Date; acceptedAt: Date | null; revokedAt: Date | null },
  now: Date = new Date()
): boolean {
  return invitation.acceptedAt === null && invitation.revokedAt === null && invitation.expiresAt.getTime() > now.getTime();
}
