import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectCan } from "@/lib/project-access";
import { enforceRateLimit } from "@/lib/rate-limit";
import { hasTrustedOrigin } from "@/lib/request-security";
import { readRequestTextLimited } from "@/lib/request-body";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "no-store" };
const createSchema = z.object({
  requestText: z.string().trim().min(2).max(2000),
  reply: z.string().trim().min(1).max(2000),
  commands: z.array(z.unknown()).max(12).default([]),
  changes: z.array(z.string().max(240)).max(30).default([])
}).strict();
const updateSchema = z.object({
  logId: z.string().uuid(),
  status: z.enum(["APPLIED", "CANCELLED"])
}).strict();

type Context = { params: Promise<{ id: string }> };

async function ownedConversation(userId: string, id: string) {
  if (!z.string().uuid().safeParse(id).success) return null;
  const conversation = await db.assistantConversation.findFirst({
    where: { id, ownerId: userId },
    select: { id: true, projectId: true }
  });
  if (!conversation) return null;
  if (conversation.projectId && !await getProjectAccess(userId, conversation.projectId)) return null;
  return conversation;
}

export async function POST(request: NextRequest, context: Context) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    const raw = await readRequestTextLimited(request, 12000);
    if (raw === null) return NextResponse.json({ error: "بيانات سجل المساعد أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "بيانات سجل المساعد غير صالحة." }, { status: 400 });
    const { id } = await context.params;
    const conversation = await ownedConversation(user.id, id);
    if (!conversation) return NextResponse.json({ error: "المحادثة غير موجودة أو لا تملك صلاحية الوصول إليها." }, { status: 404 });
    if (conversation.projectId) {
      const role = await getProjectAccess(user.id, conversation.projectId);
      if (!role || !projectCan(role, "edit")) return NextResponse.json({ error: "صلاحيتك لا تسمح بتسجيل أو اعتماد أوامر تعديل لهذا المشروع." }, { status: 403 });
    }

    const saved = await db.$transaction(async (tx) => {
      const userMessage = await tx.assistantMessage.create({
        data: { conversationId: id, authorId: user.id, role: "USER", body: parsed.data.requestText }
      });
      const assistantMessage = await tx.assistantMessage.create({
        data: { conversationId: id, role: "ASSISTANT", body: parsed.data.reply, metadata: { changes: parsed.data.changes } }
      });
      const commandLog = parsed.data.commands.length ? await tx.assistantCommandLog.create({
        data: {
          conversationId: id,
          requesterId: user.id,
          projectId: conversation.projectId,
          messageId: assistantMessage.id,
          requestText: parsed.data.requestText,
          commands: parsed.data.commands as Prisma.InputJsonValue,
          result: { changes: parsed.data.changes },
          status: "PROPOSED"
        },
        select: { id: true }
      }) : null;
      await tx.assistantConversation.update({ where: { id }, data: { updatedAt: new Date() } });
      return { userMessage, assistantMessage, commandLog };
    });
    return NextResponse.json({ ...saved }, { status: 201, headers: noStore });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر حفظ سجل المساعد." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: Context) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  try {
    const raw = await readRequestTextLimited(request, 2000);
    if (raw === null) return NextResponse.json({ error: "بيانات تحديث السجل كبيرة." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "بيانات تحديث السجل غير صالحة." }, { status: 400 });
    const { id } = await context.params;
    const conversation = await ownedConversation(user.id, id);
    if (!conversation) return NextResponse.json({ error: "المحادثة غير موجودة أو لا تملك صلاحية الوصول إليها." }, { status: 404 });
    if (conversation.projectId) {
      const role = await getProjectAccess(user.id, conversation.projectId);
      if (!role || !projectCan(role, "edit")) return NextResponse.json({ error: "صلاحيتك لا تسمح بتسجيل أو اعتماد أوامر تعديل لهذا المشروع." }, { status: 403 });
    }
    const updated = await db.assistantCommandLog.updateMany({
      where: { id: parsed.data.logId, conversationId: id, requesterId: user.id, status: "PROPOSED" },
      data: { status: parsed.data.status, result: { clientConfirmed: parsed.data.status === "APPLIED" } }
    });
    if (updated.count !== 1) return NextResponse.json({ error: "سجل الأمر غير موجود أو تمت معالجته مسبقاً." }, { status: 409 });
    return NextResponse.json({ success: true }, { headers: noStore });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر تحديث سجل الأمر." }, { status: 500 });
  }
}
