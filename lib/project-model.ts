import { z } from "zod";
import { cabinetModelSchema } from "./cutlist";
import { engineeringCategorySchema, engineeringProjectModelSchema } from "./engineering";
import { validateFurnitureProduct, type FurnitureProductSpec } from "./furniture-products";

const currencySchema = z.enum(["USD", "EUR", "GBP", "TRY", "SYP"]);
const numericInputSchema = z.union([
  z.literal(""),
  z.string().max(32).regex(/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i).refine(value => { const amount = Number(value); return Number.isFinite(amount) && amount >= 0 && amount <= 1_000_000_000; }),
  z.number().finite().min(0).max(1_000_000_000),
  z.null()
]);
const wasteInputSchema = z.union([
  z.number().finite().min(0).max(50),
  z.string().max(8).regex(/^\d+(?:\.\d+)?$/).refine(value => {
    const percent = Number(value);
    return Number.isFinite(percent) && percent >= 0 && percent <= 50;
  })
]);

const costingSchema = z.object({
  currency: currencySchema,
  panelPricePerM2: numericInputSchema,
  solidPricePerM3: numericInputSchema,
  hardwareAllowance: numericInputSchema,
  wastePercent: wasteInputSchema
}).strict();

const manufacturingSchema = z.object({
  kerfMm: z.number().finite().min(0).max(20).optional(),
  edgeBandingThicknessMm: z.union([z.literal(0.4), z.literal(1), z.literal(2)]).optional(),
  sheetWidthMm: z.number().finite().int().min(100).max(10000).optional(),
  sheetHeightMm: z.number().finite().int().min(100).max(10000).optional()
}).strict();
const whole = (min: number, max: number) => z.number().finite().int().safe().min(min).max(max);
const finishSchema = z.enum(["oak", "walnut", "black"]);
const tableSchema = z.object({
  kind: z.literal("table"), widthMm: whole(400, 3000), depthMm: whole(300, 1500),
  heightMm: whole(350, 1200), topThicknessMm: whole(12, 80),
  legSectionMm: whole(30, 150), legInsetMm: whole(0, 250), finish: finishSchema,
  costing: costingSchema.optional(), manufacturing: manufacturingSchema.optional()
}).strict();
const chairSchema = z.object({
  kind: z.literal("chair"), widthMm: whole(350, 900), depthMm: whole(350, 900),
  heightMm: whole(650, 1400), seatHeightMm: whole(350, 550),
  seatThicknessMm: whole(12, 60), legSectionMm: whole(25, 80),
  backrestThicknessMm: whole(12, 50), finish: finishSchema, costing: costingSchema.optional(), manufacturing: manufacturingSchema.optional()
}).strict();
const bedSchema = z.object({
  kind: z.literal("bed"), widthMm: whole(800, 2400), lengthMm: whole(1800, 2400),
  headboardHeightMm: whole(500, 1800), platformHeightMm: whole(150, 700),
  railThicknessMm: whole(18, 80), slatCount: whole(4, 40),
  finish: finishSchema, costing: costingSchema.optional(), manufacturing: manufacturingSchema.optional()
}).strict();
const shelfSchema = z.object({
  kind: z.literal("shelf"), widthMm: whole(200, 2400), heightMm: whole(300, 2800),
  depthMm: whole(120, 800), boardThicknessMm: whole(12, 50),
  shelfCount: whole(1, 20), finish: finishSchema, costing: costingSchema.optional(), manufacturing: manufacturingSchema.optional()
}).strict();
const furnitureSchema = z.discriminatedUnion("kind", [tableSchema, chairSchema, bedSchema, shelfSchema]);

export const projectCategorySchema = z.enum([
  "wardrobe", "kitchen", "bedroom", "desk", "cabinet", "table", "chair", "bed", "shelf",
  "electronics", "wheelchair", "mechanical", "hydraulic-seat", "bicycle",
  "scooter", "cup", "bus-model", "caravan", "electric-heater", "microwave", "custom-product"
]);

/** Validate a stored project model against the project's selected discipline. */
export function isProjectModelValidForCategory(category: string, model: unknown): boolean {
  if (engineeringCategorySchema.safeParse(category).success) {
    const parsed = engineeringProjectModelSchema.safeParse(model);
    return parsed.success && parsed.data.kind === category;
  }
  if (!projectCategorySchema.safeParse(category).success || !model || typeof model !== "object" || Array.isArray(model)) return false;
  const record = model as Record<string, unknown>;
  const validateFurniture = (candidate: unknown, expectedKind?: FurnitureProductSpec["kind"]) => {
    const parsed = furnitureSchema.safeParse(candidate);
    if (!parsed.success || (expectedKind && parsed.data.kind !== expectedKind)) return false;
    return validateFurnitureProduct(parsed.data as FurnitureProductSpec).length === 0;
  };

  if (category === "table" || category === "chair" || category === "bed" || category === "shelf") {
    const product = record.furniture ?? record;
    if (!validateFurniture(product, category)) return false;
    if (record.furniture !== undefined) {
      // The main cabinet editor can update a project that also contains a furniture
      // section. Preserve that cabinet model while validating both sections strictly.
      const cabinetKeys = ["width", "height", "depth", "doors", "shelves", "thickness", "finish"];
      const allowedKeys = new Set([...cabinetKeys, "furniture"]);
      if (Object.keys(record).some(key => !allowedKeys.has(key))) return false;
      const cabinetModel = Object.fromEntries(cabinetKeys
        .filter(key => key in record)
        .map(key => [key, record[key]]));
      const hasCabinetModel = cabinetKeys.some(key => key in record);
      return !hasCabinetModel || cabinetModelSchema.safeParse(cabinetModel).success;
    }
    return true;
  }

  const cabinetKeys = ["width", "height", "depth", "doors", "shelves", "thickness", "finish"];
  const allowedKeys = new Set([...cabinetKeys, "furniture"]);
  if (Object.keys(record).some(key => !allowedKeys.has(key))) return false;
  const cabinetModel = Object.fromEntries(cabinetKeys.filter(key => key in record).map(key => [key, record[key]]));
  if (!cabinetModelSchema.safeParse(cabinetModel).success) return false;
  return record.furniture === undefined || validateFurniture(record.furniture);
}

const ALL_MODEL_CATEGORIES: string[] = [...engineeringCategorySchema.options, ...projectCategorySchema.options];

/**
 * A project section's model. The default section mirrors the legacy project model, so it must stay valid
 * for the project's category. Other sections may hold any supported model kind, or be empty while new.
 */
export function isSectionModelValid(model: unknown, projectCategory: string, isDefaultSection: boolean): boolean {
  if (isDefaultSection) return isProjectModelValidForCategory(projectCategory, model);
  if (model && typeof model === "object" && !Array.isArray(model) && Object.keys(model).length === 0) return true;
  return ALL_MODEL_CATEGORIES.some(category => isProjectModelValidForCategory(category, model));
}
