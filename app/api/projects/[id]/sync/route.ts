import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getProjectAccess } from "@/lib/project-access-server";
import { EDITOR_MODES, isElementRef } from "@/lib/project-collab";
import { projectSyncState } from "@/lib/project-sync-state";
import { jsonError, NO_STORE, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const syncSchema = z.object({ mode: z.enum(EDITOR_MODES), focus: z.string().max(80).nullable().optional() }).strict();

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
    const focus = isElementRef(body.data.focus) ? body.data.focus : null;
    await db.projectPresence.upsert({
      where: { projectId_userId: { projectId: id, userId: user.id } },
      create: { projectId: id, userId: user.id, mode: body.data.mode, focus, lastSeenAt: now },
      update: { mode: body.data.mode, focus, lastSeenAt: now }
    });
    return NextResponse.json(await projectSyncState(id, user.id, role, now), { headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذرت مزامنة المشروع.");
  }
}
