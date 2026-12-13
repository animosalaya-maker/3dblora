import { cabinetModelSchema } from "./cutlist";
import { engineeringCategorySchema, engineeringProjectModelSchema } from "./engineering";

/** Validate a stored project model against the project's selected discipline. */
export function isProjectModelValidForCategory(category: string, model: unknown): boolean {
  if (engineeringCategorySchema.safeParse(category).success) {
    const parsed = engineeringProjectModelSchema.safeParse(model);
    return parsed.success && parsed.data.kind === category;
  }
  return cabinetModelSchema.safeParse(model).success;
}
