import { electronicsDesignSchema, validateElectronicsDesign } from "./electronics";
import { z } from "zod";
import { solidsSchema } from "./solid-model";

/** Line type, line weight and colour of a 2D object or layer (missing = ByLayer). */
const cadStyleFields = {
  linetype: z.union([z.enum(["continuous", "dashed", "hidden", "center", "phantom", "dot", "dashdot"]), z.string().regex(/^lt:[A-Za-z0-9_\-. $]{1,40}$/) as z.ZodType<`lt:${string}`>]).optional(),
  lineweight: z.number().min(0.05).max(2.11).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional()
};

export const engineeringCategorySchema = z.enum(["electronics", "wheelchair", "mechanical", "hydraulic-seat", "bicycle", "scooter", "cup", "bus-model", "caravan", "electric-heater", "microwave", "custom-product"]);

const pointRefSchema = z.object({ id: z.number().int().safe(), i: z.number().int().min(0).max(9999) }).strict();
const constraintId = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const constraintValue = z.number().finite().positive().max(10000000);
/** Parametric constraints of the Draft sketch (see lib/cad-constraints.ts). */
export const cadConstraintSchema = z.discriminatedUnion("type", [
  z.object({ id: constraintId, type: z.enum(["horizontal", "vertical"]), line: z.number().int().safe() }).strict(),
  z.object({ id: constraintId, type: z.literal("length"), line: z.number().int().safe(), value: constraintValue }).strict(),
  z.object({ id: constraintId, type: z.enum(["parallel", "perpendicular", "equal"]), lines: z.tuple([z.number().int().safe(), z.number().int().safe()]) }).strict(),
  z.object({ id: constraintId, type: z.literal("coincident"), points: z.tuple([pointRefSchema, pointRefSchema]) }).strict(),
  z.object({ id: constraintId, type: z.literal("fixed"), point: pointRefSchema, x: z.number().finite().min(-10000000).max(10000000), y: z.number().finite().min(-10000000).max(10000000) }).strict(),
  z.object({ id: constraintId, type: z.literal("radius"), circle: z.number().int().safe(), value: constraintValue }).strict(),
  z.object({ id: constraintId, type: z.enum(["width", "height"]), rect: z.number().int().safe(), value: constraintValue }).strict(),
  z.object({ id: constraintId, type: z.literal("collinear"), lines: z.tuple([z.number().int().safe(), z.number().int().safe()]) }).strict(),
  z.object({ id: constraintId, type: z.enum(["concentric", "equalRadius"]), circles: z.tuple([z.number().int().safe(), z.number().int().safe()]) }).strict(),
  z.object({ id: constraintId, type: z.literal("tangent"), line: z.number().int().safe(), circle: z.number().int().safe() }).strict(),
  z.object({ id: constraintId, type: z.literal("angle"), lines: z.tuple([z.number().int().safe(), z.number().int().safe()]), value: z.number().finite().min(0).max(180) }).strict(),
  z.object({ id: constraintId, type: z.literal("distance"), points: z.tuple([pointRefSchema, pointRefSchema]), value: constraintValue }).strict(),
  z.object({ id: constraintId, type: z.literal("symmetric"), points: z.tuple([pointRefSchema, pointRefSchema]), line: z.number().int().safe() }).strict()
]);

