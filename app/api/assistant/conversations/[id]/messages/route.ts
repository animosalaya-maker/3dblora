import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProjectAccess } from "@/lib/project-access-server";
import { enforceAiLimit, enforceRateLimit } from "@/lib/rate-limit";
import { hasTrustedOrigin } from "@/lib/request-security";
import { readRequestTextLimited } from "@/lib/request-body";
import { assistantProvider, getGeminiModel } from "@/lib/assistant-provider";
import { assistantGenerationConfig, assistantRequestTimeoutMs, extractGeminiText, geminiFinishReason } from "@/lib/assistant-generation";
import { mapGeminiFailure } from "@/lib/assistant-errors";
import { assistantLanguageInstruction, assistantLanguages } from "@/lib/assistant-language";
import { assistantImageMimeTypes, MAX_ASSISTANT_IMAGE_BYTES, hasMatchingImageSignature } from "@/lib/assistant-image";
import { userPlan } from "@/lib/plan-usage";
import { planLimitMessage } from "@/lib/plans";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "no-store" };

const requestSchema = z.object({
  body: z.string().trim().max(2000).optional(),
  language: z.enum(assistantLanguages).optional(),
  imageData: z.string().min(16).max(7_000_000).optional(),
  mimeType: z.enum(assistantImageMimeTypes).optional()
}).strict().superRefine((value, context) => {
  if (!value.body && !value.imageData) context.addIssue({ code: "custom", path: ["body"], message: "A message or image is required." });
  if (Boolean(value.imageData) !== Boolean(value.mimeType)) context.addIssue({ code: "custom", path: ["mimeType"], message: "Image data and MIME type must be supplied together." });
});

const outputSchema = z.object({ reply: z.string().trim().min(1).max(2000) }).strict();

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const { id } = await context.params;
  const conversation = await db.assistantConversation.findFirst({
    where: { id, ownerId: user.id },
    select: { id: true, projectId: true }
  });
  if (!conversation) return NextResponse.json({ error: "المحادثة غير موجودة." }, { status: 404 });
  if (conversation.projectId && !await getProjectAccess(user.id, conversation.projectId)) {
    return NextResponse.json({ error: "لم تعد تملك صلاحية الوصول إلى هذا المشروع." }, { status: 404 });
  }
  const messages = await db.assistantMessage.findMany({
    where: { conversationId: id },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, role: true, body: true, metadata: true, createdAt: true }
  });
  return NextResponse.json({ messages: messages.reverse() }, { headers: noStore });
}

