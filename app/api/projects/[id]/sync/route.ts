import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getProjectAccess } from "@/lib/project-access-server";
import { EDITOR_MODES, PRESENCE_TTL_MS, visibleMessagesWhere } from "@/lib/project-collab";
import { jsonError, NO_STORE, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const syncSchema = z.object({ mode: z.enum(EDITOR_MODES) }).strict();

/**
 * Heartbeat + change feed, polled by open editors every ~10 s: records this member's presence and mode,
 * and returns who else is here, the latest saved version (and who saved it) and the newest chat message.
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
    const body = await readJson(request, syncSchema, 500);
    if (!body.ok) return body.response;
    const now = new Date();
    await db.projectPresence.upsert({
      where: { projectId_userId: { projectId: id, userId: user.id } },
      create: { projectId: id, userId: user.id, mode: body.data.mode, lastSeenAt: now },
      update: { mode: body.data.mode, lastSeenAt: now }
    });
    const [present, latest, lastMessage] = await Promise.all([
      db.projectPresence.findMany({
        where: { projectId: id, lastSeenAt: { gt: new Date(now.getTime() - PRESENCE_TTL_MS) } },
        orderBy: { lastSeenAt: "desc" },
        take: 50,
        select: { userId: true, mode: true, lastSeenAt: true, user: { select: { displayName: true, email: true } } }
      }),
      db.projectVersion.findFirst({
        where: { projectId: id },
        orderBy: { version: "desc" },
        select: { version: true, createdAt: true, authorId: true, author: { select: { displayName: true } } }
      }),
      db.projectMessage.findFirst({ where: visibleMessagesWhere(id, user.id), orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, authorId: true, recipientId: true, mentionIds: true } })
    ]);
    return NextResponse.json({
      role,
      userId: user.id,
      present: present.map(item => ({
        userId: item.userId,
        name: item.user.displayName ?? item.user.email.split("@")[0],
        mode: item.mode,
        you: item.userId === user.id
      })),
      latestVersion: latest ? {
        version: latest.version,
        at: latest.createdAt,
        byYou: latest.authorId === user.id,
        by: latest.author?.displayName ?? null
      } : null,
      lastMessage: lastMessage ? { id: lastMessage.id, at: lastMessage.createdAt, byYou: lastMessage.authorId === user.id, forYou: lastMessage.recipientId === user.id || lastMessage.mentionIds.includes(user.id) } : null
    }, { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذرت مزامنة المشروع.");
  }
}
