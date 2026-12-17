import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProjectAccess } from "@/lib/project-access-server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { hasTrustedOrigin } from "@/lib/request-security";
import { readRequestTextLimited } from "@/lib/request-body";
import { assistantConversationTargetSchema } from "@/lib/assistant-conversation";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "no-store" };

const createSchema = assistantConversationTargetSchema.extend({
  title: z.string().trim().min(1).max(120).optional()
}).strict();

async function canAccessTarget(userId: string, target: z.infer<typeof assistantConversationTargetSchema>) {
  if (target.scope === "ACCOUNT") return true;
  return Boolean(target.projectId && await getProjectAccess(userId, target.projectId));
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const raw = {
    scope: request.nextUrl.searchParams.get("scope") === "project" ? "PROJECT_PRIVATE" : "ACCOUNT",
    ...(request.nextUrl.searchParams.get("projectId") ? { projectId: request.nextUrl.searchParams.get("projectId")! } : {})
  };
  const target = assistantConversationTargetSchema.safeParse(raw);
  if (!target.success) return NextResponse.json({ error: "نطاق محادثة المساعد غير صالح." }, { status: 400 });
  if (!await canAccessTarget(user.id, target.data)) return NextResponse.json({ error: "المشروع غير موجود أو لا تملك صلاحية الوصول إليه." }, { status: 404 });

  const conversation = await db.assistantConversation.findFirst({
    where: { ownerId: user.id, scope: target.data.scope, projectId: target.data.projectId ?? null },
    select: { id: true, scope: true, projectId: true, title: true, createdAt: true, updatedAt: true }
  });
  if (!conversation) return NextResponse.json({ conversation: null, messages: [] }, { headers: noStore });
  const messages = await db.assistantMessage.findMany({
    where: { conversationId: conversation.id },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, role: true, body: true, metadata: true, createdAt: true }
  });
  return NextResponse.json({ conversation, messages: messages.reverse() }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    const raw = await readRequestTextLimited(request, 4000);
    if (raw === null) return NextResponse.json({ error: "بيانات المحادثة أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "بيانات المحادثة غير صالحة." }, { status: 400 });
    const { title, ...target } = parsed.data;
    if (!await canAccessTarget(user.id, target)) return NextResponse.json({ error: "المشروع غير موجود أو لا تملك صلاحية الوصول إليه." }, { status: 404 });

    const conversation = await db.$transaction(async (tx) => {
      const existing = await tx.assistantConversation.findFirst({
        where: { ownerId: user.id, scope: target.scope, projectId: target.projectId ?? null }
      });
      if (existing) return existing;
      return tx.assistantConversation.create({
        data: { ownerId: user.id, scope: target.scope, projectId: target.projectId ?? null, ...(title ? { title } : {}) },
        select: { id: true, scope: true, projectId: true, title: true, createdAt: true, updatedAt: true }
      });
    });
    return NextResponse.json({ conversation }, { status: 201, headers: noStore });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "تعذر إنشاء محادثة المساعد." }, { status: 500 });
  }
}