export async function POST(request: NextRequest, context: Context) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "مساعد BLORA CAD غير مهيأ حالياً. يمكنك متابعة العمل اليدوي وحفظ المشروع." , kind: "config" }, { status: 503 });

  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    const ai = await enforceAiLimit(user.id, (await userPlan(user.id)).limits.aiPerDay);
    if (!ai.success) return NextResponse.json({ error: ai.daily ? planLimitMessage("aiPerDay", ai.perDay) : "طلبات كثيرة للمساعد خلال دقيقة، انتظر قليلاً." }, { status: 429 });
    const raw = await readRequestTextLimited(request, 7_200_000);
    if (raw === null) return NextResponse.json({ error: "حجم الرسالة أو الصورة أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "صيغة البيانات غير صالحة." }, { status: 400 }); }
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "أرسل رسالة نصية أو صورة JPG أو PNG أو WebP صالحة." }, { status: 400 });

    const { id } = await context.params;
    const conversation = await db.assistantConversation.findFirst({
      where: { id, ownerId: user.id },
      select: { id: true, projectId: true }
    });
    if (!conversation) return NextResponse.json({ error: "المحادثة غير موجودة." }, { status: 404 });
    let projectContext = "";
    if (conversation.projectId) {
      if (!await getProjectAccess(user.id, conversation.projectId)) {
        return NextResponse.json({ error: "لم تعد تملك صلاحية الوصول إلى هذا المشروع." }, { status: 404 });
      }
      const project = await db.project.findUnique({
        where: { id: conversation.projectId },
        select: { name: true, category: true }
      });
      if (!project) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
      projectContext = "Current project name: " + project.name + ". Project category: " + project.category + ".";
    }

    let imageBuffer: Buffer | null = null;
    if (parsed.data.imageData && parsed.data.mimeType) {
      imageBuffer = Buffer.from(parsed.data.imageData, "base64");
      if (imageBuffer.length === 0 || imageBuffer.length > MAX_ASSISTANT_IMAGE_BYTES) {
        return NextResponse.json({ error: "يجب ألا يتجاوز حجم الصورة أو ملف PDF 5 ميغابايت." }, { status: 413 });
      }
      if (imageBuffer.toString("base64").replace(/=+$/, "") !== parsed.data.imageData.replace(/=+$/, "")) {
        return NextResponse.json({ error: "بيانات الصورة غير صالحة." }, { status: 400 });
      }
      if (!hasMatchingImageSignature(imageBuffer, parsed.data.mimeType)) {
        return NextResponse.json({ error: "نوع الصورة لا يطابق محتوى الملف." }, { status: 415 });
      }
    }

    const history = await db.assistantMessage.findMany({
      where: { conversationId: id, role: { in: ["USER", "ASSISTANT"] } },
      orderBy: { createdAt: "desc" },
      take: 12,
      select: { role: true, body: true }
    });
    const userText = parsed.data.body || (imageBuffer ? "حلّل الصورة المرفقة واشرح ما يمكن ملاحظته." : "");
    const userMessage = await db.assistantMessage.create({
      data: {
        conversationId: id,
        authorId: user.id,
        role: "USER",
        body: userText || "صورة مرفقة",
        metadata: { imageAttached: Boolean(imageBuffer), ...(parsed.data.mimeType ? { mimeType: parsed.data.mimeType } : {}) }
      },
      select: { id: true, role: true, body: true, metadata: true, createdAt: true }
    });

    type GeminiContentPart = { text?: string; inlineData?: { mimeType: string; data: string } };
    const contents: Array<{ role: "user" | "model"; parts: GeminiContentPart[] }> = history.reverse().map((item) => ({
      role: item.role === "ASSISTANT" ? "model" : "user",
      parts: [{ text: item.body }]
    }));
    contents.push({
      role: "user",
      parts: [
        { text: userText || "Analyze the attached design image." },
        ...(imageBuffer && parsed.data.mimeType ? [{ inlineData: { mimeType: parsed.data.mimeType, data: parsed.data.imageData! } }] : [])
      ]
    });

    const prompt = [
      "You are the BLORA CAD project design assistant. Help with engineering and product-design questions in Arabic, English, or Turkish.",
      assistantLanguageInstruction(parsed.data.language ?? "auto"),
      projectContext,
      "Return JSON only with one key: reply. Be accurate and concise. Distinguish visible facts from assumptions. Never claim you changed or saved a CAD model: this conversation endpoint is advisory and does not execute CAD commands. If the user requests a model edit, explain the needed next step and do not claim it was applied.",
      "For image analysis, do not infer exact dimensions from pixels. Ask for a known reference measurement when scale is unknown. Do not claim structural, electrical, material-strength, or manufacturing safety from an image alone."
    ].filter(Boolean).join("\n");

    const response = await assistantProvider.generateContent(getGeminiModel("fast"), apiKey, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: prompt }] },
        contents,
        generationConfig: assistantGenerationConfig
      }),
      signal: AbortSignal.timeout(assistantRequestTimeoutMs)
    });
    if (!response.ok) {
      const failure = await mapGeminiFailure(response);
      return NextResponse.json({ error: failure.error, kind: failure.kind }, { status: failure.status });
    }
    const payload: unknown = await response.json();
    if (geminiFinishReason(payload) === "MAX_TOKENS") {
      return NextResponse.json({ error: "الرد طويل جداً. قسّم طلبك إلى أسئلة أصغر." }, { status: 422 });
    }
    const outputText = extractGeminiText(payload);
    if (!outputText) return NextResponse.json({ error: "لم يرجع المساعد نتيجة قابلة للقراءة." }, { status: 502 });
    let decoded: unknown;
    try { decoded = JSON.parse(outputText); } catch { return NextResponse.json({ error: "صيغة رد المساعد غير صالحة." }, { status: 502 }); }
    const result = outputSchema.safeParse(decoded);
    if (!result.success) return NextResponse.json({ error: "رد المساعد لا يطابق الصيغة المطلوبة." }, { status: 502 });

    const assistantMessage = await db.assistantMessage.create({
      data: { conversationId: id, role: "ASSISTANT", body: result.data.reply },
      select: { id: true, role: true, body: true, metadata: true, createdAt: true }
    });
    await db.assistantConversation.update({ where: { id }, data: { updatedAt: new Date() } });
    return NextResponse.json({ userMessage, assistantMessage }, { headers: noStore });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return NextResponse.json({ error: timedOut ? "استغرق المساعد وقتاً أطول من المعتاد." : "حدث خطأ أثناء الاتصال بمساعد التصميم." }, { status: timedOut ? 504 : 502 });
  }
}
