import { db } from "@/lib/db";
import { PRESENCE_TTL_MS, visibleMessagesWhere } from "@/lib/project-collab";
export { syncFingerprint } from "@/lib/project-collab";

/** Who is in the project now, the latest saved version and the newest chat message this user can see. */
export async function projectSyncState(projectId: string, userId: string, role: string, now: Date = new Date()) {
  const [present, latest, lastMessage] = await Promise.all([
    db.projectPresence.findMany({
      where: { projectId, lastSeenAt: { gt: new Date(now.getTime() - PRESENCE_TTL_MS) } },
      orderBy: { lastSeenAt: "desc" },
      take: 50,
      select: { userId: true, mode: true, lastSeenAt: true, user: { select: { displayName: true, email: true } } }
    }),
    db.projectVersion.findFirst({
      where: { projectId },
      orderBy: { version: "desc" },
      select: { version: true, createdAt: true, authorId: true, author: { select: { displayName: true } } }
    }),
    db.projectMessage.findFirst({ where: visibleMessagesWhere(projectId, userId), orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, authorId: true, recipientId: true, mentionIds: true } })
  ]);
  return {
    role,
    userId,
    present: present.map(item => ({
      userId: item.userId,
      name: item.user.displayName ?? item.user.email.split("@")[0],
      mode: item.mode,
      you: item.userId === userId
    })),
    latestVersion: latest ? {
      version: latest.version,
      at: latest.createdAt,
      byYou: latest.authorId === userId,
      by: latest.author?.displayName ?? null
    } : null,
    lastMessage: lastMessage ? { id: lastMessage.id, at: lastMessage.createdAt, byYou: lastMessage.authorId === userId, forYou: lastMessage.recipientId === userId || lastMessage.mentionIds.includes(userId) } : null
  };
}

export type ProjectSyncState = Awaited<ReturnType<typeof projectSyncState>>;

