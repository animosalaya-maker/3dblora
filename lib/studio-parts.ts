/** Pure helpers for BLORA CAD Studio (kept free of Three.js so they can be unit-tested). */
import { ARCH_LAYERS, wallAxis } from "./cad-architecture";

/** Storey height used when architectural walls and columns are turned into 3D parts. */
export const WALL_HEIGHT_MM = 2800;
export type StudioPart = {
  code: string;
  name: string;
  quantity: number;
  shape: "box" | "cylinder" | "ring";
  dimensions: { width: number; height: number; depth: number };
  position?: { x: number; y: number; z: number };
  rotation?: { x: number; y: number; z: number };
  color?: string;
  specification: string;
};
type CadShape = { id: number; type: string; points: { x: number; y: number }[]; layer: string };
type CustomPart = StudioPart;

export const roundStudio = (value: number, step = 0.1) => {
  const rounded = Number((Math.round(value / step) * step).toFixed(3));
  return rounded === 0 ? 0 : rounded;
};
export const clampStudio = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const round = roundStudio;
const clamp = clampStudio;

/** Next free part code such as PART-001. */
export function nextStudioPartCode(parts: { code: string }[], prefix = "PART"): string {
  const used = new Set(parts.map(part => part.code));
  for (let index = 1; index < 10000; index++) {
    const code = prefix + "-" + String(index).padStart(3, "0");
    if (!used.has(code)) return code;
  }
  return prefix + "-" + Date.now().toString(36).toUpperCase().slice(-6);
}

/**
 * Converts closed Draft shapes (rectangles, circles) into Studio parts that sit exactly on the
 * extruded Draft overlay: Draft (500,310) is the 3D origin, Draft Y maps to -Z, thickness is the height.
 */
export function partsFromDraftShapes(
  shapes: CadShape[],
  thickness: number,
  existing: { code: string }[]
): CustomPart[] {
  const created: CustomPart[] = [];
  const height = clamp(thickness, 1, 300);
  for (const shape of shapes) {
    if (created.length + existing.length >= 100) break;
    const [a, b] = [shape.points[0], shape.points[shape.points.length - 1]];
    if (!a || !b) continue;
    let part: Omit<CustomPart, "code"> | null = null;
    const axis = shape.type === "poly" ? wallAxis(shape as Parameters<typeof wallAxis>[0]) : null;
    if (axis) {
      if (axis.length > 10000 || axis.thickness > 2000) continue;
      const angle = Math.atan2(axis.uy, axis.ux) * 180 / Math.PI;
      part = { name: "جدار من الرسم #" + shape.id, quantity: 1, shape: "box", dimensions: { width: round(axis.length), height: WALL_HEIGHT_MM, depth: round(axis.thickness) },
        position: { x: round((axis.a.x + axis.b.x) / 2 - 500), y: WALL_HEIGHT_MM / 2, z: round((axis.a.y + axis.b.y) / 2 - 310) },
        rotation: { x: 0, y: round(-angle), z: 0 }, color: "#d9d4c7", specification: "جدار من Draft · سماكة " + round(axis.thickness) + " mm" };
    } else if (shape.type === "rect" && shape.layer === ARCH_LAYERS.column) {
      const width = Math.abs(b.x - a.x), depth = Math.abs(b.y - a.y);
      if (width < 1 || depth < 1 || width > 10000 || depth > 10000) continue;
      part = { name: "عمود من الرسم #" + shape.id, quantity: 1, shape: "box", dimensions: { width: round(width), height: WALL_HEIGHT_MM, depth: round(depth) },
        position: { x: round((a.x + b.x) / 2 - 500), y: WALL_HEIGHT_MM / 2, z: round((a.y + b.y) / 2 - 310) }, color: "#c9b79a", specification: "عمود من Draft" };
    } else if (shape.type === "rect" && shape.layer !== ARCH_LAYERS.stair) {
      const width = Math.abs(b.x - a.x), depth = Math.abs(b.y - a.y);
      if (width < 1 || depth < 1 || width > 10000 || depth > 10000) continue;
      part = { name: "لوح من الرسم #" + shape.id, quantity: 1, shape: "box", dimensions: { width: round(width), height, depth: round(depth) },
        position: { x: round((a.x + b.x) / 2 - 500), y: round(height / 2), z: round((a.y + b.y) / 2 - 310) }, specification: "من Draft · طبقة " + shape.layer };
    } else if (shape.type === "circle") {
      const diameter = 2 * Math.hypot(b.x - a.x, b.y - a.y);
      if (diameter < 1 || diameter > 10000) continue;
      part = { name: "أسطوانة من الرسم #" + shape.id, quantity: 1, shape: "cylinder", dimensions: { width: round(diameter), height, depth: round(diameter) },
        position: { x: round(a.x - 500), y: round(height / 2), z: round(a.y - 310) }, specification: "من Draft · طبقة " + shape.layer };
    }
    if (!part || Math.abs(part.position!.x) > 10000 || Math.abs(part.position!.z) > 10000) continue;
    created.push({ ...part, code: nextStudioPartCode([...existing, ...created], "DRAFT") });
  }
  return created;
}

