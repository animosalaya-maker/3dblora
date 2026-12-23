import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { enforceAiLimit } from "@/lib/rate-limit";
import { hasTrustedOrigin } from "@/lib/request-security";
import { readRequestTextLimited } from "@/lib/request-body";
import { mapGeminiFailure } from "@/lib/assistant-errors";
import { extractGeminiText } from "@/lib/assistant-generation";
import { assistantProvider, getGeminiModel } from "@/lib/assistant-provider";
import { userPlan } from "@/lib/plan-usage";
import { planLimitMessage } from "@/lib/plans";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "no-store" };
// up to about a minute of 16 kHz mono speech as WAV, base64-encoded
const inputSchema = z.object({ audio: z.string().min(100).max(2_800_000).regex(/^[A-Za-z0-9+/=]+$/), language: z.enum(["auto", "ar", "en", "tr"]).optional() }).strict();

/** Speech to text for voice input where the browser has none of its own (the Windows app). Gemini only. */
export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "الإدخال الصوتي غير متاح حالياً." }, { status: 503 });
  try {
    const ai = await enforceAiLimit(user.id, (await userPlan(user.id)).limits.aiPerDay);
    if (!ai.success) return NextResponse.json({ error: ai.daily ? planLimitMessage("aiPerDay", ai.perDay) : "طلبات كثيرة للمساعد خلال دقيقة، انتظر قليلاً." }, { status: 429 });
    const raw = await readRequestTextLimited(request, 2_900_000);
    if (raw === null) return NextResponse.json({ error: "التسجيل أطول من دقيقة. سجّل طلباً أقصر." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 }); }
    const parsed = inputSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "التسجيل غير صالح." }, { status: 400 });
    const hint = parsed.data.language === "tr" ? "Turkish" : parsed.data.language === "en" ? "English" : parsed.data.language === "ar" ? "Arabic (any dialect)" : "Arabic (any dialect), Turkish or English";
    const response = await assistantProvider.generateContent(getGeminiModel("fast"), apiKey, {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [
          { inline_data: { mime_type: "audio/wav", data: parsed.data.audio } },
          { text: `Transcribe this voice message exactly as spoken (${hint}), in its own script, keeping numbers as digits. Output only the transcript, nothing else. If there is no speech, output nothing.` }
        ] }],
        generationConfig: { maxOutputTokens: 600, thinkingConfig: { thinkingLevel: "LOW" } }
      }),
      signal: AbortSignal.timeout(30_000)
    });
    if (!response.ok) {
      const failure = await mapGeminiFailure(response);
      return NextResponse.json({ error: failure.error }, { status: failure.status });
    }
    const text = (extractGeminiText(await response.json()) ?? "").slice(0, 2000);
    return NextResponse.json({ text }, { headers: noStore });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return NextResponse.json({ error: timedOut ? "تأخر تحويل الصوت لكتابة، جرّب مرة تانية." : "تعذر تحويل الصوت لكتابة." }, { status: timedOut ? 504 : 502 });
  }
}
