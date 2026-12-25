import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProjectAccess } from "@/lib/project-access-server";
import { projectCan } from "@/lib/project-access";
import { enforceAiLimit, enforceRateLimit } from "@/lib/rate-limit";
import { hasTrustedOrigin } from "@/lib/request-security";
import { readRequestTextLimited } from "@/lib/request-body";
import { mapGeminiFailure } from "@/lib/assistant-errors";
import { SMALL_TALK_PROMPT, assistantGenerationConfig, assistantRequestTimeoutMs, extractGeminiText, geminiFinishReason, isSmallTalk } from "@/lib/assistant-generation";
import { assistantProvider, getGeminiModel } from "@/lib/assistant-provider";
import { assistantDetectedLanguage, assistantFieldLabel, assistantLanguageInstruction, assistantLanguages } from "@/lib/assistant-language";
import { engineeringProjectModelSchema } from "@/lib/engineering";
import { applyEngineeringPartCommands, engineeringPartCommandSchema, engineeringParameterChangesSchema, type ResolvedEngineeringPartCommand } from "@/lib/assistant-engineering-commands";
import { libraryItemToStudioPart } from "@/lib/library-to-part";
import type { LibraryItem } from "@/lib/library";
import { MEP_KINDS } from "@/lib/cad-mep";
import { MAX_ASSISTANT_SOLID_COMMANDS, SOLID_COMMANDS_PROMPT, SolidCommandError, applyAssistantSolidCommands, assistantSolidCommandSchema } from "@/lib/assistant-solids";
import { applyAssistantCadDrawingCommands, applyAssistantScript, assistantCadDrawingCommandSchema, getEffectiveAssistantCadDrawingCommands, MAX_ASSISTANT_DRAWING_COMMANDS, MAX_ASSISTANT_SCRIPT_CHARS } from "@/lib/assistant-cad-drawing";
import { userPlan } from "@/lib/plan-usage";
import { planLimitMessage } from "@/lib/plans";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "no-store" };

const inputSchema = z.object({
  message: z.string().trim().min(2).max(2000),
  model: z.record(z.string(), z.unknown()),
  language: z.enum(assistantLanguages).optional(),
  projectId: z.string().uuid().optional(),
  sectionId: z.string().uuid().optional()
}).strict();

