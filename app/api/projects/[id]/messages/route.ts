import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectCan } from "@/lib/project-access";
import { isElementRef, MESSAGE_MAX_LENGTH, sanitizeMessageBody } from "@/lib/project-collab";
import { jsonError, NO_STORE, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const postSchema = z.object({
  body: z.string().max(MESSAGE_MAX_LENGTH * 2),
  elementRef: z.string().max(80).optional()
}).strict();

/** The latest 100 messages, oldest first. Every member can read. */
export async function GET(_request: NextRequest, context: Context) {
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  const { id } = await context.params;
  const role = await getProjectAccess(user.id, id);
  if (!role) return jsonError("المشروع غير موجود.", 404);
  const rows = await db.projectMessage.findMany({
    where: { projectId: id, deletedAt: null },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, body: true, elementRef: true, resolvedAt: true, createdAt: true, authorId: true, author: { select: { displayName: true, email: true } } }
  });
  const messages = rows.reverse().map(({ author, authorId, ...message }) => ({
    ...message,
    mine: authorId === user.id,
    author: author ? author.displayName ?? author.email.split("@")[0] : "عضو سابق"
  }));
  return NextResponse.json({ messages, canPost: projectCan(role, "review"), canModerate: projectCan(role, "manage") }, { headers: NO_STORE });
}

/** Owners, editors and reviewers can write; viewers read only. */
export async function POST(request: NextRequest, context: Context) {
  const bad = untrustedOrigin(request); if (bad) return bad;
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  try {
    if (!(await enforceRateLimit(user.id, "projects")).success) return jsonError("طلبات كثيرة، حاول لاحقاً.", 429);
    const { id } = await context.params;
    const role = await getProjectAccess(user.id, id);
    if (!role) return jsonError("المشروع غير موجود.", 404);
    if (!projectCan(role, "review")) return jsonError("صلاحية المشاهدة لا تسمح بالكتابة في المحادثة.", 403);
    const parsed = await readJson(request, postSchema, 10_000, "الرسالة غير صالحة.");
    if (!parsed.ok) return parsed.response;
    const body = sanitizeMessageBody(parsed.data.body);
    if (!body) return jsonError("اكتب رسالة لا تتجاوز " + MESSAGE_MAX_LENGTH + " حرف.", 400);
    if (parsed.data.elementRef !== undefined && !isElementRef(parsed.data.elementRef)) return jsonError("مرجع العنصر غير صالح.", 400);
    const message = await db.projectMessage.create({
      data: { projectId: id, authorId: user.id, body, elementRef: parsed.data.elementRef ?? null },
      select: { id: true, body: true, elementRef: true, resolvedAt: true, createdAt: true }
    });
    return NextResponse.json({ message: { ...message, mine: true, author: user.displayName ?? user.email.split("@")[0] } }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر إرسال الرسالة.");
  }
}