const snapRefSchema = z.object({ id: z.number().int().safe(), k: z.enum(["end", "mid", "center", "quad", "near"]), i: z.number().int().min(0).max(100000), t: z.number().min(0).max(1).optional() }).strict();
export const cadShapeSchema = z.object({
  id: z.number().int().safe(),
  type: z.enum(["pen", "line", "rect", "circle", "arc", "dimension", "poly", "text"]),
  points: z.array(z.object({
    x: z.number().finite().min(-10000000).max(10000000),
    y: z.number().finite().min(-10000000).max(10000000)
  }).strict()).min(2).max(10000),
  text: z.string().min(1).max(500).refine((value) => !/[\u0000-\u0009\u000b-\u001f\u007f]/.test(value)).optional(),
  layer: z.string().trim().min(1).max(255).refine((value) => !/[\u0000-\u001f\u007f]/.test(value)),
  ...cadStyleFields,
  /** block instance this object belongs to */
  group: z.number().int().safe().optional(),
  /** associative dimension: the object points its ends are attached to */
  assoc: z.object({ a: snapRefSchema.optional(), b: snapRefSchema.optional() }).strict().optional()
}).strict();
export const cadLayerStylesSchema = z.record(
  z.string().trim().min(1).max(255),
  z.object({ color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), locked: z.boolean().optional(), linetype: cadStyleFields.linetype, lineweight: cadStyleFields.lineweight }).strict()
).refine((styles) => Object.keys(styles).length <= 100, "Too many layer styles.");
export const engineeringProjectModelSchema = z.object({
  schemaVersion: z.literal(1),
  domain: z.literal("engineering"),
  /** Which part of the site the project belongs to (lib/project-area.ts); older projects are worked out from their content. */
  area: z.enum(["general", "architecture"]).optional(),
  kind: engineeringCategorySchema,
  units: z.enum(["mm", "inch"]).default("mm"),
  productName: z.string().trim().min(1).max(120).optional(),
  dimensions: z.object({
    width: z.number().positive().max(10000),
    height: z.number().positive().max(10000),
    depth: z.number().positive().max(10000)
  }).strict(),
  parameters: z.object({ wheelDiameter: z.number().positive().max(1000).optional(), seatWidth: z.number().positive().max(2000).optional(), casterDiameter: z.number().positive().max(300).optional(), boardThickness: z.number().positive().max(100).optional(), pcbLayers: z.number().int().min(1).max(32).optional(), connectorCount: z.number().int().min(0).max(100).optional(), shaftDiameter: z.number().positive().max(1000).optional(), flangeDiameter: z.number().positive().max(3000).optional(), boltHoleCount: z.number().int().min(0).max(64).optional(),
    platformTravel: z.number().positive().max(2000).optional(), hydraulicStroke: z.number().positive().max(2000).optional(), loadCapacity: z.number().positive().max(1000).optional(), wheelCount: z.number().int().min(2).max(4).optional(), wheelbase: z.number().positive().max(3000).optional(), frameTube: z.number().positive().max(100).optional(), motorPower: z.number().positive().max(20000).optional(), cupVolume: z.number().positive().max(5000).optional(), wallThickness: z.number().positive().max(100).optional(), passengerCapacity: z.number().int().min(1).max(200).optional(), doorCount: z.number().int().min(1).max(6).optional(), seatCount: z.number().int().min(1).max(100).optional(), windowCount: z.number().int().min(0).max(40).optional(), sleepingCapacity: z.number().int().min(1).max(20).optional(), axleCount: z.number().int().min(1).max(3).optional(), bedCount: z.number().int().min(0).max(10).optional(), solarPanelCount: z.number().int().min(0).max(12).optional(), waterTankCapacity: z.number().int().min(0).max(2000).optional(), heaterPower: z.number().int().min(500).max(5000).optional(), heaterLevels: z.number().int().min(1).max(5).optional(), microwavePower: z.number().int().min(300).max(2000).optional(), microwaveCapacity: z.number().positive().max(60).optional(), turntableDiameter: z.number().positive().max(500).optional() }).strict().default({}),
  customParts: z.array(z.object({ code: z.string().trim().regex(/^[A-Z0-9_-]{2,24}$/), name: z.string().trim().min(1).max(100), quantity: z.number().int().min(0).max(100000), shape: z.enum(["box", "cylinder", "ring"]).default("box"), dimensions: z.object({ width: z.number().positive().max(10000).default(40), height: z.number().positive().max(10000).default(40), depth: z.number().positive().max(10000).default(40) }).strict().default({ width: 40, height: 40, depth: 40 }), position: z.object({ x: z.number().finite().min(-10000).max(10000), y: z.number().finite().min(-10000).max(10000), z: z.number().finite().min(-10000).max(10000) }).strict().optional(), rotation: z.object({ x: z.number().finite().min(-360).max(360), y: z.number().finite().min(-360).max(360), z: z.number().finite().min(-360).max(360) }).strict().optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), material: z.string().trim().min(1).max(80).optional(), specification: z.string().trim().max(300).default(""), locked: z.boolean().optional() }).strict()).max(100).default([]),
  electronicsDesign: electronicsDesignSchema.optional(),
  cadDrawing: z.object({
    shapes: z.array(cadShapeSchema).max(100000),
    layers: z.array(z.string().trim().min(1).max(255).refine((value) => !/[\u0000-\u001f\u007f]/.test(value))).max(100),
    layerStyles: cadLayerStylesSchema.optional(),
    constraints: z.array(cadConstraintSchema).max(500).optional(),
    /** block definitions (shapes relative to the base point) */
    blocks: z.array(z.object({
      name: z.string().trim().min(1).max(60),
      base: z.object({ x: z.number().finite(), y: z.number().finite() }).strict(),
      shapes: z.array(z.object({
        id: z.number().int().safe(),
        type: z.enum(["pen", "line", "rect", "circle", "arc", "dimension", "poly", "text"]),
        points: z.array(z.object({ x: z.number().finite().min(-10000000).max(10000000), y: z.number().finite().min(-10000000).max(10000000) }).strict()).min(2).max(10000),
        text: z.string().min(1).max(500).optional(),
        layer: z.string().trim().min(1).max(255),
        ...cadStyleFields
      }).strict()).min(1).max(2000),
      /** dynamic block parameters (lib/cad-dynamic-blocks.ts) */
      stretches: z.array(z.object({ name: z.string().trim().min(1).max(40), axis: z.enum(["x", "y"]), at: z.number().finite(), size: z.number().positive().max(10000000) }).strict()).max(8).optional(),
      states: z.array(z.object({ name: z.string().trim().min(1).max(40), hidden: z.array(z.number().int().min(0).max(2000)).max(2000) }).strict()).max(12).optional()
    }).strict()).max(200).optional(),
    /** every inserted block, so it can be changed later and its data extracted */
    blockInstances: z.array(z.object({ group: z.number().int().safe(), block: z.string().trim().min(1).max(60), x: z.number().finite(), y: z.number().finite(), scale: z.number().positive().max(100000), rotation: z.number().finite().min(-3600).max(3600), flipX: z.boolean().optional(), flipY: z.boolean().optional(), values: z.record(z.string().max(40), z.string().max(200)).optional(), sizes: z.record(z.string().max(40), z.number().positive().max(10000000)).optional(), state: z.string().max(40).optional() }).strict()).max(5000).optional(),
    dimStyle: z.object({ precision: z.number().int().min(0).max(4), suffix: z.string().max(8), textHeight: z.number().positive().max(1000), ticks: z.boolean() }).strict().optional(),
    sheet: z.object({ paper: z.enum(["A4", "A3", "A2", "A1", "A0"]), orientation: z.enum(["landscape", "portrait"]), scale: z.number().min(0).max(100000), title: z.string().max(80), drawingNo: z.string().max(40), company: z.string().max(80), drawnBy: z.string().max(60), checkedBy: z.string().max(60), date: z.string().max(20), material: z.string().max(60), monochrome: z.boolean() }).strict().optional(),
    sheets: z.array(z.object({ paper: z.enum(["A4", "A3", "A2", "A1", "A0"]), orientation: z.enum(["landscape", "portrait"]), scale: z.number().min(0).max(100000), title: z.string().max(80), drawingNo: z.string().max(40), company: z.string().max(80), drawnBy: z.string().max(60), checkedBy: z.string().max(60), date: z.string().max(20), material: z.string().max(60), monochrome: z.boolean(), id: z.number().int(), name: z.string().max(40), viewports: z.array(z.object({ id: z.number().int(), title: z.string().max(60), x: z.number().finite().min(-2000).max(2000), y: z.number().finite().min(-2000).max(2000), w: z.number().finite().min(1).max(2000), h: z.number().finite().min(1).max(2000), scale: z.number().min(0).max(100000), cx: z.number().finite().min(-10000000).max(10000000).optional(), cy: z.number().finite().min(-10000000).max(10000000).optional(), hiddenLayers: z.array(z.string().max(255)).max(200) }).strict()).max(12) }).strict()).max(20).optional(),
    xrefs: z.array(z.object({ id: z.number().int(), projectId: z.string().min(1).max(64), name: z.string().min(1).max(60), x: z.number().finite().min(-10000000).max(10000000), y: z.number().finite().min(-10000000).max(10000000), scale: z.number().positive().max(1000000), rotation: z.number().finite().min(-3600).max(3600), visible: z.boolean(), fade: z.boolean(), cache: z.object({ shapes: z.array(cadShapeSchema).max(5000), layerStyles: cadLayerStylesSchema.optional(), loadedAt: z.string().max(40) }).strict() }).strict()).max(20).optional(),
    /** line types loaded from AutoCAD .lin files (mm) */
    linetypes: z.array(z.object({ name: z.string().regex(/^[A-Za-z0-9_\-. $]{1,40}$/), description: z.string().max(120), pattern: z.array(z.number().finite().min(-10000).max(10000)).max(24) }).strict()).max(100).optional(),
    /** hatch patterns loaded from AutoCAD .pat files (mm) */
    hatchPatterns: z.array(z.object({ name: z.string().regex(/^[A-Za-z0-9_\-. $]{1,40}$/), description: z.string().max(120), families: z.array(z.object({ angle: z.number().finite().min(-3600).max(3600), x: z.number().finite().min(-100000).max(100000), y: z.number().finite().min(-100000).max(100000), dx: z.number().finite().min(-100000).max(100000), dy: z.number().finite().min(-100000).max(100000), dashes: z.array(z.number().finite().min(-100000).max(100000)).max(24) }).strict()).min(1).max(40) }).strict()).max(100).optional()
  }).strict().optional(),
  /** Parametric B-rep solids (lib/solid-model.ts). */
  solids: solidsSchema.optional(),
  notes: z.string().max(4000).default("")
}).strict().superRefine((model, ctx) => {
  if (model.cadDrawing) {
    const ids = new Set<number>();
    let pointCount = 0;
    model.cadDrawing.shapes.forEach((shape, index) => {
      pointCount += shape.points.length;
      if (ids.has(shape.id)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["cadDrawing", "shapes", index, "id"], message: "CAD shape IDs must be unique." });
      }
      ids.add(shape.id);
      // Non-text shapes may carry only a building-services tag (lib/cad-mep.ts): "mep:<kind>" on points and
      // appliances, "mep-run|..." on routed cables and pipes.
      const serviceTag = shape.type !== "text" && shape.text !== undefined && /^(mep:[A-Za-z]{2,20}|mep-run\|[A-Za-z0-9=|.]{1,200})$/.test(shape.text);
      if (!serviceTag && (shape.type === "text") !== (shape.text !== undefined)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["cadDrawing", "shapes", index, "text"], message: "Only text shapes carry text, and every text shape needs it." });
      }
      if (!model.cadDrawing!.layers.includes(shape.layer)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["cadDrawing", "shapes", index, "layer"], message: "Every CAD shape must reference a declared layer." });
      }
    });
    if (pointCount > 2_000_000) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["cadDrawing", "shapes"], message: "CAD drawing contains too many points to save." });
    }
  }
  if (model.kind === "electronics" && model.electronicsDesign !== undefined) {
    for (const issue of validateElectronicsDesign(model.electronicsDesign, { width: model.dimensions.width, depth: model.dimensions.depth })) {
      if (issue.severity === "error") {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["electronicsDesign"], message: issue.message });
      }
    }
  } else if (model.electronicsDesign !== undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["electronicsDesign"], message: "Electronics design data belongs only to electronics projects." });
  }

  const allowedByKind: Record<typeof model.kind, string[]> = {
    wheelchair: ["wheelDiameter", "seatWidth", "casterDiameter"],
    electronics: ["boardThickness", "pcbLayers", "connectorCount"],
    mechanical: ["shaftDiameter", "flangeDiameter", "boltHoleCount"],
    "hydraulic-seat": ["platformTravel", "hydraulicStroke", "loadCapacity"],
    bicycle: ["wheelDiameter", "wheelbase", "frameTube"],
    scooter: ["wheelDiameter", "wheelbase", "motorPower"],
    cup: ["cupVolume", "wallThickness"],
    "bus-model": ["passengerCapacity", "doorCount", "seatCount", "windowCount"],
    caravan: ["sleepingCapacity", "doorCount", "windowCount", "axleCount", "bedCount", "solarPanelCount", "waterTankCapacity"],
    "electric-heater": ["heaterPower", "heaterLevels"],
    microwave: ["microwavePower", "microwaveCapacity", "turntableDiameter"],
    "custom-product": []
  };
  const allowed = allowedByKind[model.kind];
  for (const key of Object.keys(model.parameters)) {
    if (!allowed.includes(key)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["parameters", key], message: "Parameter does not belong to this engineering discipline." });
    }
  }
  if (model.kind === "mechanical") {
    const shaftDiameter = model.parameters.shaftDiameter;
    const flangeDiameter = model.parameters.flangeDiameter;
    if (shaftDiameter !== undefined && flangeDiameter !== undefined) {
      const flangeRadius = flangeDiameter / 2;
      const shaftRadius = shaftDiameter / 2;
      const holeRadius = Math.max(2, Math.min(5, flangeRadius * 0.045));
      const minimumPitchRadius = shaftRadius + holeRadius + 2;
      const maximumPitchRadius = flangeRadius - holeRadius - 2;
      if (maximumPitchRadius <= minimumPitchRadius) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["parameters", "flangeDiameter"],
          message: "Flange diameter must leave enough radial clearance for the shaft and mounting holes."
        });
      }
    }
  }
  const reservedPartCodes: Record<typeof model.kind, string[]> = {
    wheelchair: ["WC-FRAME", "WC-REAR-WHEEL", "WC-SEAT", "WC-CASTER", "WC-FOOTREST", "WC-BRAKE"],
    "hydraulic-seat": ["HS-PLATFORM", "HS-RAIL", "HS-CYLINDER", "HS-PUMP", "HS-CONTROL", "HS-LOCK"],
    bicycle: ["BI-FRAME", "BI-WHEEL", "BI-FORK", "BI-CRANK", "BI-CHAIN", "BI-BRAKE"],
    scooter: ["SC-FRAME", "SC-WHEEL", "SC-MOTOR", "SC-BATTERY", "SC-BRAKE"],
    cup: ["CUP-BODY", "CUP-BASE", "CUP-HANDLE"],
    "custom-product": [],
    "bus-model": ["BUS-BODY", "BUS-CHASSIS", "BUS-AXLE", "BUS-WHEEL", "BUS-DOOR", "BUS-SEAT"],
    caravan: ["RV-BODY", "RV-CHASSIS", "RV-AXLE", "RV-WHEEL", "RV-DOOR", "RV-BED", "RV-KITCHEN", "RV-BATH", "RV-SOLAR", "RV-TANK"],
    "electric-heater": ["HT-BODY", "HT-ELEMENT", "HT-GUARD", "HT-CONTROL", "HT-BASE"],
    microwave: ["MW-CABINET", "MW-CAVITY", "MW-DOOR", "MW-TURNTABLE", "MW-MAGNETRON", "MW-CONTROL"],
    electronics: ["PCB-BASE", "PCB-MCU", "PCB-PASSIVE", "PCB-CONN"],
    mechanical: ["MECH-SHAFT", "MECH-FLANGE", "MECH-HOLE", "MECH-FASTENER"]
  };
  const reservedCodes = new Set(reservedPartCodes[model.kind]);
  model.customParts.forEach((part, index) => {
    if (reservedCodes.has(part.code)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["customParts", index, "code"],
        message: "Custom part codes must not duplicate standard component codes in this discipline."
      });
    }
  });
  const customPartCodes = new Set<string>();
  model.customParts.forEach((part, index) => {
    if (customPartCodes.has(part.code)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["customParts", index, "code"],
        message: "Custom part codes must be unique within an assembly."
      });
    }
    customPartCodes.add(part.code);
    if (part.shape === "ring" && part.dimensions.depth >= part.dimensions.width) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["customParts", index, "dimensions", "depth"],
        message: "Ring inner diameter must be smaller than its outer diameter."
      });
    }
  });
});

