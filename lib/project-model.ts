import { z } from "zod";
import { cabinetModelSchema } from "./cutlist";
import { engineeringCategorySchema, engineeringProjectModelSchema } from "./engineering";

export const projectCategorySchema = z.enum([
  "wardrobe", "kitchen", "bedroom", "desk", "cabinet",
  "electronics", "wheelchair", "mechanical", "hydraulic-seat", "bicycle",
  "scooter", "cup", "bus-model", "caravan", "electric-heater", "microwave", "custom-product"
]);

/** Validate a stored project model against the project's selected discipline. */
export function isProjectModelValidForCategory(category: string, model: unknown): boolean {
  if (engineeringCategorySchema.safeParse(category).success) {
    const parsed = engineeringProjectModelSchema.safeParse(model);
    return parsed.success && parsed.data.kind === category;
  }
  if (!projectCategorySchema.safeParse(category).success) return false;
  return cabinetModelSchema.safeParse(model).success;
}
