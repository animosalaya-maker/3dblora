import { z } from "zod";
import { cabinetModelSchema } from "@/lib/cutlist";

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
