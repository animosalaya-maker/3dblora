// Architectural drafting: walls, openings (doors, windows), rooms, columns and stairs on the Draft board.
// Walls are closed 4-point polygons on the A-WALL layer: p0→p1 runs along one face, p3 is opposite p0.
import { CadModifyError } from "./cad-drawing-modify";

type Point = { x: number; y: number };
export type ArchShape = { id: number; type: "line" | "rect" | "circle" | "arc" | "poly" | "text" | "dimension" | "pen"; points: Point[]; layer: string; text?: string };

export const ARCH_LAYERS = { wall: "A-WALL", door: "A-DOOR", window: "A-WIND", room: "A-ROOM", column: "A-COLS", stair: "A-STRS" } as const;
export const ARCH_LAYER_COLORS: Record<string, string> = { "A-WALL": "#e8e2d4", "A-DOOR": "#d7b56d", "A-WIND": "#7cc6e8", "A-ROOM": "#9fd49a", "A-COLS": "#e8a07c", "A-STRS": "#c9a0e8" };

const EPS = 1e-6;
const round = (value: number) => Math.round(value * 1000) / 1000;
const pt = (x: number, y: number): Point => ({ x: round(x), y: round(y) });

/** A wall of a given thickness centred on the segment a→b. */
export function wallFromAxis(a: Point, b: Point, thickness: number, nextId: () => number): ArchShape {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 1) throw new CadModifyError("طول الجدار قصير جداً.");
  if (!(thickness >= 10 && thickness <= 2000)) throw new CadModifyError("سماكة الجدار يجب أن تكون بين 10 و2000 mm.");
  const nx = -(b.y - a.y) / length * thickness / 2, ny = (b.x - a.x) / length * thickness / 2;
  return { id: nextId(), type: "poly", layer: ARCH_LAYERS.wall, points: [pt(a.x + nx, a.y + ny), pt(b.x + nx, b.y + ny), pt(b.x - nx, b.y - ny), pt(a.x - nx, a.y - ny)] };
}

export type WallAxis = { a: Point; b: Point; length: number; thickness: number; ux: number; uy: number };

/** Reads a wall polygon back as its centre axis and thickness, or null if the shape isn't a wall. */
export function wallAxis(shape: ArchShape): WallAxis | null {
  if (shape.layer !== ARCH_LAYERS.wall || shape.type !== "poly" || shape.points.length !== 4) return null;
  const [p0, p1, p2, p3] = shape.points;
  const a = { x: (p0.x + p3.x) / 2, y: (p0.y + p3.y) / 2 }, b = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const thickness = Math.hypot(p0.x - p3.x, p0.y - p3.y);
  if (length < EPS || thickness < EPS) return null;
  return { a, b, length, thickness, ux: (b.x - a.x) / length, uy: (b.y - a.y) / length };
}

/** Nearest wall to a point (within its thickness plus a tolerance) and the distance along its axis. */
export function wallAt(shapes: ArchShape[], point: Point, tolerance = 50): { wall: ArchShape; axis: WallAxis; along: number } | null {
  let best: { wall: ArchShape; axis: WallAxis; along: number; distance: number } | null = null;
  for (const wall of shapes) {
    const axis = wallAxis(wall);
    if (!axis) continue;
    const along = (point.x - axis.a.x) * axis.ux + (point.y - axis.a.y) * axis.uy;
    if (along < -tolerance || along > axis.length + tolerance) continue;
    const across = Math.abs((point.x - axis.a.x) * -axis.uy + (point.y - axis.a.y) * axis.ux);
    if (across > axis.thickness / 2 + tolerance) continue;
    if (!best || across < best.distance) best = { wall, axis, along: Math.max(0, Math.min(axis.length, along)), distance: across };
  }
  return best ? { wall: best.wall, axis: best.axis, along: best.along } : null;
}

function along(axis: WallAxis, distance: number, offset = 0): Point {
  return pt(axis.a.x + axis.ux * distance - axis.uy * offset, axis.a.y + axis.uy * distance + axis.ux * offset);
}

/**
 * Cuts an opening of `width` centred at `center` (distance along the wall) and returns the wall pieces left
 * on either side plus the symbol for a door (leaf + swing arc) or a window (frame + two glass lines).
 */
