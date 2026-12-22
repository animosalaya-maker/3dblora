import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectCan } from "@/lib/project-access";
import { enforceAiLimit, enforceRateLimit } from "@/lib/rate-limit";
import { applyCadCommands, cadCommandSchema, describeModelChanges, MAX_COMMANDS_PER_REQUEST, type CadCommand } from "@/lib/cad-commands";
import { hasTrustedOrigin } from "@/lib/request-security";
import { readRequestTextLimited } from "@/lib/request-body";
import { mapGeminiFailure } from "@/lib/assistant-errors";
import { assistantGenerationConfig, assistantRequestTimeoutMs, extractGeminiText, geminiFinishReason } from "@/lib/assistant-generation";
import { assistantProvider, getGeminiModel } from "@/lib/assistant-provider";
import { assistantLanguageInstruction, assistantLanguages } from "@/lib/assistant-language";
import { userPlan } from "@/lib/plan-usage";
import { planLimitMessage } from "@/lib/plans";

export const runtime = "nodejs";

const GEMINI_TIMEOUT_MS = assistantRequestTimeoutMs;
const inputSchema = z.object({
  message: z.string().trim().min(2).max(2000),
  model: z.record(z.string(), z.unknown()),
  language: z.enum(assistantLanguages).optional(),
  projectId: z.string().uuid().optional()
}).strict();

// The model may return a list of commands (preferred) or the older single `command` field.
const outputSchema = z.object({
  reply: z.string().min(1).max(1000),
  commands: z.array(z.unknown()).max(MAX_COMMANDS_PER_REQUEST).optional(),
  command: z.unknown().nullable().optional()
}); // extra keys from the model are ignored; every command is validated separately below

const noStore = { "Cache-Control": "no-store" };


