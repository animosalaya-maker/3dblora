import { z } from "zod";
import { cabinetModelSchema } from "@/lib/cutlist";
import { assistantDetectedLanguage, assistantFieldLabel, type AssistantLanguage } from "@/lib/assistant-language";

export const cadCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("set_dimensions"), width: z.number().int().min(300).max(6000).optional(), height: z.number().int().min(300).max(4000).optional(), depth: z.number().int().min(200).max(1500).optional() }).strict(),
  z.object({ type: z.literal("set_doors"), count: z.number().int().min(1).max(12) }).strict(),
  z.object({ type: z.literal("set_shelves"), count: z.number().int().min(0).max(20) }).strict(),
  z.object({ type: z.literal("set_thickness"), thickness: z.number().int().min(12).max(40) }).strict(),
  z.object({ type: z.literal("set_finish"), finish: z.enum(["oak", "walnut", "black"]) }).strict(),
  z.object({ type: z.literal("reset") }).strict()
]);

export type CadCommand = z.infer<typeof cadCommandSchema>;

export function applyCadCommand(current: unknown, command: CadCommand) {
  if (command.type === "set_dimensions" && command.width === undefined && command.height === undefined && command.depth === undefined) throw new Error("At least one dimension is required.");
  const base = cabinetModelSchema.parse(current);
  const next = command.type === "reset" ? {
    width: 2400, height: 2200, depth: 600, doors: 4, shelves: 3, thickness: 18, finish: "oak" as const
  } : command.type === "set_dimensions" ? { ...base, width: command.width ?? base.width, height: command.height ?? base.height, depth: command.depth ?? base.depth }
    : command.type === "set_doors" ? { ...base, doors: command.count }
    : command.type === "set_shelves" ? { ...base, shelves: command.count }
    : command.type === "set_thickness" ? { ...base, thickness: command.thickness }
    : { ...base, finish: command.finish };
  return cabinetModelSchema.parse(next);
}

export const MAX_COMMANDS_PER_REQUEST = 6;

/** Applies several validated commands in order; every step is re-validated against the cabinet schema. */
export function applyCadCommands(current: unknown, commands: CadCommand[]) {
  if (commands.length === 0) throw new Error("No commands supplied.");
  if (commands.length > MAX_COMMANDS_PER_REQUEST) throw new Error("Too many commands.");
  let model = cabinetModelSchema.parse(current);
  for (const command of commands) model = applyCadCommand(model, command);
  return model;
}

const finishLabels = {
  ar: { oak: "سنديان", walnut: "جوز", black: "أسود" },
  en: { oak: "Oak", walnut: "Walnut", black: "Black" },
  tr: { oak: "Meşe", walnut: "Ceviz", black: "Siyah" }
};

/** Human-readable list of changes in the selected language. */
export function describeModelChanges(before: unknown, after: unknown, language: AssistantLanguage = "ar", sampleText = ""): string[] {
  const a = cabinetModelSchema.parse(before);
  const b = cabinetModelSchema.parse(after);
  const locale = language === "auto" ? assistantDetectedLanguage(language, sampleText) : language;
  const keys = ["width", "height", "depth", "doors", "shelves", "thickness", "finish"] as const;
  const changes: string[] = [];
  for (const key of keys) {
    if (a[key] === b[key]) continue;
    const label = assistantFieldLabel(key, locale);
    const from = key === "finish" ? finishLabels[locale][a.finish] : String(a[key]);
    const to = key === "finish" ? finishLabels[locale][b.finish] : String(b[key]);
    const suffix = key === "width" || key === "height" || key === "depth" || key === "thickness" ? " mm" : "";
    changes.push(locale === "ar" ? `${label}: من ${from} إلى ${to}${suffix}` : `${label}: ${from} → ${to}${suffix}`);
  }
  return changes;
}

/** Human-readable Arabic list of what changed between two valid cabinet models. */
export function describeModelChanges(before: unknown, after: unknown): string[] {
  const a = cabinetModelSchema.parse(before);
  const b = cabinetModelSchema.parse(after);
  const changes: string[] = [];
  for (const key of Object.keys(fieldLabels) as (keyof typeof fieldLabels)[]) {
    if (a[key] === b[key]) continue;
    const { label, unit } = fieldLabels[key];
    const from = key === "finish" ? finishLabels[a.finish] : String(a[key]);
    const to = key === "finish" ? finishLabels[b.finish] : String(b[key]);
    const suffix = unit ? " " + unit : "";
    changes.push(`${label}: من ${from}${suffix} إلى ${to}${suffix}`);
  }
  return changes;
}
