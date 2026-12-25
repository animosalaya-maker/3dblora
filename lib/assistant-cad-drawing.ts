import { runCadScript } from "./cad-script";
import { z } from "zod";
import { CAD_MAX_SHAPES } from "./cad-drawing-import";
import { roomFromCorners, type ArchShape } from "./cad-architecture";
import { MEP_APPLIANCE_KINDS, MEP_POINT_KINDS, decodeRun, floorHeatingAt, mepPoint, routeElectrical, routeHeating, routePlumbing, wallHeatingAt, type MepKind } from "./cad-mep";

const MEP_KIND_VALUES = [...MEP_POINT_KINDS, ...MEP_APPLIANCE_KINDS] as [MepKind, ...MepKind[]];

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
  z.object({
    type: z.literal("transform_shape"),
    id: z.number().int().safe().nonnegative(),
    translate: pointSchema.optional(),
    scale: z.object({
      x: z.number().finite().min(0.01).max(100).optional(),
      y: z.number().finite().min(0.01).max(100).optional()
    }).strict().refine(value => Object.keys(value).length > 0).optional(),
    rotate: z.number().finite().min(-360).max(360).optional()
  }).strict().refine(value => Boolean(value.translate || value.scale || value.rotate !== undefined)),
  z.object({ type: z.literal("remove_shape"), id: z.number().int().safe().nonnegative() }).strict(),
  z.object({ type: z.literal("add_layer"), name: z.string().trim().min(1).max(255).refine(value => !/[\\u0000-\\u001f\\u007f]/.test(value)) }).strict(),
  /** A room: inner rectangle from/to (mm) with walls around it. */
  z.object({ type: z.literal("add_room"), from: pointSchema, to: pointSchema, thickness: z.number().finite().min(50).max(1000).optional(), name: z.string().trim().min(1).max(60).optional() }).strict(),
  /** An electrical/plumbing point or an appliance centred at `at`. */
  z.object({ type: z.literal("place_mep"), kind: z.enum(MEP_KIND_VALUES), at: pointSchema }).strict(),
  /** Automatic routing inside the walls; replaces earlier runs of the same systems. */
  z.object({ type: z.literal("route_mep"), system: z.enum(["electrical", "plumbing", "heating", "all"]) }).strict(),
  /** Floor heating loops in the room around `at`. */
  z.object({ type: z.literal("add_floor_heating"), at: pointSchema, spacing: z.number().finite().min(100).max(300).optional() }).strict(),
  /** Wall heating on the face of the wall nearest `at`, between from and to mm above the floor. */
  z.object({ type: z.literal("add_wall_heating"), at: pointSchema, from: z.number().finite().min(0).max(2400).optional(), to: z.number().finite().min(300).max(2700).optional(), spacing: z.number().finite().min(75).max(300).optional() }).strict(),
  z.object({ type: z.literal("clear_mep_runs") }).strict()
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

