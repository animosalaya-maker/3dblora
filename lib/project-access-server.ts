import { db } from "@/lib/db";
import type { ProjectRole } from "@/lib/project-access";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The user's role on a project, or null when the project does not exist or is not shared with them. */
export async function getProjectAccess(userId: string, projectId: string): Promise<ProjectRole | null> {
  if (!UUID.test(projectId)) return null;
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { ownerId: true, members: { where: { userId }, select: { role: true }, take: 1 } }
  });
  if (!project) return null;
  if (project.ownerId === userId) return "OWNER";
  return project.members[0]?.role ?? null;
}