export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "مساعد BLORA CAD الذكي غير متاح حالياً. يمكنك متابعة التصميم وحفظه، وسيتم تفعيل المساعد بعد استكمال إعداداته.", kind: "config" }, { status: 503 });

  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً.", kind: "rate_limit" }, { status: 429 });
    const ai = await enforceAiLimit(user.id, (await userPlan(user.id)).limits.aiPerDay);
    if (!ai.success) return NextResponse.json({ error: ai.daily ? planLimitMessage("aiPerDay", ai.perDay) : "طلبات كثيرة للمساعد خلال دقيقة، انتظر قليلاً." }, { status: 429 });
    const raw = await readRequestTextLimited(request, 30_000);
    if (raw === null) return NextResponse.json({ error: "حجم الطلب أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 }); }
    const parsed = inputSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "اكتب طلباً واضحاً وأرسل نموذجاً صالحاً." }, { status: 400 });
    if (parsed.data.projectId) {
      const role = await getProjectAccess(user.id, parsed.data.projectId);
      if (!role) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
      if (!projectCan(role, "edit")) return NextResponse.json({ error: "صلاحيتك للقراءة فقط؛ لا يمكنك طلب تعديل عبر المساعد." }, { status: 403 });
    }


    let response: Response;
    const geminiRequest: RequestInit = {
        method: "POST",
        headers: {
          "x-goog-api-key": apiKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: [
            "You are BLORA CAD's parametric design assistant. Users may write in Arabic, English, or Turkish.",
            assistantLanguageInstruction(parsed.data.language ?? "auto"),
            "This endpoint currently applies only the validated cabinet/wardrobe CAD model and the commands listed below. For other product types or disciplines, answer helpfully but return commands = []; never pretend that an unsupported product model was changed.",
            "Return JSON only, with keys reply (short text in the requested language) and commands (an array, possibly empty, of at most " + MAX_COMMANDS_PER_REQUEST + " safe CAD commands applied in order).",
            "Supported commands: {\"type\":\"set_dimensions\", width?, height?, depth?} integers in millimeters; {\"type\":\"set_doors\",\"count\"}; {\"type\":\"set_shelves\",\"count\"}; {\"type\":\"set_thickness\",\"thickness\"}; {\"type\":\"set_finish\",\"finish\":\"oak\"|\"walnut\"|\"black\"}; {\"type\":\"reset\"}.",
            "Finish mapping: سنديان/بلوط/خشب فاتح/oak -> oak; جوز/خشب غامق/walnut -> walnut; أسود/black -> black. Other colors or materials are not supported: say so in reply and do not guess.",
            "Convert units to millimeters (1 cm = 10 mm, 1 m = 1000 mm). Relative requests (e.g. أعرض بـ 20 سم) are computed from current_model.",
            "Bounds: width 300-6000, height 300-4000, depth 200-1500 mm; doors 1-12; shelves 0-20; thickness 12-40 mm. If a value is out of bounds, do not send that command; explain the allowed range in reply.",
            "Only change what the user asked for. Never touch unspecified properties. Never invent unsupported geometry, joinery, hardware, drawers, lighting or manufacturing claims; explain briefly and return no command for those.",
            "If the user asks a question rather than a change, answer briefly in the requested language with commands = [].",
            "Do not claim a change was applied; the server validates and applies commands."
          ].join("\n") }] },
          contents: [{ role: "user", parts: [{ text: JSON.stringify({ request: parsed.data.message, current_model: parsed.data.model }) }] }],
          generationConfig: assistantGenerationConfig
        }),
        signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS)
    };
    try {
      response = await assistantProvider.generateContent(getGeminiModel("complex"), apiKey, geminiRequest);
      // Gemini occasionally returns 503 during a brief capacity spike; retry once before reporting it as busy.
      if (response.status === 503) {
        await new Promise((resolve) => setTimeout(resolve, 900));
        response = await assistantProvider.generateContent(getGeminiModel("complex"), apiKey, geminiRequest);
      }
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      return NextResponse.json(
        { error: timedOut ? "استغرق مساعد التصميم وقتاً أطول من المعتاد. حاول مرة أخرى بطلب أقصر." : "تعذر الاتصال بخدمة الذكاء الاصطناعي حالياً.", kind: timedOut ? "timeout" : "network" },
        { status: timedOut ? 504 : 502 }
      );
    }

    if (!response.ok) {
      const failure = await mapGeminiFailure(response);
      return NextResponse.json({ error: failure.error, kind: failure.kind }, { status: failure.status });
    }
    const payload: unknown = await response.json();
    if (geminiFinishReason(payload) === "MAX_TOKENS") {
      return NextResponse.json({ error: "طلبك طويل أو متشعّب. اكتبه بجملة أقصر أو قسّمه إلى طلبين.", kind: "too_long" }, { status: 422 });
    }
    const outputText = extractGeminiText(payload);
    if (!outputText) return NextResponse.json({ error: "لم يرجع المساعد نتيجة قابلة للقراءة، حاول مرة أخرى." }, { status: 502 });
    let decoded: unknown;
    try { decoded = JSON.parse(outputText); } catch { return NextResponse.json({ error: "صيغة نتيجة المساعد غير صالحة، حاول مرة أخرى." }, { status: 502 }); }
    const result = outputSchema.safeParse(decoded);
    if (!result.success) return NextResponse.json({ error: "نتيجة المساعد لا تطابق صيغة الأوامر المعتمدة، حاول صياغة الطلب بشكل آخر." }, { status: 502 });

    const rawCommands = result.data.commands ?? (result.data.command == null ? [] : [result.data.command]);
    if (rawCommands.length === 0) {
      return NextResponse.json({ reply: result.data.reply, commands: [], changes: [], applied: false }, { headers: noStore });
    }

    const commands: CadCommand[] = [];
    for (const candidate of rawCommands) {
      const command = cadCommandSchema.safeParse(candidate);
      if (!command.success) {
        return NextResponse.json({ reply: "لم أطبق أي تعديل: أحد التعديلات المطلوبة غير مدعوم أو يتجاوز حدود التصميم.", commands: [], changes: [], applied: false }, { headers: noStore });
      }
      commands.push(command.data);
    }

    try {
      const updatedModel = applyCadCommands(parsed.data.model, commands);
      const changes = describeModelChanges(parsed.data.model, updatedModel, parsed.data.language ?? "auto", parsed.data.message);
      return NextResponse.json({ reply: result.data.reply, commands, model: updatedModel, changes, applied: changes.length > 0 }, { headers: noStore });
    } catch {
      return NextResponse.json({ reply: "لم أطبق التعديل لأن المقاسات الحالية أو المطلوبة غير صالحة.", commands: [], changes: [], applied: false }, { headers: noStore });
    }
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") {
      return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    }
    return NextResponse.json({ error: "حدث خطأ أثناء الاتصال بمساعد التصميم." }, { status: 502 });
  }
}