const outputSchema = z.object({
  reply: z.string().min(1).max(1200),
  changes: z.object({
    dimensions: z.object({
      width: z.number().positive().max(10000).optional(),
      height: z.number().positive().max(10000).optional(),
      depth: z.number().positive().max(10000).optional()
    }).strict().optional(),
    parameters: engineeringParameterChangesSchema.optional(),
    parts: z.array(engineeringPartCommandSchema).max(6).optional(),
    drawing: z.array(assistantCadDrawingCommandSchema).max(MAX_ASSISTANT_DRAWING_COMMANDS).optional(),
    script: z.string().max(MAX_ASSISTANT_SCRIPT_CHARS).optional(),
    solids: z.array(assistantSolidCommandSchema).max(MAX_ASSISTANT_SOLID_COMMANDS).optional()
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
    const ai = await enforceAiLimit(user.id, (await userPlan(user.id)).limits.aiPerDay);
    if (!ai.success) return NextResponse.json({ error: ai.daily ? planLimitMessage("aiPerDay", ai.perDay) : "طلبات كثيرة للمساعد خلال دقيقة، انتظر قليلاً." }, { status: 429 });
    const raw = await readRequestTextLimited(request, 30000);
    if (raw === null) return NextResponse.json({ error: "حجم الطلب أكبر من الحد المسموح." }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "صيغة الطلب غير صالحة." }, { status: 400 }); }
    const parsed = inputSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "اكتب طلباً واضحاً وأرسل نموذجاً هندسياً صالحاً." }, { status: 400 });
    let activeSectionContext = "No active project section was supplied.";
    if (parsed.data.projectId) {
      const role = await getProjectAccess(user.id, parsed.data.projectId);
      if (!role) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
      if (!projectCan(role, "edit")) return NextResponse.json({ error: "صلاحيتك للقراءة فقط؛ لا يمكنك طلب تعديل عبر المساعد." }, { status: 403 });
      if (parsed.data.sectionId) {
        const section = await db.projectSection.findFirst({
          where: { id: parsed.data.sectionId, projectId: parsed.data.projectId },
          select: { id: true, name: true, discipline: true }
        });
        if (!section) return NextResponse.json({ error: "القسم المحدد لا يتبع هذا المشروع." }, { status: 404 });
        activeSectionContext = "Active project section: " + section.name + " (" + section.discipline + "). Keep all proposed changes scoped to this section's model.";
      }
    } else if (parsed.data.sectionId) {
      return NextResponse.json({ error: "يلزم تحديد المشروع مع القسم الهندسي." }, { status: 400 });
    }

    const current = engineeringProjectModelSchema.safeParse(parsed.data.model);
    if (!current.success) return NextResponse.json({ error: "نموذج المشروع الهندسي غير صالح أو لا يطابق نوع المنتج." }, { status: 422 });

    // greetings and small talk: short answer from the fast model, nothing in the design changes
    if (isSmallTalk(parsed.data.message)) {
      const quick = await assistantProvider.generateContent(getGeminiModel("fast"), apiKey, {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: SMALL_TALK_PROMPT }] }, contents: [{ role: "user", parts: [{ text: parsed.data.message }] }], generationConfig: { ...assistantGenerationConfig, maxOutputTokens: 400 } }),
        signal: AbortSignal.timeout(20_000)
      });
      if (quick.ok) {
        try {
          const decoded = JSON.parse(extractGeminiText(await quick.json()) ?? "") as { reply?: unknown };
          if (typeof decoded.reply === "string" && decoded.reply.trim()) return NextResponse.json({ reply: decoded.reply.trim().slice(0, 1200), changes: [], applied: false }, { headers: noStore });
        } catch { /* fall through to the full assistant */ }
      }
    }

    const libraryTerms = parsed.data.message.toLocaleLowerCase().match(/[\p{L}\p{N}-]{2,}/gu)?.slice(0, 6) ?? [];
    const libraryInclude = {
      specialty: true, type: true, material: true, standard: true, source: true,
      license: true, accuracy: true, unit: true,
      measurements: { orderBy: { sortOrder: "asc" as const }, include: { unit: true } }
    };
    const libraryItems = libraryTerms.length ? await db.libraryItem.findMany({
      where: {
        active: true,
        OR: libraryTerms.flatMap(term => [
          { name: { contains: term, mode: "insensitive" as const } },
          { code: { contains: term, mode: "insensitive" as const } },
          { description: { contains: term, mode: "insensitive" as const } }
        ])
      },
      orderBy: { name: "asc" },
      take: 12,
      include: libraryInclude
    }) : [];
    const libraryCandidates = libraryItems.map(item => ({
      itemId: item.id, code: item.code, name: item.name, description: item.description,
      studioShape: item.studioShape, material: item.material?.name ?? null,
      standard: item.standard?.code ?? null, license: item.license.name,
      measurements: item.measurements.map(measurement => ({ name: measurement.name, value: Number(measurement.value), unit: measurement.unit.symbol }))
    }));
    const prompt = [
      "You are BLORA CAD's engineering design assistant for multiple product disciplines.",
      assistantLanguageInstruction(parsed.data.language ?? "auto"),
      "The current product category is: " + current.data.kind + ". Current validated model: " + JSON.stringify(current.data),
      activeSectionContext,
      "Library candidates available for exact insertion (itemId must be copied exactly): " + JSON.stringify(libraryCandidates),
      "Return JSON only: return a reply and changes with optional dimensions, parameters, parts, and drawing arrays. Drawing operations are add_shape with a supported shape and points, remove_shape with an exact id, add_layer with a name, add_room, place_mep, route_mep, add_floor_heating, add_wall_heating or clear_mep_runs.",
      "Building services (rooms, electrical, water): add_room {from:{x,y},to:{x,y},thickness?,name?} draws walls around the inner rectangle in mm (y grows downwards). place_mep {kind,at:{x,y}} puts a point or an appliance centred at `at`; kinds: panel (electrical panel), light, switch, socket, inlet (water inlet), drainOut (main drain), sink, washer, dishwasher, fridge, oven, heater (water heater), toilet, shower, manifold (heating manifold), boiler (combi boiler), towelRail (bathroom towel radiator). add_floor_heating {at,spacing?} lays underfloor heating loops in the room around `at`; add_wall_heating {at,from?,to?,spacing?} puts heating on the face of the wall nearest `at`; then route_mep {system: heating} connects every loop to the manifold (place a manifold, and a boiler for the main line, first). Put sockets, switches, the panel, the inlet and the drain outlet about 150 mm inside a wall face, and appliances against the wall they stand on. route_mep {system: electrical|plumbing|heating|all} routes cables and pipes automatically inside the walls (replacing earlier runs) and must come after the placements; when the user asks to run/extend/connect electricity or water, place what is missing (a panel for electricity, an inlet and a drain outlet for water) and then call route_mep. Never draw cables or pipes yourself with add_shape. Current points and appliances are shapes whose text starts with mep:, routed runs have text starting with mep-run.",
      "You may update requested numeric dimensions and category parameters, add or remove custom components, and create or edit the 2D CAD drawing only when explicitly requested. Do not change category, units, notes, or hidden geometry. For new components, use a simple box/cylinder/ring shape with dimensions in mm and quantity; never invent engineering suitability.",
      "CAD drawing commands use millimeter coordinates on the existing 2D drawing plane. You may add line, rect, circle, dimension, poly, or arc shapes with explicit points; add_layer creates a named layer; remove_shape requires an exact existing shape id from current_model.cadDrawing.shapes; transform_shape requires an exact existing shape id and supports only translate (mm), scale (positive x/y factors), or rotate (degrees). When the user refers to a first/second shape, select it by its order in current_model.cadDrawing.shapes and use its exact id. Never edit the scene, camera, references, external objects, project metadata, or unsupported shape properties. Use at most " + MAX_ASSISTANT_DRAWING_COMMANDS + " drawing operations. For rectangles and circles provide exactly two points; polygons need at least three points. Keep coordinates between -10000 and 10000 after every transform. Preserve all existing geometry unless the user explicitly asks to change a specific shape. Do not claim the 2D drawing is a complete 3D model or certified manufacturing drawing.",
      "Use millimeters for width/height/depth. Convert units accurately: 1 cm = 10 mm; 1 m = 1000 mm. For relative changes, calculate from the current model.",
      "Only use parameter names that belong to the current category. electronics: boardThickness, pcbLayers, connectorCount. wheelchair: wheelDiameter, seatWidth, casterDiameter. mechanical: shaftDiameter, flangeDiameter, boltHoleCount. hydraulic-seat: platformTravel, hydraulicStroke, loadCapacity. bicycle: wheelDiameter, wheelbase, frameTube. scooter: wheelDiameter, wheelbase, motorPower. cup: cupVolume, wallThickness. bus-model: passengerCapacity, doorCount, seatCount, windowCount. caravan: sleepingCapacity, doorCount, windowCount, axleCount, bedCount, solarPanelCount, waterTankCapacity. electric-heater: heaterPower, heaterLevels. microwave: microwavePower, microwaveCapacity, turntableDiameter. custom-product has no predefined parameters.",
      "AutoCAD scripts: for a drawing with many shapes (a plan, a layout, a part outline, a pattern of holes), or when the user asks for a script, return changes.script instead of many add_shape commands. It is an AutoCAD .scr text, one command per line, using only: LINE x,y x,y ... (end with an empty entry, or c to close), PLINE x,y ... (c to close), RECTANG x1,y1 x2,y2, CIRCLE cx,cy r (or D diameter), ARC x,y x,y x,y (3 points), POLYGON sides cx,cy I|C r, TEXT x,y height rotation text, POINT x,y, DIMLINEAR x1,y1 x2,y2 x3,y3, and -LAYER M name (then an empty line) to make and switch layers. Relative points @dx,dy and polar @d<angle work. Coordinates are millimetres with AutoCAD axes (Y grows upwards), so draw with positive X and Y from the origin. Put each command on its own line. Keep it under " + MAX_ASSISTANT_SCRIPT_CHARS + " characters and 3000 objects. The server runs the script and adds what it draws to the drawing; the user can also download it.",
      SOLID_COMMANDS_PROMPT,
      "Do not invent engineering safety, load ratings, electrical compliance, material strength, manufacturing tolerances, or hidden mechanisms. If a request is conceptual or outside supported numeric fields, explain what is needed and return empty changes.",
      "For custom parts, return a parts command array using add, add_library, remove, or update. add_library requires itemId copied exactly from the provided library_candidates list and an integer quantity from 1 to 10000. Never invent a library item ID; if no candidate fits, ask the user to select an item from the library and return no command. The server resolves library items through libraryItemToStudioPart and rejects unsupported or ambiguous geometries. If the user says first/second/last part, identify that exact item by its order in current_model.customParts and use its existing code. Update requires an exact code from current_model.customParts and may include only explicitly requested fields: dimensions (width/height/depth in mm), position (x/y/z in mm), rotation (x/y/z in degrees), color (#RRGGBB), material (plain material name), or specification. A part update must change at least one supported field. Never invent a part code. Never edit scene, camera, lights, references, external objects, layers, or project metadata. For a ring, depth is the inner diameter and must remain smaller than width (outer diameter). Never change fields the user did not ask to change. If the user asks a question, return empty changes. Do not claim changes were applied; the server validates them."
    ].join("\n");

    const response = await assistantProvider.generateContent(getGeminiModel("complex"), apiKey, {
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
    const solidCommands = result.data.changes.solids ?? [];
    const script = result.data.changes.script?.trim() ?? "";
    const hasChanges = Boolean(script ||
      (result.data.changes.dimensions && Object.keys(result.data.changes.dimensions).length) ||
      (result.data.changes.parameters && Object.keys(result.data.changes.parameters).length) ||
      partCommands.length || drawingCommands.length || solidCommands.length
    );
    if (!hasChanges) return NextResponse.json({ reply: result.data.reply, changes: [], applied: false }, { headers: noStore });

    let customParts: typeof current.data.customParts;
    let cadDrawing: typeof current.data.cadDrawing;
    let solidResult: ReturnType<typeof applyAssistantSolidCommands> | null = null;
    let scriptResult: ReturnType<typeof applyAssistantScript> | null = null;
    if (solidCommands.length) {
      try { solidResult = applyAssistantSolidCommands(current.data.solids, solidCommands); }
      catch (error) {
        return NextResponse.json({ reply: "لم أطبق التعديل على المجسمات: " + (error instanceof SolidCommandError ? error.message : "أمر غير صالح."), changes: [], applied: false }, { headers: noStore });
      }
    }
    try {
      const resolvedPartCommands: ResolvedEngineeringPartCommand[] = [];
      for (const command of partCommands) {
        if (command.type !== "add_library") {
          resolvedPartCommands.push(command);
          continue;
        }
        const item = libraryItems.find(candidate => candidate.id === command.itemId);
        if (!item) throw new Error("Requested library item is not in the approved candidate list.");
        const libraryPart = libraryItemToStudioPart({
          id: item.id, code: item.code, name: item.name, description: item.description, studioShape: item.studioShape,
          specialty: { code: item.specialty.code, name: item.specialty.name },
          type: { code: item.type.code, name: item.type.name },
          material: item.material ? { code: item.material.code, name: item.material.name } : null,
          standard: item.standard ? { code: item.standard.code, title: item.standard.title } : null,
          source: { code: item.source.code, name: item.source.name, url: item.source.url },
          license: { code: item.license.code, name: item.license.name, termsUrl: item.license.termsUrl },
          accuracy: { code: item.accuracy.code, label: item.accuracy.label, note: item.accuracy.note },
          unit: { code: item.unit.code, symbol: item.unit.symbol, label: item.unit.label },
          measurements: item.measurements.map(measurement => ({ name: measurement.name, value: Number(measurement.value), unit: { symbol: measurement.unit.symbol } }))
        } satisfies LibraryItem);
        if (!libraryPart) throw new Error("Requested library item has no supported millimeter geometry.");
        resolvedPartCommands.push({
          type: "add", name: libraryPart.name, quantity: command.quantity,
          shape: libraryPart.shape, dimensions: libraryPart.dimensions, material: libraryPart.material, specification: libraryPart.specification
        });
      }
      customParts = applyEngineeringPartCommands(current.data.customParts, resolvedPartCommands);
      cadDrawing = applyAssistantCadDrawingCommands(current.data.cadDrawing, drawingCommands);
      if (script) {
        scriptResult = applyAssistantScript(cadDrawing, script);
        cadDrawing = scriptResult.drawing;
      }
    } catch {
      return NextResponse.json({ reply: "لم أطبق التعديلات لأن أحد أوامر المكوّنات أو الرسم غير صالح أو يشير إلى عنصر غير موجود.", changes: [], applied: false }, { headers: noStore });
    }
    const candidate = {
      ...current.data,
      dimensions: { ...current.data.dimensions, ...result.data.changes.dimensions },
      parameters: { ...current.data.parameters, ...result.data.changes.parameters },
      customParts,
      cadDrawing,
      ...(solidResult ? { solids: solidResult.solids } : {})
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
    const effectiveDrawingCommands = getEffectiveAssistantCadDrawingCommands(current.data.cadDrawing, drawingCommands);
    for (const command of effectiveDrawingCommands) {
      if (command.type === "add_shape") {
        const label = locale === "ar" ? "إضافة عنصر رسم" : locale === "tr" ? "Çizim öğesi eklendi" : "Added drawing shape";
        changes.push(label + ": " + command.shape);
      } else if (command.type === "remove_shape") {
        const label = locale === "ar" ? "حذف عنصر رسم" : locale === "tr" ? "Çizim öğesi silindi" : "Removed drawing shape";
        changes.push(label + ": #" + command.id);
      } else if (command.type === "transform_shape") {
        const label = locale === "ar" ? "تعديل عنصر رسم" : locale === "tr" ? "Çizim öğesi düzenlendi" : "Transformed drawing shape";
        changes.push(label + ": #" + command.id);
      } else if (command.type === "add_room") {
        const label = locale === "ar" ? "إضافة غرفة" : locale === "tr" ? "Oda eklendi" : "Added room";
        changes.push(label + ": " + (command.name ?? "") + " " + Math.abs(command.to.x - command.from.x) + " × " + Math.abs(command.to.y - command.from.y) + " mm");
      } else if (command.type === "place_mep") {
        const label = locale === "ar" ? "إضافة" : locale === "tr" ? "Eklendi" : "Added";
        changes.push(label + ": " + MEP_KINDS[command.kind].label);
      } else if (command.type === "route_mep") {
        const label = locale === "ar" ? { electrical: "تمديد الكهرباء داخل الجدران", plumbing: "تمديد المي والصرف داخل الجدران", heating: "وصل التدفئة بالموزع", all: "تمديد الكهرباء والمي والصرف داخل الجدران" } : locale === "tr" ? { electrical: "Elektrik tesisatı duvar içinden çekildi", plumbing: "Su ve gider tesisatı duvar içinden çekildi", heating: "Isıtma kollektöre bağlandı", all: "Elektrik, su ve gider tesisatı çekildi" } : { electrical: "Routed electrical inside the walls", plumbing: "Routed water and drains inside the walls", heating: "Connected heating to the manifold", all: "Routed electrical, water and drains" };
        changes.push(label[command.system]);
      } else if (command.type === "add_floor_heating") {
        changes.push(locale === "ar" ? "تدفئة أرضية" : locale === "tr" ? "Yerden ısıtma" : "Floor heating");
      } else if (command.type === "add_wall_heating") {
        changes.push(locale === "ar" ? "تدفئة جدارية" : locale === "tr" ? "Duvardan ısıtma" : "Wall heating");
      } else if (command.type === "clear_mep_runs") {
        changes.push(locale === "ar" ? "مسح التمديدات" : locale === "tr" ? "Tesisat silindi" : "Cleared services runs");
      } else {
        const label = locale === "ar" ? "إضافة طبقة" : locale === "tr" ? "Katman eklendi" : "Added layer";
        changes.push(label + ": " + command.name);
      }
    }
    for (const command of partCommands) {
      if (command.type === "add_library") {
        const item = libraryItems.find(candidate => candidate.id === command.itemId);
        const label = locale === "ar" ? "إضافة من المكتبة" : locale === "tr" ? "Kütüphaneden eklendi" : "Added from library";
        changes.push(label + ": " + (item?.name ?? command.itemId) + " × " + command.quantity);
      } else if (command.type === "add") {
        const label = locale === "ar" ? "إضافة مكوّن" : locale === "tr" ? "Bileşen eklendi" : "Added component";
        changes.push(label + ": " + command.name + " × " + command.quantity + (command.material ? " · " + command.material : ""));
      } else if (command.type === "update") {
        const part = current.data.customParts.find(item => item.code === command.code);
        const label = locale === "ar" ? "تعديل مكوّن" : locale === "tr" ? "Bileşen güncellendi" : "Updated component";
        const fields = [command.dimensions && "الأبعاد", command.position && "الموقع", command.rotation && "الدوران", command.color && "اللون", command.material !== undefined && "المادة", command.specification !== undefined && "المواصفات"].filter(Boolean);
        changes.push(label + ": " + (part?.name ?? command.code) + " · " + fields.join("، "));
      } else {
        const removed = current.data.customParts.find(part => part.code === command.code);
        const label = locale === "ar" ? "حذف مكوّن" : locale === "tr" ? "Bileşen silindi" : "Removed component";
        changes.push(label + ": " + (removed?.name ?? command.code));
      }
    }
    if (scriptResult?.added) {
      changes.push((locale === "ar" ? "سكربت أوتوكاد: " + scriptResult.commands + " أمر، " + scriptResult.added + " عنصر" : locale === "tr" ? "AutoCAD betiği: " + scriptResult.commands + " komut, " + scriptResult.added + " nesne" : "AutoCAD script: " + scriptResult.commands + " commands, " + scriptResult.added + " objects"));
      if (scriptResult.errors.length) changes.push((locale === "ar" ? "أوامر ما انفهمت: " : locale === "tr" ? "Anlaşılmayan komutlar: " : "Commands not understood: ") + scriptResult.errors.slice(0, 3).join(" · "));
    }
    if (solidResult) changes.push(...solidResult.labels);
    const notes = [...(solidResult?.notes ?? []), ...(scriptResult && !scriptResult.added ? [locale === "ar" ? "السكربت ما رسم شي." : locale === "tr" ? "Betik hiçbir şey çizmedi." : "The script drew nothing."] : [])];
    const reply = notes.length ? result.data.reply + "\n" + notes.join("\n") : result.data.reply;
    return NextResponse.json({ reply, model: updated.data, commands: [result.data.changes], changes, applied: changes.length > 0, ...(scriptResult && scriptResult.added ? { script } : {}) }, { headers: noStore });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return NextResponse.json({ error: timedOut ? "استغرق المساعد وقتاً أطول من المعتاد." : "حدث خطأ أثناء الاتصال بمساعد التصميم الهندسي." }, { status: timedOut ? 504 : 502 });
  }
}
