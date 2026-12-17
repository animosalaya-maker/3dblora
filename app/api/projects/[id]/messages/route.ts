import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectCan } from "@/lib/project-access";
import { findMentions, isElementRef, MESSAGE_MAX_LENGTH, sanitizeMessageBody, visibleMessagesWhere, type TeamMember } from "@/lib/project-collab";
import { jsonError, NO_STORE, readJson, serviceError, untrustedOrigin } from "@/lib/api-helpers";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const postSchema = z.object({
  body: z.string().max(MESSAGE_MAX_LENGTH * 2),
  elementRef: z.string().max(80).optional(),
  recipientId: z.string().uuid().optional()
}).strict();

/** Owner and members of the project, with display names. */
async function projectTeam(projectId: string): Promise<TeamMember[]> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { owner: { select: { id: true, email: true, displayName: true } }, members: { select: { user: { select: { id: true, email: true, displayName: true } } } } }
  });
  if (!project) return [];
  const people = [project.owner, ...project.members.map(member => member.user)];
  return people.map(person => ({ id: person.id, name: person.displayName ?? person.email.split("@")[0] }));
}

/** The latest 100 messages, oldest first. Every member can read. */
export async function GET(_request: NextRequest, context: Context) {
  const user = await getCurrentUser();
  if (!user) return jsonError("يلزم تسجيل الدخول.", 401);
  const { id } = await context.params;
  const role = await getProjectAccess(user.id, id);
  if (!role) return jsonError("المشروع غير موجود.", 404);
  const rows = await db.projectMessage.findMany({
    where: visibleMessagesWhere(id, user.id),
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, body: true, elementRef: true, resolvedAt: true, createdAt: true, authorId: true, recipientId: true, mentionIds: true, author: { select: { displayName: true, email: true } } }
  });
  const team = await projectTeam(id);
  const nameOf = (userId: string) => team.find(member => member.id === userId)?.name ?? "عضو سابق";
  const messages = rows.reverse().map(({ author, authorId, recipientId, mentionIds, ...message }) => ({
    ...message,
    mine: authorId === user.id,
    author: author ? author.displayName ?? author.email.split("@")[0] : "عضو سابق",
    private: recipientId !== null,
    to: recipientId ? (recipientId === user.id ? "أنت" : nameOf(recipientId)) : null,
    mentionsYou: mentionIds.includes(user.id)
  }));
  return NextResponse.json({
    messages,
    team: team.filter(member => member.id !== user.id),
    canPost: projectCan(role, "review"),
    canModerate: projectCan(role, "manage")
  }, { headers: NO_STORE });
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
    const team = await projectTeam(id);
    const recipientId = parsed.data.recipientId ?? null;
    const recipient = recipientId ? team.find(member => member.id === recipientId) : null;
    if (recipientId && (!recipient || recipientId === user.id)) return jsonError("المستلم ليس عضواً في هذا المشروع.", 400);
    // In a private message only the recipient can be mentioned; nobody else can read it.
    const mentionIds = findMentions(body, team).filter(memberId => memberId !== user.id && (!recipientId || memberId === recipientId));
    const message = await db.projectMessage.create({
      data: { projectId: id, authorId: user.id, body, elementRef: parsed.data.elementRef ?? null, recipientId, mentionIds },
      select: { id: true, body: true, elementRef: true, resolvedAt: true, createdAt: true }
    });
    return NextResponse.json({ message: { ...message, mine: true, author: user.displayName ?? user.email.split("@")[0], private: !!recipient, to: recipient?.name ?? null, mentionsYou: false } }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return serviceError(error, "تعذر إرسال الرسالة.");
  }
}
