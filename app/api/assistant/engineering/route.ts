import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { hasTrustedOrigin } from "@/lib/request-security";
import { mapGeminiFailure } from "@/lib/assistant-errors";
import { assistantGenerationConfig, assistantRequestTimeoutMs, extractGeminiText, geminiFinishReason } from "@/lib/assistant-generation";
import { assistantDetectedLanguage, assistantFieldLabel, assistantLanguageInstruction, assistantLanguages } from "@/lib/assistant-language";
import { engineeringProjectModelSchema } from "@/lib/engineering";
import { applyEngineeringPartCommands, engineeringPartCommandSchema } from "@/lib/assistant-engineering-commands";
import { applyAssistantCadDrawingCommands, assistantCadDrawingCommandSchema, MAX_ASSISTANT_DRAWING_COMMANDS } from "@/lib/assistant-cad-drawing";

export const runtime = "nodejs";
const MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9.-]{1,62}$/;
const DEFAULT_GEMINI_MODEL = "gemini-3.7-flash";
const noStore = { "Cache-Control": "no-store" };

function geminiModel() {
  const configured = (process.env.GEMINI_MODEL || "").trim();
  return MODEL_ID_PATTERN.test(configured) ? configured : DEFAULT_GEMINI_MODEL;
}

const inputSchema = z.object({
  message: z.string().trim().min(2).max(2000),
  model: z.record(z.string(), z.unknown()),
  language: z.enum(assistantLanguages).optional()
}).strict();

const outputSchema = z.object({
  reply: z.string().min(1).max(1200),
  changes: z.object({
    dimensions: z.object({
      width: z.number().positive().max(10000).optional(),
      height: z.number().positive().max(10000).optional(),
      depth: z.number().positive().max(10000).optional()
    }).strict().optional(),
    parameters: z.record(z.string(), z.number().finite().positive().max(100000)).optional(),
    parts: z.array(engineeringPartCommandSchema).max(6).optional(),
    drawing: z.array(assistantCadDrawingCommandSchema).max(MAX_ASSISTANT_DRAWING_COMMANDS).optional()
  }).strict()
}).strict();

