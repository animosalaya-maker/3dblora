import { z } from "zod";

export const engineeringPartCommandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("add"),
    name: z.string().trim().min(1).max(100),
    quantity: z.number().int().min(0).max(100000),
    shape: z.enum(["box", "cylinder", "ring"]),
    dimensions: z.object({
      width: z.number().positive().max(10000),
      height: z.number().positive().max(10000),
      depth: z.number().positive().max(10000)
    }).strict(),
    specification: z.string().trim().max(300).optional()
  }).strict(),
  z.object({ type: z.literal("remove"), code: z.string().regex(/^[A-Z0-9_-]{2,24}$/) }).strict()
]);

export type EngineeringPartCommand = z.infer<typeof engineeringPartCommandSchema>;
export type EngineeringCustomPart = {
  code: string;
  name: string;
  quantity: number;
  shape: "box" | "cylinder" | "ring";
  dimensions: { width: number; height: number; depth: number };
  position?: { x: number; y: number; z: number };
  specification: string;
};

/** Apply a bounded sequence of custom-part operations without mutating the input. */
export function applyEngineeringPartCommands(existing: EngineeringCustomPart[], commands: EngineeringPartCommand[]): EngineeringCustomPart[] {
  if (commands.length > 6) throw new Error("Too many custom-part operations.");
  const parts = existing.map(part => ({ ...part, dimensions: { ...part.dimensions }, position: part.position ? { ...part.position } : undefined }));
  for (const command of commands) {
    if (command.type === "add") {
      if (parts.length >= 100) throw new Error("Maximum custom component count reached.");
      if (command.shape === "ring" && command.dimensions.depth >= command.dimensions.width) throw new Error("Ring inner diameter must be smaller than outer diameter.");
      let index = 1;
      let code = "USER-" + String(index).padStart(3, "0");
      while (parts.some(part => part.code === code)) {
        index += 1;
        code = "USER-" + String(index).padStart(3, "0");
      }
      parts.push({
        code, name: command.name, quantity: command.quantity, shape: command.shape,
        dimensions: { ...command.dimensions },
        position: { x: 0, y: command.dimensions.height / 2, z: 0 },
        specification: command.specification ?? ""
      });
    } else {
      const index = parts.findIndex(part => part.code === command.code);
      if (index < 0) throw new Error("Requested custom component was not found.");
      parts.splice(index, 1);
    }
  }
  return parts;
}


/** Allow zero only at the assistant-output layer; the full project schema applies category-specific bounds. */
export const engineeringParameterChangesSchema = z.record(z.string(), z.number().finite().min(0).max(100000));
