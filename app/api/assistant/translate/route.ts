import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { applyCadCommand, cadCommandSchema } from "@/lib/cad-commands";
import { hasTrustedOrigin } from "@/lib/request-security";

export const runtime = "nodejs";

const inputSchema = z.object({
  message: z.string().trim().min(2).max(2000),
  model: z.record(z.string(), z.unknown())
}).strict();

const outputSchema = z.object({
  reply: z.string().min(1).max(1000),
  command: z.unknown().nullable()
}).strict();

function extractOutputText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const output = (payload as { output?: unknown }).output;
  if (!Array.isArray(output)) return null;
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (part && typeof part === "object" && (part as { type?: string }).type === "output_text") {
        const text = (part as { text?: unknown }).text;
        if (typeof text === "string") return text;
      }
    }
  }
  return null;
}

export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: "مساعد BELORA الذكي غير متاح حالياً. يمكنك متابعة التصميم وحفظه، وسيتم تفعيل المساعد بعد استكمال إعداداته." }, { status: 503 });

  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    const raw = await request.text();
    if (raw.length > 30_000) return NextResponse.json({ error: "حجم الطلب أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 }); }
    const parsed = inputSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "اكتب طلباً واضحاً وأرسل نموذجاً صالحاً." }, { status: 400 });

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + process.env.OPENAI_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-6.2-sol",
        instructions: [
          "You are BELORA's parametric furniture design assistant.",
          "Return JSON only with keys reply and command. command is null or exactly one safe CAD command.",
          "Supported commands: set_dimensions with integer width/height/depth in millimeters; set_doors with count; set_shelves with count; set_thickness with thickness; set_finish with oak, walnut, or black; reset.",
          "Never invent unsupported geometry, joinery, hardware, or manufacturing claims. If the request needs unsupported features, explain this in Arabic in reply and set command to null.",
          "Use the current model supplied by the user. Do not change unspecified properties. Validate dimensions within sensible bounds: width 300-6000, height 300-4000, depth 200-1500 mm; doors 1-12; shelves 0-20; thickness 12-40 mm.",
          "If the user asks a question rather than a model change, answer briefly in Arabic and set command to null.",
          "Do not claim a change was applied; the server will validate the command."
        ].join("\n"),
        input: JSON.stringify({ request: parsed.data.message, current_model: parsed.data.model }),
        text: { format: { type: "json_object" } },
        max_output_tokens: 500
      }),
      signal: AbortSignal.timeout(25_000)
    });

    if (!response.ok) {
      const status = response.status;
      return NextResponse.json({ error: status === 429 ? "خدمة الذكاء الاصطناعي مزدحمة، حاول بعد قليل." : "تعذر على مساعد التصميم معالجة الطلب حالياً." }, { status: status === 429 ? 503 : 502 });
    }
    const payload: unknown = await response.json();
    const outputText = extractOutputText(payload);
    if (!outputText) return NextResponse.json({ error: "لم يرجع المساعد نتيجة قابلة للقراءة." }, { status: 502 });
    let decoded: unknown;
    try { decoded = JSON.parse(outputText); } catch { return NextResponse.json({ error: "صيغة نتيجة المساعد غير صالحة." }, { status: 502 }); }
    const result = outputSchema.safeParse(decoded);
    if (!result.success) return NextResponse.json({ error: "نتيجة المساعد لا تطابق صيغة الأوامر المعتمدة." }, { status: 502 });

    if (result.data.command === null) {
      return NextResponse.json({ reply: result.data.reply, command: null }, { headers: { "Cache-Control": "no-store" } });
    }
    const command = cadCommandSchema.safeParse(result.data.command);
    if (!command.success) return NextResponse.json({ reply: "هذا التعديل غير مدعوم أو يتجاوز حدود التصميم الحالية.", command: null }, { headers: { "Cache-Control": "no-store" } });
    try {
      const updatedModel = applyCadCommand(parsed.data.model, command.data);
      return NextResponse.json({ reply: result.data.reply, command: command.data, model: updatedModel }, { headers: { "Cache-Control": "no-store" } });
    } catch {
      return NextResponse.json({ reply: "لم أطبق التعديل لأن المقاسات الحالية أو المطلوبة غير صالحة.", command: null }, { headers: { "Cache-Control": "no-store" } });
    }
  } catch {
    return NextResponse.json({ error: "حدث خطأ أثناء الاتصال بمساعد التصميم." }, { status: 502 });
  }
}