export const MAX_ASSISTANT_DRAWING_COMMANDS = 40;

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
export function applyAssistantCadDrawingCommands<T extends { shapes: AssistantCadShape[]; layers: string[] }>(
  current: T | undefined,
  commands: AssistantCadDrawingCommand[]
): T {
  if (commands.length > MAX_ASSISTANT_DRAWING_COMMANDS) throw new Error("Too many CAD drawing commands.");
  let shapes = (current?.shapes ?? []).map(shape => ({ ...shape, points: shape.points.map(point => ({ ...point })) }));
  const nextId = () => shapes.reduce((max, shape) => Math.max(max, shape.id), -1) + 1;
  const ensureLayers = (added: AssistantCadShape[]) => {
    for (const layer of new Set(added.map(shape => shape.layer))) {
      if (layers.includes(layer)) continue;
      if (layers.length >= 100) throw new Error("Maximum CAD layer count reached.");
      layers.push(layer);
    }
  };
  // ids handed out inside one command must not collide before the shapes are pushed
  const idAllocator = () => { let next = nextId(); return () => next++; };
  const layers = [...new Set(current?.layers?.length ? current.layers : ["0", "Construction", "Dimensions"])];
  for (const command of commands) {
    if (command.type === "add_layer") {
      if (!layers.includes(command.name)) {
        if (layers.length >= 100) throw new Error("Maximum CAD layer count reached.");
        layers.push(command.name);
      }
      continue;
    }
    if (command.type === "add_room") {
      const added = roomFromCorners(command.from, command.to, command.thickness ?? 200, command.name ?? "غرفة", idAllocator()) as AssistantCadShape[];
      ensureLayers(added); shapes.push(...added);
      continue;
    }
    if (command.type === "place_mep") {
      const added = mepPoint(command.kind, command.at, idAllocator(), shapes as ArchShape[]) as AssistantCadShape[];
      ensureLayers(added); shapes.push(...added);
      continue;
    }
    if (command.type === "add_floor_heating") {
      const added = floorHeatingAt(shapes as ArchShape[], command.at, idAllocator(), command.spacing).add as AssistantCadShape[];
      ensureLayers(added); shapes.push(...added);
      continue;
    }
    if (command.type === "add_wall_heating") {
      const added = wallHeatingAt(shapes as ArchShape[], command.at, idAllocator(), command.from, command.to, command.spacing) as AssistantCadShape[];
      ensureLayers(added); shapes.push(...added);
      continue;
    }
    if (command.type === "clear_mep_runs") {
      shapes = shapes.filter(shape => { const info = decodeRun(shape.text); return !info || info.system === "heat" || info.system === "heatwall"; });
      continue;
    }
    if (command.type === "route_mep") {
      const allocate = idAllocator();
      const hasHeating = shapes.some(shape => { const info = decodeRun(shape.text); return info?.system === "heat" || info?.system === "heatwall"; });
      const routes = command.system === "all" ? [routeElectrical, routePlumbing, ...(hasHeating ? [routeHeating] : [])] : command.system === "electrical" ? [routeElectrical] : command.system === "plumbing" ? [routePlumbing] : [routeHeating];
      for (const route of routes) {
        const result = route(shapes as ArchShape[], allocate);
        shapes = [...shapes.filter(shape => !result.removeIds.includes(shape.id)), ...(result.add as AssistantCadShape[])];
        ensureLayers(result.add as AssistantCadShape[]);
      }
      continue;
    }
    if (command.type === "remove_shape") {
      const index = shapes.findIndex(shape => shape.id === command.id);
      if (index < 0) throw new Error("CAD shape not found.");
      shapes.splice(index, 1);
      continue;
    }
    if (command.type === "transform_shape") {
      const shape = shapes.find(item => item.id === command.id);
      if (!shape) throw new Error("CAD shape not found.");
      const center = shape.points.reduce((sum, point) => ({ x: sum.x + point.x / shape.points.length, y: sum.y + point.y / shape.points.length }), { x: 0, y: 0 });
      const sx = command.scale?.x ?? 1, sy = command.scale?.y ?? 1;
      const radians = (command.rotate ?? 0) * Math.PI / 180;
      const cos = Math.cos(radians), sin = Math.sin(radians);
      shape.points = shape.points.map(point => {
        const x = (point.x - center.x) * sx;
        const y = (point.y - center.y) * sy;
        const next = {
          x: center.x + x * cos - y * sin + (command.translate?.x ?? 0),
          y: center.y + x * sin + y * cos + (command.translate?.y ?? 0)
        };
        if (!Number.isFinite(next.x) || !Number.isFinite(next.y) || Math.abs(next.x) > 10000 || Math.abs(next.y) > 10000) {
          throw new Error("Transformed CAD geometry is outside allowed coordinates.");
        }
        return { x: Number(next.x.toFixed(3)), y: Number(next.y.toFixed(3)) };
      });
      continue;
    }
    if (shapes.length >= CAD_MAX_SHAPES) throw new Error("Maximum CAD shape count reached.");
    const layer = command.layer ?? layers[0] ?? "0";
    if (!layers.includes(layer)) {
      if (layers.length >= 100) throw new Error("Maximum CAD layer count reached.");
      layers.push(layer);
    }
    const id = nextId();
    shapes.push({ id, type: command.shape, points: command.points.map(point => ({ ...point })), layer });
  }
  const pointCount = shapes.reduce((sum, shape) => sum + shape.points.length, 0);
  if (pointCount > 20000) throw new Error("CAD drawing contains too many points.");
  if (shapes.length > CAD_MAX_SHAPES) throw new Error("Maximum CAD shape count reached.");
  // Keep everything else on the drawing (layer styles, constraints) untouched.
  return { ...(current ?? {}), shapes, layers } as T;
}

export const MAX_ASSISTANT_SCRIPT_CHARS = 12_000, MAX_ASSISTANT_SCRIPT_SHAPES = 3_000;

/**
 * Runs an AutoCAD script (.scr) the assistant wrote and adds what it draws to the drawing. The script is
 * parsed by the same reader as a user's .scr file, so the assistant can only use the commands BLORA reads.
 */
export function applyAssistantScript<T extends { shapes: AssistantCadShape[]; layers: string[] }>(current: T | undefined, script: string): { drawing: T; added: number; commands: number; errors: string[] } {
  if (script.length > MAX_ASSISTANT_SCRIPT_CHARS) throw new Error("Script too long.");
  const result = runCadScript(script);
  if (result.shapes.length > MAX_ASSISTANT_SCRIPT_SHAPES) throw new Error("Script draws too many objects.");
  const base = (current ?? { shapes: [], layers: ["0", "Construction", "Dimensions"] }) as T;
  const layers = [...new Set(base.layers?.length ? base.layers : ["0", "Construction", "Dimensions"])];
  for (const layer of result.layers) if (!layers.includes(layer)) {
    if (layers.length >= 100) throw new Error("Maximum CAD layer count reached.");
    layers.push(layer);
  }
  let next = base.shapes.reduce((max, shape) => Math.max(max, shape.id), -1) + 1;
  const added = result.shapes.map(shape => ({ id: next++, type: shape.type, points: shape.points, layer: shape.layer, ...(shape.text !== undefined ? { text: shape.text } : {}) })) as AssistantCadShape[];
  return { drawing: { ...base, shapes: [...base.shapes, ...added], layers }, added: added.length, commands: result.commands, errors: result.errors };
}