export async function POST(request: NextRequest) {
  if (!hasTrustedOrigin(request)) return NextResponse.json({ error: "مصدر الطلب غير موثوق." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "مساعد التصميم الهندسي غير متاح حالياً." }, { status: 503 });

  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات كثيرة، حاول لاحقاً." }, { status: 429 });
    const raw = await request.text();
    if (raw.length > 30_000) return NextResponse.json({ error: "حجم الطلب أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 }); }
    const parsed = inputSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "اكتب طلباً واضحاً وأرسل نموذجاً هندسياً صالحاً." }, { status: 400 });
    const current = engineeringProjectModelSchema.safeParse(parsed.data.model);
    if (!current.success) return NextResponse.json({ error: "نموذج المشروع الهندسي غير صالح أو لا يطابق نوع المنتج." }, { status: 422 });

    const prompt = [
      "You are BELORA's engineering design assistant for multiple product disciplines.",
      assistantLanguageInstruction(parsed.data.language ?? "auto"),
      "The current product category is: " + current.data.kind + ". Current validated model: " + JSON.stringify(current.data),
      "Return JSON only: {reply:string, changes:{dimensions?:{width?:number,height?:number,depth?:number}, parameters?:{...}, parts?:[{type:\\"add\\",name,quantity,shape,dimensions:{width,height,depth},specification?}|{type:\\"remove\\",code}], drawing?:[{type:\\"add_shape\\",shape:\\"line|rect|circle|dimension|poly|arc\\",points:[{x,y},...],layer?}|{type:\\"remove_shape\\",id}|{type:\\"add_layer\\",name}]}}.",
      "You may update requested numeric dimensions and category parameters, add or remove custom components, and create or edit the 2D CAD drawing only when explicitly requested. Do not change category, units, notes, or hidden geometry. For new components, use a simple box/cylinder/ring shape with dimensions in mm and quantity; never invent engineering suitability.",
      "CAD drawing commands use millimeter coordinates on the existing 2D drawing plane. You may add line, rect, circle, dimension, poly, or arc shapes with explicit points; add_layer creates a named layer; remove_shape requires an exact existing shape id from current_model.cadDrawing.shapes. Use at most " + MAX_ASSISTANT_DRAWING_COMMANDS + " drawing operations. For rectangles and circles provide exactly two points; polygons need at least three points. Keep coordinates between -10000 and 10000. Preserve all existing geometry unless the user explicitly asks to remove a specific shape. Do not claim the 2D drawing is a complete 3D model or certified manufacturing drawing.",
      "Use millimeters for width/height/depth. Convert units accurately: 1 cm = 10 mm; 1 m = 1000 mm. For relative changes, calculate from the current model.",
      "Only use parameter names that belong to the current category. electronics: boardThickness, pcbLayers, connectorCount. wheelchair: wheelDiameter, seatWidth, casterDiameter. mechanical: shaftDiameter, flangeDiameter, boltHoleCount. hydraulic-seat: platformTravel, hydraulicStroke, loadCapacity. bicycle: wheelDiameter, wheelbase, frameTube. scooter: wheelDiameter, wheelbase, motorPower. cup: cupVolume, wallThickness. bus-model: passengerCapacity, doorCount, seatCount, windowCount. caravan: sleepingCapacity, doorCount, windowCount, axleCount, bedCount, solarPanelCount, waterTankCapacity. electric-heater: heaterPower, heaterLevels. microwave: microwavePower, microwaveCapacity, turntableDiameter. custom-product has no predefined parameters.",
      "Do not invent engineering safety, load ratings, electrical compliance, material strength, manufacturing tolerances, or hidden mechanisms. If a request is conceptual or outside supported numeric fields, explain what is needed and return empty changes.",
      "For adding/removing components, return a parts command array. Use a remove command only with an exact code present in current_model.customParts. For a ring, depth is the inner diameter and must be smaller than width (outer diameter). Never change fields the user did not ask to change. If the user asks a question, return empty changes. Do not claim changes were applied; the server validates them."
    ].join("\n");

    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + geminiModel() + ":generateContent", {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: prompt }] },
        contents: [{ role: "user", parts: [{ text: parsed.data.message }] }],
        generationConfig: assistantGenerationConfig
      }),
      signal: AbortSignal.timeout(assistantRequestTimeoutMs)
    });
    if (!response.ok) {
      const failure = await mapGeminiFailure(response);
      return NextResponse.json({ error: failure.error, kind: failure.kind }, { status: failure.status });
    }
    const payload: unknown = await response.json();
    if (geminiFinishReason(payload) === "MAX_TOKENS") return NextResponse.json({ error: "طلبك طويل أو متشعب. قسّمه إلى طلبات أصغر." }, { status: 422 });
    const outputText = extractGeminiText(payload);
    if (!outputText) return NextResponse.json({ error: "لم يرجع المساعد نتيجة قابلة للقراءة." }, { status: 502 });
    let decoded: unknown;
    try { decoded = JSON.parse(outputText); } catch { return NextResponse.json({ error: "صيغة نتيجة المساعد غير صالحة." }, { status: 502 }); }
    const result = outputSchema.safeParse(decoded);
    if (!result.success) return NextResponse.json({ error: "نتيجة المساعد لا تطابق صيغة التعديلات الهندسية المعتمدة." }, { status: 502 });

    const partCommands = result.data.changes.parts ?? [];
    const drawingCommands = result.data.changes.drawing ?? [];
    const hasChanges = Boolean(
      (result.data.changes.dimensions && Object.keys(result.data.changes.dimensions).length) ||
      (result.data.changes.parameters && Object.keys(result.data.changes.parameters).length) ||
      partCommands.length || drawingCommands.length
    );
    if (!hasChanges) return NextResponse.json({ reply: result.data.reply, changes: [], applied: false }, { headers: noStore });

    let customParts: typeof current.data.customParts;
    let cadDrawing: typeof current.data.cadDrawing;
    try {
      customParts = applyEngineeringPartCommands(current.data.customParts, partCommands);
      cadDrawing = applyAssistantCadDrawingCommands(current.data.cadDrawing, drawingCommands);
    } catch {
      return NextResponse.json({ reply: "لم أطبق التعديلات لأن أحد أوامر المكوّنات أو الرسم غير صالح أو يشير إلى عنصر غير موجود.", changes: [], applied: false }, { headers: noStore });
    }
    const candidate = {
      ...current.data,
      dimensions: { ...current.data.dimensions, ...result.data.changes.dimensions },
      parameters: { ...current.data.parameters, ...result.data.changes.parameters },
      customParts,
      cadDrawing
    };
    const updated = engineeringProjectModelSchema.safeParse(candidate);
    if (!updated.success) return NextResponse.json({
      reply: "لم أطبق التعديل لأن إحدى القيم تتجاوز حدود هذا النوع من المنتجات أو لا تتوافق مع بقية المواصفات.",
      changes: [],
      applied: false
    }, { headers: noStore });

    const changes: string[] = [];
    const locale = assistantDetectedLanguage(parsed.data.language ?? "auto", parsed.data.message);
    for (const key of ["width", "height", "depth"] as const) {
      if (updated.data.dimensions[key] !== current.data.dimensions[key]) {
        changes.push(assistantFieldLabel(key, locale) + ": " + current.data.dimensions[key] + " → " + updated.data.dimensions[key] + " mm");
      }
    }
    const parameterUnits: Partial<Record<keyof typeof updated.data.parameters, string>> = {
      wheelDiameter: " mm", seatWidth: " mm", casterDiameter: " mm", boardThickness: " mm", shaftDiameter: " mm", flangeDiameter: " mm",
      platformTravel: " mm", hydraulicStroke: " mm", wheelbase: " mm", frameTube: " mm", turntableDiameter: " mm",
      cupVolume: " mL", waterTankCapacity: " L", microwaveCapacity: " L", loadCapacity: " kg",
      motorPower: " W", heaterPower: " W", microwavePower: " W"
    };
    for (const key of Object.keys(updated.data.parameters) as Array<keyof typeof updated.data.parameters>) {
      if (updated.data.parameters[key] !== current.data.parameters[key]) {
        changes.push(assistantFieldLabel(key, locale) + ": " + current.data.parameters[key] + " → " + updated.data.parameters[key] + (parameterUnits[key] ?? ""));
      }
    }
    for (const command of drawingCommands) {
      if (command.type === "add_shape") {
        const label = locale === "ar" ? "إضافة عنصر رسم" : locale === "tr" ? "Çizim öğesi eklendi" : "Added drawing shape";
        changes.push(label + ": " + command.shape + " #" + ((updated.data.cadDrawing?.shapes ?? [])[((updated.data.cadDrawing?.shapes.length ?? 1) - 1)]?.id ?? ""));
      } else if (command.type === "remove_shape") {
        const label = locale === "ar" ? "حذف عنصر رسم" : locale === "tr" ? "Çizim öğesi silindi" : "Removed drawing shape";
        changes.push(label + ": #" + command.id);
      } else {
        const label = locale === "ar" ? "إضافة طبقة" : locale === "tr" ? "Katman eklendi" : "Added layer";
        changes.push(label + ": " + command.name);
      }
    }
    for (const command of partCommands) {
      if (command.type === "add") {
        const label = locale === "ar" ? "إضافة مكوّن" : locale === "tr" ? "Bileşen eklendi" : "Added component";
        changes.push(label + ": " + command.name + " × " + command.quantity);
      } else {
        const removed = current.data.customParts.find(part => part.code === command.code);
        const label = locale === "ar" ? "حذف مكوّن" : locale === "tr" ? "Bileşen silindi" : "Removed component";
        changes.push(label + ": " + (removed?.name ?? command.code));
      }
    }
    return NextResponse.json({ reply: result.data.reply, model: updated.data, changes, applied: changes.length > 0 }, { headers: noStore });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return NextResponse.json({ error: timedOut ? "استغرق المساعد وقتاً أطول من المعتاد." : "حدث خطأ أثناء الاتصال بمساعد التصميم الهندسي." }, { status: timedOut ? 504 : 502 });
  }
}
