import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { enforceAiLimit, enforceRateLimit } from "@/lib/rate-limit";
import { hasTrustedOrigin } from "@/lib/request-security";
import { readRequestTextLimited } from "@/lib/request-body";
import { mapGeminiFailure } from "@/lib/assistant-errors";
import { assistantGenerationConfig, assistantRequestTimeoutMs, extractGeminiText, geminiFinishReason } from "@/lib/assistant-generation";
import { assistantProvider, getGeminiModel } from "@/lib/assistant-provider";
import { assistantLanguageInstruction, assistantLanguages } from "@/lib/assistant-language";
import { assistantImageMimeTypes, MAX_ASSISTANT_IMAGE_BYTES, hasMatchingImageSignature } from "@/lib/assistant-image";
import { userPlan } from "@/lib/plan-usage";
import { planLimitMessage } from "@/lib/plans";

export const runtime = "nodejs";

const inputSchema = z.object({
  imageData: z.string().min(16).max(7_000_000),
  mimeType: z.enum(assistantImageMimeTypes),
  prompt: z.string().trim().max(1200).optional(),
  referenceDimension: z.object({
    axis: z.enum(["width", "height", "depth", "diameter"]),
    millimeters: z.number().int().min(1).max(10000)
  }).strict().optional(),
  language: z.enum(assistantLanguages).optional()
}).strict();

const analysisSchema = z.object({
  summary: z.string().min(1).max(1200),
  detected_product: z.string().max(200),
  visible_components: z.array(z.string().max(160)).max(30),
  approximate_dimensions: z.array(z.object({
    axis: z.enum(["width", "height", "depth", "diameter", "unknown"]),
    estimate: z.string().max(100),
    confidence: z.enum(["low", "medium", "high"])
  }).strict()).max(12),
  materials_and_finishes: z.array(z.string().max(160)).max(20),
  missing_information: z.array(z.string().max(200)).max(15),
  safety_notes: z.array(z.string().max(240)).max(10)
}).strict();

export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "خدمة تحليل الصور غير مهيأة حالياً." }, { status: 503 });

  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    const ai = await enforceAiLimit(user.id, (await userPlan(user.id)).limits.aiPerDay);
    if (!ai.success) return NextResponse.json({ error: ai.daily ? planLimitMessage("aiPerDay", ai.perDay) : "طلبات كثيرة للمساعد خلال دقيقة، انتظر قليلاً." }, { status: 429 });
    const raw = await readRequestTextLimited(request, 7200000);
    if (raw === null) return NextResponse.json({ error: "حجم الصورة أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 }); }
    const parsed = inputSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "أرسل صورة JPG أو PNG أو WebP صالحة." }, { status: 400 });

    const imageBuffer = Buffer.from(parsed.data.imageData, "base64");
    if (imageBuffer.length === 0 || imageBuffer.length > MAX_ASSISTANT_IMAGE_BYTES) {
      return NextResponse.json({ error: "يجب ألا يتجاوز حجم الصورة 5 ميغابايت." }, { status: 413 });
    }
    if (imageBuffer.toString("base64").replace(/=+$/, "") !== parsed.data.imageData.replace(/=+$/, "")) {
      return NextResponse.json({ error: "بيانات الصورة غير صالحة." }, { status: 400 });
    }
    if (!hasMatchingImageSignature(imageBuffer, parsed.data.mimeType)) {
      return NextResponse.json({ error: "نوع الصورة لا يطابق محتوى الملف. أعد اختيار صورة JPG أو PNG أو WebP صحيحة." }, { status: 415 });
    }

    const response = await assistantProvider.generateContent(getGeminiModel("complex"), apiKey, {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: [
            "You are BLORA CAD's visual product-design analyst. Analyze the supplied image for visible product structure only.",
            assistantLanguageInstruction(parsed.data.language ?? "auto"),
            "Return JSON only with: summary, detected_product, visible_components (array), approximate_dimensions (array of {axis, estimate, confidence}), materials_and_finishes (array), missing_information (array), safety_notes (array).",
            "Never invent exact measurements from pixels or perspective. State that dimensions are approximate visual estimates and mark confidence low unless a known reference scale is clearly visible. Ask for a reference measurement when scale is unknown.",
            parsed.data.referenceDimension
              ? "The user supplied a known reference dimension: the visible " + parsed.data.referenceDimension.axis + " is " + parsed.data.referenceDimension.millimeters + " mm. Use it only as a visual scale reference to estimate other visible dimensions proportionally. Account for perspective distortion, lower confidence for axes not parallel to the reference plane, and explicitly state that estimates are not a calibrated scan or manufacturing measurements."
              : "No known reference measurement was supplied. Do not infer absolute dimensions from image pixels; provide qualitative observations and request one visible real-world measurement for scale.",
            "Distinguish visible facts from guesses. Do not claim hidden joinery, internal structure, material grade, load capacity, electrical safety, or manufacturing tolerances from appearance alone.",
            "This endpoint is analysis-only: do not emit CAD commands, do not claim to edit the user's project, and do not infer dimensions that cannot be seen.",
            "User's additional request: " + (parsed.data.prompt || "Describe the visible product and its design features.")
          ].join("\n") }] },
          contents: [{ role: "user", parts: [
            { text: "Analyze this product/design image and return the requested structured visual report." },
            { inlineData: { mimeType: parsed.data.mimeType, data: parsed.data.imageData } }
          ] }],
          generationConfig: assistantGenerationConfig
        }),
        signal: AbortSignal.timeout(assistantRequestTimeoutMs)
      }
    );

    if (!response.ok) {
      const failure = await mapGeminiFailure(response);
      return NextResponse.json({ error: failure.error, kind: failure.kind }, { status: failure.status });
    }
    const payload: unknown = await response.json();
    if (geminiFinishReason(payload) === "MAX_TOKENS") {
      return NextResponse.json({ error: "تعذر إكمال تحليل الصورة. جرّب صورة أوضح أو طلباً أقصر." }, { status: 422 });
    }
    const outputText = extractGeminiText(payload);
    if (!outputText) return NextResponse.json({ error: "لم يرجع تحليل قابل للقراءة." }, { status: 502 });
    let decoded: unknown;
    try { decoded = JSON.parse(outputText); } catch { return NextResponse.json({ error: "صيغة تحليل الصورة غير صالحة." }, { status: 502 }); }
    const result = analysisSchema.safeParse(decoded);
    if (!result.success) return NextResponse.json({ error: "نتيجة تحليل الصورة لا تطابق الصيغة المطلوبة." }, { status: 502 });
    return NextResponse.json({ analysis: result.data, applied: false, notice: "هذا تحليل بصري أولي فقط؛ لم يتم تعديل التصميم. يجب تأكيد القياسات قبل اعتمادها هندسياً." }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return NextResponse.json({ error: timedOut ? "استغرق تحليل الصورة وقتاً أطول من المعتاد." : "حدث خطأ أثناء تحليل الصورة." }, { status: timedOut ? 504 : 502 });
  }
}