export type EngineeringProjectModel = z.infer<typeof engineeringProjectModelSchema>;

export const engineeringKinds = [
  { id: "hydraulic-seat", title: "مقعد رفع هيدروليكي للمركبات", subtitle: "مقعد باص أو سيارة مع رفع وخفض", description: "منصة المقعد، سكك الانزلاق، الأسطوانة والمضخة والصمامات وأقفال الأمان." },
  { id: "bicycle", title: "دراجة هوائية (سكليت)", subtitle: "هيكل وعجلات ونقل حركة", description: "إطار الدراجة، الشوكة، العجلات، الكرنك والسلسلة والفرامل." },
  { id: "scooter", title: "سكوتر", subtitle: "هيكل وعجلات ومحرك وبطارية", description: "تصميم هيكل السكوتر والعجلات والمحرك والبطارية والفرامل." },
  { id: "cup", title: "كاسة وأواني", subtitle: "أكواب وأوعية وأشكال دورانية", description: "حجم الكاسة وقطرها وارتفاعها وسماكة الجدار والقاعدة والمقبض." },
  { id: "bus-model", title: "تصميم موديلات الباصات", subtitle: "باصات نقل، سياحية، مدرسية وميني باص", description: "تصميم هيكل الباص الخارجي والداخلي، الأبواب، المقاعد، النوافذ، المحاور والعجلات." },
  { id: "caravan", title: "تصميم الكرفانات والمنازل المتنقلة", subtitle: "كرفان سحب، موتور هوم، وتخييم", description: "هيكل الكرفان، الشاسيه والمحاور، الأبواب والنوافذ، الأسرة، المطبخ، الحمام، خزانات المياه والطاقة الشمسية." },
  { id: "electric-heater", title: "تصميم صوبة كهربائية", subtitle: "هيكل وسخان وشبكة حماية وتحكم", description: "تصميم تصوري لجسم الصوبة وعناصر التسخين والحماية ومفاتيح التحكم." },
  { id: "microwave", title: "تصميم ميكروويف", subtitle: "هيكل وتجويف وباب وصحن دوار", description: "تصميم تصوري لغلاف الميكروويف والتجويف والباب والصحن الدوار ولوحة التحكم." },
  { id: "custom-product", title: "منتج حر من الصفر", subtitle: "أي فكرة أو جهاز أو قطعة تريد تصميمها", description: "مساحة عامة لإنشاء منتجات غير محدودة الاسم والفكرة وإضافة مكوناتها وأبعادها." },
  { id: "wheelchair", title: "كرسي متحرك يدوي", subtitle: "كرسي تنقل مستقل", description: "هيكل وعجلات ومقعد ومساند وفرامل لكرسي تنقل يدوي." },
  { id: "mechanical", title: "قطع ميكانيكية", subtitle: "محاور وتروس ووصلات وتجميعات", description: "أجزاء ميكانيكية بارامترية وتجميعها وفحص الأبعاد والتداخلات." },
  { id: "electronics", title: "التصميم الإلكتروني", subtitle: "لوحات PCB وتوزيع المكونات والأغلفة", description: "مخططات الدوائر، أبعاد اللوحة، مواقع المكونات، نقاط التوصيل، وغلاف الجهاز." }
] as const;

