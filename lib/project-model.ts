import { z } from "zod";
import { cabinetModelSchema } from "./cutlist";
import { engineeringCategorySchema, engineeringProjectModelSchema } from "./engineering";
import { validateFurnitureProduct, type FurnitureProductSpec } from "./furniture-products";

export const projectCategorySchema = z.enum([
  "wardrobe", "kitchen", "bedroom", "desk", "cabinet", "table", "chair",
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
  const cabinetKeys = ["width", "height", "depth", "doors", "shelves", "thickness", "finish"];
  const cabinetModel = Object.fromEntries(cabinetKeys.filter(key => key in record).map(key => [key, record[key]]));
  const hasCabinet = cabinetKeys.every(key => key in cabinetModel);
  const validateFurniture = (candidate: unknown, expectedKind?: "table" | "chair") => {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return false;
    const product = candidate as Record<string, unknown>;
    if (product.kind !== "table" && product.kind !== "chair") return false;
    if (expectedKind && product.kind !== expectedKind) return false;
    return validateFurnitureProduct(product as unknown as FurnitureProductSpec).length === 0;
  };

  if (category === "table" || category === "chair") {
    const product = record.furniture ?? record;
    if (!validateFurniture(product, category)) return false;
    return !hasCabinet || cabinetModelSchema.safeParse(cabinetModel).success;
  }

  if (!hasCabinet || !cabinetModelSchema.safeParse(cabinetModel).success) return false;
  const allowedKeys = new Set([...cabinetKeys, "furniture"]);
  if (Object.keys(record).some(key => !allowedKeys.has(key))) return false;
  return record.furniture === undefined || validateFurniture(record.furniture);
}