export function insertOpening(wall: ArchShape, center: number, width: number, kind: "door" | "window", nextId: () => number, swing: 1 | -1 = 1): { remove: number; add: ArchShape[] } {
  const axis = wallAxis(wall);
  if (!axis) throw new CadModifyError("انقر على جدار.");
  if (!(width >= 300 && width <= 6000)) throw new CadModifyError("عرض الفتحة يجب أن يكون بين 300 و6000 mm.");
  if (width > axis.length - 1) throw new CadModifyError("الفتحة أعرض من الجدار.");
  const start = Math.max(0, Math.min(axis.length - width, center - width / 2));
  const end = start + width;
  const add: ArchShape[] = [];
  if (start > 1) add.push(wallFromAxis(axis.a, along(axis, start), axis.thickness, nextId));
  if (axis.length - end > 1) add.push(wallFromAxis(along(axis, end), axis.b, axis.thickness, nextId));
  const half = axis.thickness / 2;
  // Jambs close the wall ends at the opening.
  const layer = kind === "door" ? ARCH_LAYERS.door : ARCH_LAYERS.window;
  add.push({ id: nextId(), type: "line", layer, points: [along(axis, start, -half), along(axis, start, half)] });
  add.push({ id: nextId(), type: "line", layer, points: [along(axis, end, -half), along(axis, end, half)] });
  if (kind === "door") {
    const hinge = along(axis, start, swing * half);
    const open = along(axis, start, swing * (half + width));
    add.push({ id: nextId(), type: "line", layer, points: [hinge, open] });
    const arc: Point[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = (i / 16) * Math.PI / 2;
      arc.push(along(axis, start + Math.cos(t) * width, swing * (half + Math.sin(t) * width)));
    }
    add.push({ id: nextId(), type: "arc", layer, points: arc });
  } else {
    for (const offset of [-half, -half / 3, half / 3, half]) {
      add.push({ id: nextId(), type: "line", layer, points: [along(axis, start, offset), along(axis, end, offset)] });
    }
  }
  return { remove: wall.id, add };
}

/** A rectangular room: four walls around the inner rectangle a–b plus a name and area label. */
export function roomFromCorners(a: Point, b: Point, thickness: number, name: string, nextId: () => number, textHeight = 200): ArchShape[] {
  const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x), y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y);
  if (x2 - x1 < 500 || y2 - y1 < 500) throw new CadModifyError("الغرفة صغيرة جداً (أقل من 500 mm).");
  const h = thickness / 2;
  // Walls run on the outside of the inner rectangle and overlap at the corners.
  const walls = [
    wallFromAxis({ x: x1 - thickness, y: y1 - h }, { x: x2 + thickness, y: y1 - h }, thickness, nextId),
    wallFromAxis({ x: x2 + h, y: y1 }, { x: x2 + h, y: y2 }, thickness, nextId),
    wallFromAxis({ x: x2 + thickness, y: y2 + h }, { x: x1 - thickness, y: y2 + h }, thickness, nextId),
    wallFromAxis({ x: x1 - h, y: y2 }, { x: x1 - h, y: y1 }, thickness, nextId)
  ];
  const area = (x2 - x1) * (y2 - y1) / 1e6;
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
  const title = (name.trim() || "غرفة").slice(0, 60);
  const label = title + "\n" + area.toFixed(2) + " m²";
  const size = Math.max(50, Math.min(textHeight, (x2 - x1) / 8));
  const x = cx - Math.max(title.length, 8) * size * 0.27;
  const text: ArchShape = { id: nextId(), type: "text", layer: ARCH_LAYERS.room, text: label, points: [pt(x, cy), pt(x, cy - size)] };
  return [...walls, text];
}

/** Square column with diagonal hatch lines. */
export function columnAt(center: Point, size: number, nextId: () => number): ArchShape[] {
  if (!(size >= 100 && size <= 3000)) throw new CadModifyError("مقاس العمود يجب أن يكون بين 100 و3000 mm.");
  const h = size / 2;
  const a = pt(center.x - h, center.y - h), b = pt(center.x + h, center.y + h);
  return [
    { id: nextId(), type: "rect", layer: ARCH_LAYERS.column, points: [a, b] },
    { id: nextId(), type: "line", layer: ARCH_LAYERS.column, points: [a, b] },
    { id: nextId(), type: "line", layer: ARCH_LAYERS.column, points: [pt(a.x, b.y), pt(b.x, a.y)] }
  ];
}

