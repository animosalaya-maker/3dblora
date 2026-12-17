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
    material: z.string().trim().min(1).max(80).optional(),
    specification: z.string().trim().max(300).optional()
  }).strict(),
  z.object({ type: z.literal("add_library"), itemId: z.string().uuid(), quantity: z.number().int().min(1).max(10000) }).strict(),
  z.object({
    type: z.literal("update"),
    code: z.string().regex(/^[A-Z0-9_-]{2,24}$/),
    dimensions: z.object({
      width: z.number().finite().min(1).max(10000).optional(),
      height: z.number().finite().min(1).max(10000).optional(),
      depth: z.number().finite().min(1).max(10000).optional()
    }).strict().refine(value => Object.keys(value).length > 0).optional(),
    position: z.object({
      x: z.number().finite().min(-10000).max(10000).optional(),
      y: z.number().finite().min(-10000).max(10000).optional(),
      z: z.number().finite().min(-10000).max(10000).optional()
    }).strict().refine(value => Object.keys(value).length > 0).optional(),
    rotation: z.object({
      x: z.number().finite().min(-360).max(360).optional(),
      y: z.number().finite().min(-360).max(360).optional(),
      z: z.number().finite().min(-360).max(360).optional()
    }).strict().refine(value => Object.keys(value).length > 0).optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    material: z.string().trim().min(1).max(80).optional(),
    specification: z.string().max(300).optional()
  }).strict().refine(value => Boolean(value.dimensions || value.position || value.rotation || value.color !== undefined || value.material !== undefined || value.specification !== undefined)),
  z.object({ type: z.literal("remove"), code: z.string().regex(/^[A-Z0-9_-]{2,24}$/) }).strict()
]);

export type EngineeringPartCommand = z.infer<typeof engineeringPartCommandSchema>;
export type ResolvedEngineeringPartCommand = Exclude<EngineeringPartCommand, { type: "add_library" }>;
export type EngineeringCustomPart = {
  code: string;
  name: string;
  quantity: number;
  shape: "box" | "cylinder" | "ring";
  dimensions: { width: number; height: number; depth: number };
  position?: { x: number; y: number; z: number };
  rotation?: { x: number; y: number; z: number };
  color?: string;
  material?: string;
  specification: string;
};

/** Apply a bounded sequence of custom-part operations without mutating the input. */
export function applyEngineeringPartCommands(existing: EngineeringCustomPart[], commands: ResolvedEngineeringPartCommand[]): EngineeringCustomPart[] {
  if (commands.length > 6) throw new Error("Too many custom-part operations.");
  const parts: EngineeringCustomPart[] = existing.map(part => ({ ...part, dimensions: { ...part.dimensions }, position: part.position ? { ...part.position } : undefined, rotation: part.rotation ? { ...part.rotation } : undefined }));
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
        ...(command.material ? { material: command.material } : {}),
        specification: command.specification ?? ""
      });
    } else if (command.type === "update") {
      const index = parts.findIndex(part => part.code === command.code);
      if (index < 0) throw new Error("Requested custom component was not found.");
      const current = parts[index];
      const next: EngineeringCustomPart = {
        ...current,
        ...(command.dimensions ? { dimensions: { ...current.dimensions, ...command.dimensions } } : {}),
        ...(command.position ? { position: { x: current.position?.x ?? 0, y: current.position?.y ?? current.dimensions.height / 2, z: current.position?.z ?? 0, ...command.position } } : {}),
        ...(command.material !== undefined ? { material: command.material } : {}),
        ...(command.specification !== undefined ? { specification: command.specification } : {})
      };
      if (command.rotation) {
        const rotation = { x: current.rotation?.x ?? 0, y: current.rotation?.y ?? 0, z: current.rotation?.z ?? 0, ...command.rotation };
        if (rotation.x || rotation.y || rotation.z) next.rotation = rotation; else delete next.rotation;
      }
      if (command.color !== undefined) next.color = command.color.toLowerCase();
      if (next.shape === "ring" && next.dimensions.depth >= next.dimensions.width) throw new Error("Ring inner diameter must be smaller than outer diameter.");
      parts[index] = next;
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
