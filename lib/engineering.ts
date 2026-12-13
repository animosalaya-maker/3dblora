import { z } from "zod";

export const engineeringCategorySchema = z.enum(["electronics", "wheelchair", "mechanical"]);

export const engineeringProjectModelSchema = z.object({
  schemaVersion: z.literal(1),
  domain: z.literal("engineering"),
  kind: engineeringCategorySchema,
  units: z.enum(["mm", "inch"]).default("mm"),
  dimensions: z.object({
    width: z.number().positive().max(10000),
    height: z.number().positive().max(10000),
    depth: z.number().positive().max(10000)
  }).strict(),
  parameters: z.object({ wheelDiameter: z.number().positive().max(1000).optional(), seatWidth: z.number().positive().max(2000).optional(), casterDiameter: z.number().positive().max(300).optional(), boardThickness: z.number().positive().max(100).optional(), pcbLayers: z.number().int().min(1).max(32).optional(), connectorCount: z.number().int().min(0).max(100).optional(), shaftDiameter: z.number().positive().max(1000).optional(), flangeDiameter: z.number().positive().max(3000).optional(), boltHoleCount: z.number().int().min(0).max(64).optional() }).strict().default({}),
  customParts: z.array(z.object({ code: z.string().trim().regex(/^[A-Z0-9_-]{2,24}$/), name: z.string().trim().min(1).max(100), quantity: z.number().int().min(0).max(100000), shape: z.enum(["box", "cylinder", "ring"]).default("box"), dimensions: z.object({ width: z.number().positive().max(2000).default(40), height: z.number().positive().max(2000).default(40), depth: z.number().positive().max(2000).default(40) }).strict().default({ width: 40, height: 40, depth: 40 }), specification: z.string().trim().max(300).default("") }).strict()).max(100).default([]),
  notes: z.string().max(4000).default("")
}).strict().superRefine((model, ctx) => {
  const allowed = model.kind === "wheelchair"
    ? ["wheelDiameter", "seatWidth", "casterDiameter"]
    : model.kind === "electronics"
      ? ["boardThickness", "pcbLayers", "connectorCount"]
      : ["shaftDiameter", "flangeDiameter", "boltHoleCount"];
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
  { id: "electronics", title: "التصميم الإلكتروني", subtitle: "لوحات PCB وتوزيع المكونات والأغلفة", description: "مخططات الدوائر، أبعاد اللوحة، مواقع المكونات، نقاط التوصيل، وغلاف الجهاز." },
  { id: "wheelchair", title: "كرسي متحرك هندسي", subtitle: "هيكل وعجلات ومقعد وأنظمة حركة", description: "تصميم الهيكل، قاعدة المقعد، العجلات، مساند القدمين واليدين، مع فحص الثبات والخلوص." },
  { id: "mechanical", title: "قطع ميكانيكية", subtitle: "محاور وتروس ووصلات وتجميعات", description: "أجزاء ميكانيكية بارامترية وتجميعها وفحص الأبعاد والتداخلات." }
] as const;

/** Preliminary geometric estimates only; not a bolt-design calculation. */
export function calculateMechanicalHolePattern(shaftDiameter = 24, flangeDiameter = 90) {
  const shaftRadius = shaftDiameter / 2;
  const flangeRadius = flangeDiameter / 2;
  const holeRadius = Math.max(2, Math.min(5, flangeRadius * 0.045));
  const minimumPitchRadius = shaftRadius + holeRadius + 2;
  const maximumPitchRadius = flangeRadius - holeRadius - 2;
  const pitchCircleRadius = Math.min(maximumPitchRadius, Math.max(minimumPitchRadius, flangeRadius * 0.72));
  return { pitchCircleRadius, pitchCircleDiameter: pitchCircleRadius * 2, holeDiameter: holeRadius * 2 };
}


/** Evenly spaced visual positions for a flange's configured bolt-hole count. */
export function getBoltHoleAngles(count = 4): number[] {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.min(64, Math.floor(count))) : 0;
  if (safeCount === 0) return [];
  return Array.from({ length: safeCount }, (_, index) => index * Math.PI * 2 / safeCount);
}