/** Straight stair inside rectangle a–b: treads across the long side, a walking line and an arrow. */
export function stairFromCorners(a: Point, b: Point, tread: number, nextId: () => number): { shapes: ArchShape[]; steps: number } {
  const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x), y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y);
  if (!(tread >= 150 && tread <= 500)) throw new CadModifyError("عمق الدرجة يجب أن يكون بين 150 و500 mm.");
  const horizontal = x2 - x1 >= y2 - y1;
  const run = horizontal ? x2 - x1 : y2 - y1;
  const across = horizontal ? y2 - y1 : x2 - x1;
  if (run < tread * 2 || across < 500) throw new CadModifyError("مساحة الدرج صغيرة جداً.");
  const steps = Math.floor(run / tread);
  const shapes: ArchShape[] = [{ id: nextId(), type: "rect", layer: ARCH_LAYERS.stair, points: [pt(x1, y1), pt(x2, y2)] }];
  for (let i = 1; i < steps; i++) {
    const d = i * run / steps;
    shapes.push({ id: nextId(), type: "line", layer: ARCH_LAYERS.stair, points: horizontal ? [pt(x1 + d, y1), pt(x1 + d, y2)] : [pt(x1, y1 + d), pt(x2, y1 + d)] });
  }
  const mid = horizontal ? (y1 + y2) / 2 : (x1 + x2) / 2;
  const s = horizontal ? pt(x1 + run * 0.05, mid) : pt(mid, y1 + run * 0.05);
  const e = horizontal ? pt(x2 - run * 0.05, mid) : pt(mid, y2 - run * 0.05);
  shapes.push({ id: nextId(), type: "line", layer: ARCH_LAYERS.stair, points: [s, e] });
  const head = Math.min(across * 0.15, 200);
  shapes.push({ id: nextId(), type: "poly", layer: ARCH_LAYERS.stair, points: horizontal
    ? [e, pt(e.x - head, e.y - head / 2), pt(e.x - head, e.y + head / 2)]
    : [e, pt(e.x - head / 2, e.y - head), pt(e.x + head / 2, e.y - head)] });
  return { shapes, steps };
}

export type ArchSummary = { rooms: { name: string; area: number }[]; totalArea: number; wallLength: number; wallCount: number; doors: number; windows: number; columns: number; stairs: number };

/** Room schedule and quantities from the drawing: rooms and areas (from room labels), wall length, openings. */
export function archSummary(shapes: ArchShape[]): ArchSummary {
  const rooms: { name: string; area: number }[] = [];
  let wallLength = 0, wallCount = 0, doors = 0, windowLines = 0, columns = 0, stairs = 0;
  for (const shape of shapes) {
    const axis = wallAxis(shape);
    if (axis) { wallLength += axis.length; wallCount++; continue; }
    if (shape.layer === ARCH_LAYERS.room && shape.type === "text" && shape.text) {
      const match = /^([\s\S]*?)\n([\d.]+) m²$/.exec(shape.text);
      if (match) rooms.push({ name: match[1].trim(), area: Number(match[2]) });
    } else if (shape.layer === ARCH_LAYERS.door && shape.type === "arc") doors++;
    else if (shape.layer === ARCH_LAYERS.window && shape.type === "line") windowLines++;
    else if (shape.layer === ARCH_LAYERS.column && shape.type === "rect") columns++;
    else if (shape.layer === ARCH_LAYERS.stair && shape.type === "rect") stairs++;
  }
  const totalArea = Math.round(rooms.reduce((sum, room) => sum + room.area, 0) * 100) / 100;
  // Each window is drawn with two jambs and four glass/frame lines.
  return { rooms, totalArea, wallLength: Math.round(wallLength), wallCount, doors, windows: Math.floor(windowLines / 6), columns, stairs };
}

/** CSV room schedule (UTF-8 with BOM so spreadsheet apps read Arabic correctly). */
export function archScheduleCsv(summary: ArchSummary): string {
  const cell = (value: string | number) => { const text = String(value); return /[",\n]/.test(text) ? "\"" + text.replace(/"/g, "\"\"") + "\"" : text; };
  const lines = [["Room", "Area (m2)"], ...summary.rooms.map(room => [room.name, room.area.toFixed(2)]), ["Total", summary.totalArea.toFixed(2)], [], ["Walls", String(summary.wallCount)], ["Wall length (mm)", String(summary.wallLength)], ["Doors", String(summary.doors)], ["Windows", String(summary.windows)], ["Columns", String(summary.columns)], ["Stairs", String(summary.stairs)]];
  return "\uFEFF" + lines.map(line => line.map(cell).join(",")).join("\r\n") + "\r\n";
}