/** Preliminary geometric estimates only; not a bolt-design calculation. */
export function calculateMechanicalHolePattern(shaftDiameter = 24, flangeDiameter = 90) {
  const invalid = { pitchCircleRadius: 0, pitchCircleDiameter: 0, holeDiameter: 0, valid: false };
  if (
    !Number.isFinite(shaftDiameter) ||
    !Number.isFinite(flangeDiameter) ||
    shaftDiameter <= 0 ||
    shaftDiameter > 1000 ||
    flangeDiameter <= 0 ||
    flangeDiameter > 3000
  ) return invalid;

  const shaftRadius = shaftDiameter / 2;
  const flangeRadius = flangeDiameter / 2;
  const holeRadius = Math.max(2, Math.min(5, flangeRadius * 0.045));
  const minimumPitchRadius = shaftRadius + holeRadius + 2;
  const maximumPitchRadius = flangeRadius - holeRadius - 2;
  if (maximumPitchRadius <= minimumPitchRadius) return invalid;

  const pitchCircleRadius = Math.min(maximumPitchRadius, Math.max(minimumPitchRadius, flangeRadius * 0.72));
  return { pitchCircleRadius, pitchCircleDiameter: pitchCircleRadius * 2, holeDiameter: holeRadius * 2, valid: true };
}


/** Evenly spaced visual positions for a flange's configured bolt-hole count. */
export function getBoltHoleAngles(count = 4): number[] {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.min(64, Math.floor(count))) : 0;
  if (safeCount === 0) return [];
  return Array.from({ length: safeCount }, (_, index) => index * Math.PI * 2 / safeCount);
}
