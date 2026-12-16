import { z } from "zod";

const pointSchema = z.object({
  x: z.number().finite().min(-10000).max(10000),
  y: z.number().finite().min(-10000).max(10000)
}).strict();

const addShapeSchema = z.object({
  type: z.literal("add_shape"),
  shape: z.enum(["line", "rect", "circle", "dimension", "poly", "arc"]),
  points: z.array(pointSchema).min(2).max(100),
  layer: z.string().trim().min(1).max(255).optional()
}).strict();

export const assistantCadDrawingCommandSchema = z.discriminatedUnion("type", [
  addShapeSchema,
  z.object({ type: z.literal("remove_shape"), id: z.number().int().safe().nonnegative() }).strict(),
  z.object({ type: z.literal("add_layer"), name: z.string().trim().min(1).max(255).refine(value => !/[\\u0000-\\u001f\\u007f]/.test(value)) }).strict()
]).superRefine((command, ctx) => {
  if (command.type !== "add_shape") return;
  if ((command.shape === "line" || command.shape === "rect" || command.shape === "circle" || command.shape === "dimension") && command.points.length !== 2) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["points"], message: "This CAD shape requires exactly two points." });
  }
  if (command.shape === "poly" && command.points.length < 3) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["points"], message: "A polygon requires at least three points." });
  }
});

export type AssistantCadDrawingCommand = z.infer<typeof assistantCadDrawingCommandSchema>;
export type AssistantCadShape = {
  id: number;
  type: "pen" | "line" | "rect" | "circle" | "arc" | "dimension" | "poly" | "text";
  text?: string;
  points: { x: number; y: number }[];
  layer: string;
};

export const MAX_ASSISTANT_DRAWING_COMMANDS = 12;

/**
 * Return only drawing commands that make an observable change.
 * Layer creation is idempotent; an add_shape command may implicitly create its layer.
 */
export function getEffectiveAssistantCadDrawingCommands(
  current: { shapes: AssistantCadShape[]; layers: string[] } | undefined,
  commands: AssistantCadDrawingCommand[]
): AssistantCadDrawingCommand[] {
  const layers = new Set(current?.layers?.length ? current.layers : ["0", "Construction", "Dimensions"]);
  const effective: AssistantCadDrawingCommand[] = [];
  for (const command of commands) {
    if (command.type === "add_layer") {
      if (layers.has(command.name)) continue;
      layers.add(command.name);
      effective.push(command);
      continue;
    }
    if (command.type === "add_shape") {
      const layer = command.layer ?? [...layers][0] ?? "0";
      layers.add(layer);
    }
    effective.push(command);
  }
  return effective;
}

/** Applies bounded assistant drawing operations while preserving existing layers and geometry. */
export function applyAssistantCadDrawingCommands(
  current: { shapes: AssistantCadShape[]; layers: string[] } | undefined,
  commands: AssistantCadDrawingCommand[]
): { shapes: AssistantCadShape[]; layers: string[] } {
  if (commands.length > MAX_ASSISTANT_DRAWING_COMMANDS) throw new Error("Too many CAD drawing commands.");
  const shapes = (current?.shapes ?? []).map(shape => ({ ...shape, points: shape.points.map(point => ({ ...point })) }));
  const layers = [...new Set(current?.layers?.length ? current.layers : ["0", "Construction", "Dimensions"])];
  for (const command of commands) {
    if (command.type === "add_layer") {
      if (!layers.includes(command.name)) {
        if (layers.length >= 100) throw new Error("Maximum CAD layer count reached.");
        layers.push(command.name);
      }
      continue;
    }
    if (command.type === "remove_shape") {
      const index = shapes.findIndex(shape => shape.id === command.id);
      if (index < 0) throw new Error("CAD shape not found.");
      shapes.splice(index, 1);
      continue;
    }
    if (shapes.length >= 5000) throw new Error("Maximum CAD shape count reached.");
    const layer = command.layer ?? layers[0] ?? "0";
    if (!layers.includes(layer)) {
      if (layers.length >= 100) throw new Error("Maximum CAD layer count reached.");
      layers.push(layer);
    }
    const id = shapes.reduce((max, shape) => Math.max(max, shape.id), -1) + 1;
    shapes.push({ id, type: command.shape, points: command.points.map(point => ({ ...point })), layer });
  }
  const pointCount = shapes.reduce((sum, shape) => sum + shape.points.length, 0);
  if (pointCount > 20000) throw new Error("CAD drawing contains too many points.");
  return { shapes, layers };
}
