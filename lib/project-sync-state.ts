import { db } from "@/lib/db";
import { PRESENCE_TTL_MS, visibleMessagesWhere } from "@/lib/project-collab";
export { syncFingerprint } from "@/lib/project-collab";

/** Who is in the project now, the latest saved version and the newest chat message this user can see. */
export async function projectSyncState(projectId: string, userId: string, role: string, now: Date = new Date()) {
  const [present, latest, lastMessage, sections] = await Promise.all([
    db.projectPresence.findMany({
      where: { projectId, lastSeenAt: { gt: new Date(now.getTime() - PRESENCE_TTL_MS) } },
      orderBy: { lastSeenAt: "desc" },
      take: 50,
      select: { userId: true, mode: true, focus: true, lastSeenAt: true, user: { select: { displayName: true, email: true } } }
    }),
    db.projectVersion.findFirst({
      where: { projectId },
      orderBy: { version: "desc" },
      select: { version: true, createdAt: true, authorId: true, author: { select: { displayName: true } } }
    }),
    db.projectMessage.findFirst({ where: visibleMessagesWhere(projectId, userId), orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, authorId: true, recipientId: true, mentionIds: true } }),
    db.projectSection.findMany({
      where: { projectId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      take: 30,
      select: { id: true, versions: { orderBy: { version: "desc" }, take: 1, select: { version: true, authorId: true, author: { select: { displayName: true } } } } }
    })
  ]);
  return {
    role,
    userId,
    present: present.map(item => ({
      userId: item.userId,
      name: item.user.displayName ?? item.user.email.split("@")[0],
      mode: item.mode,
      focus: item.focus,
      you: item.userId === userId
    })),
    latestVersion: latest ? {
      version: latest.version,
      at: latest.createdAt,
      byYou: latest.authorId === userId,
      by: latest.author?.displayName ?? null
    } : null,
    sections: sections.map(section => {
      const head = section.versions[0];
      return { id: section.id, latestVersion: head?.version ?? 0, byYou: head ? head.authorId === userId : false, by: head?.author?.displayName ?? null };
    }),
    lastMessage: lastMessage ? { id: lastMessage.id, at: lastMessage.createdAt, byYou: lastMessage.authorId === userId, forYou: lastMessage.recipientId === userId || lastMessage.mentionIds.includes(userId) } : null
  };
}

export type ProjectSyncState = Awaited<ReturnType<typeof projectSyncState>>;

