// Building services on the Draft board: electrical points, plumbing points, appliances,
// automatic routing inside the walls, and a bill of quantities.
//
// Points and appliances are ordinary drawing shapes tagged with `text: "mep:<kind>"`:
//   points     → circle on M-FIXT (centre = points[0])
//   appliances → rect on M-APPL (+ a text label on the same layer)
// Routed runs are open polylines ("pen") on E-LIGHT / E-POWER / P-COLD / P-HOT / P-DRAIN with
// `text: "mep-run|..."` metadata, so quantities can always be recomputed from the drawing alone.
import { ARCH_LAYERS, wallAxis, type ArchShape } from "./cad-architecture";
import { CadModifyError } from "./cad-drawing-modify";

type Point = { x: number; y: number };
export type MepShape = ArchShape;

export const MEP_LAYERS = {
  fixture: "M-FIXT", appliance: "M-APPL",
  light: "E-LIGHT", power: "E-POWER", cold: "P-COLD", hot: "P-HOT", drain: "P-DRAIN",
  heatFloor: "H-FLOOR", heatWall: "H-WALL", heatLead: "H-LEAD"
} as const;
export const MEP_LAYER_COLORS: Record<string, string> = {
  "M-FIXT": "#f2d16b", "M-APPL": "#b8c4d6", "E-LIGHT": "#ffd54a", "E-POWER": "#ff8a3d",
  "P-COLD": "#4aa8ff", "P-HOT": "#ff5a5a", "P-DRAIN": "#9a8f80",
  "H-FLOOR": "#ff4fa3", "H-WALL": "#c77dff", "H-LEAD": "#e0448a"
};
export const ELECTRICAL_LAYERS: string[] = [MEP_LAYERS.light, MEP_LAYERS.power];
export const PLUMBING_LAYERS: string[] = [MEP_LAYERS.cold, MEP_LAYERS.hot, MEP_LAYERS.drain];
export const HEATING_LAYERS: string[] = [MEP_LAYERS.heatFloor, MEP_LAYERS.heatWall, MEP_LAYERS.heatLead];

export type MepKind =
  | "panel" | "light" | "switch" | "socket" | "inlet" | "drainOut"
  | "sink" | "washer" | "dishwasher" | "fridge" | "oven" | "heater" | "toilet" | "shower"
  | "manifold" | "boiler" | "towelRail";

type Electric = { circuit: "lighting" | "sockets" | "dedicated"; height: number; cable?: number; amps?: number };
type Plumb = { cold?: number; hot?: number; drain?: number; drainSize?: number };
type KindInfo = { label: string; appliance?: { width: number; depth: number }; electric?: Electric; plumbing?: Plumb };

/** What each point or appliance needs. Heights are mm above the finished floor. */
export const MEP_KINDS: Record<MepKind, KindInfo> = {
  panel: { label: "لوحة كهرباء" },
  light: { label: "لمبة", electric: { circuit: "lighting", height: 2800 } },
  switch: { label: "مفتاح", electric: { circuit: "lighting", height: 1100 } },
  socket: { label: "فيش", electric: { circuit: "sockets", height: 300 } },
  inlet: { label: "مدخل المي" },
  drainOut: { label: "مصرف رئيسي" },
  sink: { label: "مجلى", appliance: { width: 800, depth: 600 }, plumbing: { cold: 500, hot: 500, drain: 450, drainSize: 50 } },
  washer: { label: "غسالة", appliance: { width: 600, depth: 600 }, electric: { circuit: "dedicated", height: 300, cable: 2.5, amps: 16 }, plumbing: { cold: 800, drain: 700, drainSize: 50 } },
  dishwasher: { label: "جلاية", appliance: { width: 600, depth: 600 }, electric: { circuit: "dedicated", height: 300, cable: 2.5, amps: 16 }, plumbing: { cold: 400, drain: 400, drainSize: 50 } },
  fridge: { label: "براد", appliance: { width: 700, depth: 700 }, electric: { circuit: "sockets", height: 300 } },
  oven: { label: "فرن", appliance: { width: 600, depth: 600 }, electric: { circuit: "dedicated", height: 300, cable: 6, amps: 32 } },
  heater: { label: "سخان مي", appliance: { width: 500, depth: 500 }, electric: { circuit: "dedicated", height: 1800, cable: 2.5, amps: 16 }, plumbing: { cold: 1500 } },
  toilet: { label: "تواليت", appliance: { width: 400, depth: 700 }, plumbing: { cold: 200, drain: 0, drainSize: 100 } },
  shower: { label: "دوش", appliance: { width: 900, depth: 900 }, plumbing: { cold: 1100, hot: 1100, drain: 0, drainSize: 50 } },
  manifold: { label: "موزع تدفئة" },
  boiler: { label: "كومبي", appliance: { width: 440, depth: 340 }, electric: { circuit: "sockets", height: 1300 }, plumbing: { cold: 1200 } },
  towelRail: { label: "مشعاع حمام", appliance: { width: 500, depth: 100 } }
};

export const MEP_POINT_KINDS: MepKind[] = ["panel", "light", "switch", "socket", "inlet", "drainOut", "manifold"];
export const MEP_APPLIANCE_KINDS: MepKind[] = ["sink", "washer", "dishwasher", "fridge", "oven", "heater", "toilet", "shower", "boiler", "towelRail"];

/** Cables and pipes run near the ceiling (electrical) and low in the wall (water supply). */
export const ROUTE_HEIGHT = { electrical: 2700, supply: 300, drain: 0 } as const;
const PANEL_HEIGHT = 1600, INLET_HEIGHT = 300, HEATER_OUT_HEIGHT = 1700;
const LIGHTING_PER_CIRCUIT = 10, SOCKETS_PER_CIRCUIT = 8;
/** Longest jump from a point to the nearest wall before routing falls back to a direct (floor) run. */
const WALL_REACH = 2500;
const SYMBOL_RADIUS = 120;

const round = (value: number) => Math.round(value * 10) / 10;
const pt = (x: number, y: number): Point => ({ x: round(x), y: round(y) });
const dist = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

export function mepKindOf(shape: MepShape): MepKind | null {
  if (!shape.text?.startsWith("mep:")) return null;
  const kind = shape.text.slice(4) as MepKind;
  return kind in MEP_KINDS ? kind : null;
}

/** Real plan symbols. Local frame: x runs along the wall, y goes from the wall face into the room (mm). */
type Local = { type: MepShape["type"]; points: Point[]; tag?: boolean };

const circle = (cx: number, cy: number, r: number, tag = false): Local => ({ type: "circle", points: [{ x: cx, y: cy }, { x: cx + r, y: cy }], tag });
const box = (x1: number, y1: number, x2: number, y2: number, tag = false): Local => ({ type: "poly", points: [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }], tag });
const seg = (x1: number, y1: number, x2: number, y2: number, tag = false): Local => ({ type: "line", points: [{ x: x1, y: y1 }, { x: x2, y: y2 }], tag });
const arc = (cx: number, cy: number, r: number, from: number, to: number, type: Local["type"] = "arc"): Local => {
  const points: Point[] = [];
  for (let i = 0; i <= 16; i++) { const t = (from + (to - from) * i / 16) * Math.PI / 180; points.push({ x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) }); }
  return { type, points };
};
const ellipse = (cx: number, cy: number, rx: number, ry: number): Local => {
  const points: Point[] = [];
  for (let i = 0; i < 24; i++) { const t = i / 24 * Math.PI * 2; points.push({ x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) }); }
  return { type: "poly", points };
};

/** Symbol parts in the local frame; exactly one part carries the kind tag. Appliances: back at y = 0, front at y = depth. */
function symbolParts(kind: MepKind): Local[] {
  const size = MEP_KINDS[kind].appliance;
  const w = size?.width ?? 0, d = size?.depth ?? 0, h = w / 2;
  switch (kind) {
    // IEC 60617 style: socket = half circle on the wall with the plate line; switch = small circle with a lever.
    case "socket": return [seg(-45, 0, 45, 0, true), arc(0, 0, 45, 0, 180), seg(0, 45, 0, 90), seg(-25, 0, -25, 20), seg(25, 0, 25, 20)];
    case "switch": return [seg(-40, 0, 40, 0, true), seg(0, 0, 0, 45), circle(0, 60, 15), seg(10, 72, 55, 120)];
    case "light": return [circle(0, 0, 150, true), seg(-106, -106, 106, 106), seg(-106, 106, 106, -106)];
    case "panel": return [box(-200, 0, 200, 110, true), seg(-200, 110, 200, 0), seg(-170, 20, -170, 90), seg(-140, 20, -140, 90), seg(-110, 20, -110, 90)];
    case "inlet": return [box(-60, 0, 60, 120, true), { type: "poly", points: [{ x: -45, y: 25 }, { x: 45, y: 95 }, { x: 45, y: 25 }, { x: -45, y: 95 }] }, seg(0, 120, 0, 170)];
    case "drainOut": return [box(-75, 30, 75, 180, true), seg(-75, 80, 75, 80), seg(-75, 130, 75, 130), seg(-25, 30, -25, 180), seg(25, 30, 25, 180)];
    case "oven": return [box(-h, 0, h, d, true), circle(-h / 2, d * 0.28, 85), circle(h / 2, d * 0.28, 70), circle(-h / 2, d * 0.68, 70), circle(h / 2, d * 0.68, 95), seg(-h + 30, d - 35, h - 30, d - 35)];
    case "fridge": return [box(-h, 0, h, d, true), seg(-h, d - 60, h, d - 60), seg(h - 50, d - 60, h - 50, d), seg(-h + 60, d - 30, -h + 60, d - 150)];
    case "washer": return [box(-h, 0, h, d, true), seg(-h, 90, h, 90), circle(0, (d + 90) / 2, Math.min(w, d - 90) * 0.36), circle(0, (d + 90) / 2, Math.min(w, d - 90) * 0.26), circle(h - 70, 45, 22)];
    case "dishwasher": return [box(-h, 0, h, d, true), box(-h + 40, 40, h - 40, d - 90), seg(-h + 60, d - 45, h - 60, d - 45)];
    case "sink": return [box(-h, 0, h, d, true), box(-h + 70, 110, h - 70, d - 70), circle(0, (d + 40) / 2 + 20, 28), seg(0, 30, 0, 110), circle(0, 30, 22), circle(-70, 30, 16), circle(70, 30, 16)];
    case "heater": return [box(-h, 0, h, d, true), circle(0, d / 2, Math.min(w, d) / 2 - 15), circle(0, d / 2, 35), seg(-80, d / 2, 80, d / 2)];
    case "toilet": return [box(-h, 0, h, d, true), box(-h + 10, 10, h - 10, 190), ellipse(0, 190 + (d - 200) / 2, h - 25, (d - 200) / 2 - 5), ellipse(0, 190 + (d - 200) / 2 + 15, h - 75, (d - 200) / 2 - 70)];
    case "manifold": return [box(-300, 0, 300, 90, true), seg(-300, 45, 300, 45), ...[-225, -150, -75, 0, 75, 150, 225].map(x => seg(x, 90, x, 150))];
    case "boiler": return [box(-h, 0, h, d, true), box(-h + 40, 40, h - 40, d - 60), circle(0, d / 2, 50), seg(-h + 60, d - 30, h - 60, d - 30)];
    case "towelRail": return [box(-h, 0, h, d, true), seg(-h + 25, 25, -h + 25, d - 25), seg(h - 25, 25, h - 25, d - 25), seg(-h + 25, d / 2, h - 25, d / 2)];
    case "shower": return [box(-h, 0, h, d, true), seg(-h, 0, h, d), seg(h, 0, -h, d), circle(0, d / 2, 45), circle(-h + 120, 60, 40)];
  }
}

export type WallMount = { origin: Point; u: Point; n: Point };

/** Where a symbol clicked at `at` sits: on the face of the nearest wall (facing the click), or free. */
export function mountAt(shapes: MepShape[], at: Point, kind: MepKind): WallMount {
  const free: WallMount = { origin: at, u: { x: 1, y: 0 }, n: { x: 0, y: -1 } };
  if (kind === "light") return free;
  const size = MEP_KINDS[kind].appliance;
  const reach = size ? Math.max(size.width, size.depth) : 700;
  let best: { axis: NonNullable<ReturnType<typeof wallAxis>>; along: number; across: number } | null = null;
  for (const shape of shapes) {
    const axis = wallAxis(shape);
    if (!axis) continue;
    const along = (at.x - axis.a.x) * axis.ux + (at.y - axis.a.y) * axis.uy;
    const across = (at.x - axis.a.x) * -axis.uy + (at.y - axis.a.y) * axis.ux;
    if (along < 0 || along > axis.length || Math.abs(across) > axis.thickness / 2 + reach) continue;
    if (!best || Math.abs(across) < Math.abs(best.across)) best = { axis, along, across };
  }
  if (!best) return size ? { ...free, origin: pt(at.x, at.y + size.depth / 2) } : free;
  const { axis, across } = best;
  const side = across >= 0 ? 1 : -1;
  const n = { x: -axis.uy * side, y: axis.ux * side };
  const u = { x: axis.ux * side, y: axis.uy * side };
  // Keep the whole symbol on the wall.
  const half = size ? size.width / 2 : 60;
  const along = Math.min(Math.max(best.along, Math.min(half, axis.length / 2)), Math.max(axis.length - half, axis.length / 2));
  const face = axis.thickness / 2;
  return { origin: pt(axis.a.x + axis.ux * along + n.x * face, axis.a.y + axis.uy * along + n.y * face), u, n };
}

const place = (mount: WallMount, p: Point): Point => pt(mount.origin.x + mount.u.x * p.x + mount.n.x * p.y, mount.origin.y + mount.u.y * p.x + mount.n.y * p.y);

/** World outline of an appliance footprint (the tagged shape). */
function footprintOf(shape: MepShape): Point[] | null {
  const kind = mepKindOf(shape);
  if (!kind || !MEP_KINDS[kind].appliance) return null;
  if (shape.type === "rect") { const [a, b] = shape.points; return [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }]; }
  return shape.type === "poly" ? shape.points : null;
}

/** Separating-axis test for two convex outlines; touching edges do not count as overlap. */
function overlaps(a: Point[], b: Point[]): boolean {
  for (const poly of [a, b]) for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const ax = -(q.y - p.y), ay = q.x - p.x;
    const range = (list: Point[]) => { let min = Infinity, max = -Infinity; for (const v of list) { const s = v.x * ax + v.y * ay; min = Math.min(min, s); max = Math.max(max, s); } return [min, max]; };
    const [a1, a2] = range(a), [b1, b2] = range(b);
    const tol = 1e-6 * Math.hypot(ax, ay) * 1000;
    if (a2 <= b1 + tol || b2 <= a1 + tol) return false;
  }
  return true;
}

/**
 * Point, switch, light, panel, inlet, drain or appliance as a real plan symbol at its real size, set on the face
 * of the nearest wall. Appliances never overlap: they slide along the wall to the nearest free place.
 */
export function mepPoint(kind: MepKind, at: Point, nextId: () => number, shapes: MepShape[] = []): MepShape[] {
  let mount = mountAt(shapes, at, kind);
  const parts = symbolParts(kind);
  const size = MEP_KINDS[kind].appliance;
  if (size) {
    const others = shapes.map(footprintOf).filter((outline): outline is Point[] => Boolean(outline));
    const outline = (m: WallMount) => parts[0].points.map(p => place(m, p));
    if (others.some(other => overlaps(outline(mount), other))) {
      let found: WallMount | null = null;
      for (let step = 1; step <= 120 && !found; step++) {
        for (const sign of [1, -1]) {
          const shift = sign * step * 50;
          const moved = mountAt(shapes, { x: at.x + mount.u.x * shift, y: at.y + mount.u.y * shift }, kind);
          if (!others.some(other => overlaps(outline(moved), other))) { found = moved; break; }
        }
      }
      if (!found) throw new CadModifyError("لا يوجد مكان فارغ على هذا الجدار لـ" + MEP_KINDS[kind].label + ".");
      mount = found;
    }
  }
  const layer = size ? MEP_LAYERS.appliance : MEP_LAYERS.fixture;
  const out: MepShape[] = parts.map(part => ({ id: nextId(), type: part.type, layer, points: part.points.map(p => place(mount, p)), ...(part.tag ? { text: "mep:" + kind } : {}) }));
  const label = MEP_KINDS[kind].label;
  const textHeight = size ? Math.min(70, size.width / 8) : 60;
  const textWidth = label.length * textHeight * 0.54;
  // Labels stay horizontal: along the front edge inside an appliance, or clear of a wall point on the room side.
  let anchor: Point;
  if (size) anchor = place(mount, { x: 0, y: size.depth - textHeight * 0.9 });
  else if (kind === "light") anchor = pt(at.x, at.y + 150 + textHeight);
  else {
    const depth = kind === "panel" ? 110 : kind === "drainOut" ? 180 : kind === "switch" ? 125 : 120;
    const gap = 50 + Math.abs(mount.n.x) * textWidth / 2 + Math.abs(mount.n.y) * textHeight / 2;
    anchor = place(mount, { x: 0, y: depth + gap });
  }
  const x = anchor.x - textWidth / 2;
  out.push({ id: nextId(), type: "text", layer, text: label, points: [pt(x, anchor.y + textHeight / 2), pt(x, anchor.y - textHeight / 2)] });
  return out;
}

/** @deprecated kept for callers that place appliances directly; same as mepPoint. */
export const mepAppliance = mepPoint;

export type MepItem = { id: number; kind: MepKind; at: Point };

/** Tagged points and appliances; the connection point is the centre of the tagged shape. */
export function mepItems(shapes: MepShape[]): MepItem[] {
  const items: MepItem[] = [];
  for (const shape of shapes) {
    const kind = mepKindOf(shape);
    if (!kind || shape.points.length < 2) continue;
    const [a, b] = shape.points;
    let at: Point;
    if (shape.type === "circle") at = pt(a.x, a.y);
    else if (shape.type === "rect" || shape.type === "line") at = pt((a.x + b.x) / 2, (a.y + b.y) / 2);
    else at = pt(shape.points.reduce((s, p) => s + p.x, 0) / shape.points.length, shape.points.reduce((s, p) => s + p.y, 0) / shape.points.length);
    items.push({ id: shape.id, kind, at });
  }
  return items;
}

// ---------- Routing graph along the wall axes ----------

type Wall = { a: Point; b: Point; length: number; ux: number; uy: number; thickness: number; stations: number[] };
type Graph = { walls: Wall[]; nodes: Point[]; edges: Map<number, { to: number; w: number }[]>; key: Map<string, number> };

function projectOnWall(wall: Wall, p: Point): { along: number; across: number } {
  const along = (p.x - wall.a.x) * wall.ux + (p.y - wall.a.y) * wall.uy;
  const across = Math.abs((p.x - wall.a.x) * -wall.uy + (p.y - wall.a.y) * wall.ux);
  return { along, across };
}
const atStation = (wall: Wall, s: number): Point => pt(wall.a.x + wall.ux * s, wall.a.y + wall.uy * s);

function readWalls(shapes: MepShape[]): Wall[] {
  const walls: Wall[] = [];
  for (const shape of shapes) {
    const axis = wallAxis(shape);
    if (axis) walls.push({ a: axis.a, b: axis.b, length: axis.length, ux: axis.ux, uy: axis.uy, thickness: axis.thickness, stations: [0, axis.length] });
  }
  return walls;
}

function addEdge(graph: Graph, from: number, to: number, w: number) {
  if (from === to) return;
  if (!graph.edges.has(from)) graph.edges.set(from, []);
  if (!graph.edges.has(to)) graph.edges.set(to, []);
  graph.edges.get(from)!.push({ to, w });
  graph.edges.get(to)!.push({ to: from, w });
}

function node(graph: Graph, p: Point): number {
  const k = Math.round(p.x) + ":" + Math.round(p.y);
  let id = graph.key.get(k);
  if (id === undefined) { id = graph.nodes.length; graph.nodes.push(p); graph.key.set(k, id); }
  return id;
}

/** Nearest wall attachment for a point: the point on a wall axis and the wall it is on. */
function attach(walls: Wall[], p: Point): { wall: Wall; along: number; distance: number } | null {
  let best: { wall: Wall; along: number; distance: number } | null = null;
  for (const wall of walls) {
    const { along } = projectOnWall(wall, p);
    const s = Math.max(0, Math.min(wall.length, along));
    const d = dist(p, atStation(wall, s));
    if (d <= WALL_REACH && (!best || d < best.distance)) best = { wall, along: s, distance: d };
  }
  return best;
}

/**
 * Builds the graph: wall axes split at every station (ends, junctions, attachment points).
 * Wall ends that touch another wall (L and T corners) are joined to it, and crossing walls meet at their crossing.
 */
export type RouteLevel = "ceiling" | "low";
type Opening = { a: Point; b: Point; kind: "door" | "window"; penalty?: number };
/** Extra cost (mm) for a low pipe crossing under a door, so it goes round unless that is much longer. */
const DOOR_CROSSING_PENALTY = 1500;

/**
 * Gaps between two pieces of the same wall that hold a door or window (insertOpening leaves jamb lines on
 * A-DOOR / A-WIND). Cables at ceiling height may cross over doors and windows; low pipes may pass under a
 * window but never under a door.
 */
function openingsOf(shapes: MepShape[], walls: Wall[]): Opening[] {
  const jambs = shapes.filter(shape => shape.type === "line" && (shape.layer === ARCH_LAYERS.door || shape.layer === ARCH_LAYERS.window))
    .map(shape => ({ mid: { x: (shape.points[0].x + shape.points[1].x) / 2, y: (shape.points[0].y + shape.points[1].y) / 2 }, kind: shape.layer === ARCH_LAYERS.door ? "door" as const : "window" as const }));
  const out: Opening[] = [];
  for (const wall of walls) for (const other of walls) {
    if (other === wall || Math.abs(wall.ux * other.uy - wall.uy * other.ux) > 0.01) continue;
    for (const end of [wall.a, wall.b]) for (const start of [other.a, other.b]) {
      const gap = dist(end, start);
      if (gap < 250 || gap > 6000) continue;
      // both ends on one line, and the gap runs along it
      const along = Math.abs((start.x - end.x) * wall.ux + (start.y - end.y) * wall.uy);
      if (Math.abs(along - gap) > 1) continue;
      const kinds = jambs.filter(jamb => {
        const t = ((jamb.mid.x - end.x) * (start.x - end.x) + (jamb.mid.y - end.y) * (start.y - end.y)) / (gap * gap);
        const q = { x: end.x + (start.x - end.x) * t, y: end.y + (start.y - end.y) * t };
        return t > -0.05 && t < 1.05 && dist(q, jamb.mid) <= wall.thickness;
      }).map(jamb => jamb.kind);
      if (!kinds.length) continue;
      const kind = kinds.includes("door") ? "door" : "window";
      if (!out.some(o => (dist(o.a, start) < 1 && dist(o.b, end) < 1) || (dist(o.a, end) < 1 && dist(o.b, start) < 1))) out.push({ a: end, b: start, kind });
    }
  }
  return out;
}

function buildGraph(walls: Wall[], attachments: { wall: Wall; along: number }[], bridges: Opening[] = []): Graph {
  const graph: Graph = { walls, nodes: [], edges: new Map(), key: new Map() };
  const joins: [Point, Point][] = [];
  for (const wall of walls) {
    for (const end of [wall.a, wall.b]) {
      for (const other of walls) {
        if (other === wall) continue;
        const { along, across } = projectOnWall(other, end);
        const reach = Math.max(wall.thickness, other.thickness);
        if (across <= reach && along >= -reach && along <= other.length + reach) {
          const s = Math.max(0, Math.min(other.length, along));
          other.stations.push(s);
          joins.push([end, atStation(other, s)]);
        }
      }
    }
  }
  for (let i = 0; i < walls.length; i++) for (let j = i + 1; j < walls.length; j++) {
    const p = walls[i], q = walls[j];
    const denom = p.ux * q.uy - p.uy * q.ux;
    if (Math.abs(denom) < 1e-9) continue;
    const dx = q.a.x - p.a.x, dy = q.a.y - p.a.y;
    const t = (dx * q.uy - dy * q.ux) / denom, u = (dx * p.uy - dy * p.ux) / denom;
    if (t > 1 && t < p.length - 1 && u > 1 && u < q.length - 1) { p.stations.push(t); q.stations.push(u); }
  }
  for (const item of attachments) item.wall.stations.push(item.along);
  for (const wall of walls) {
    const stations = [...new Set(wall.stations.map(s => Math.round(s * 10) / 10))].sort((x, y) => x - y);
    for (let i = 1; i < stations.length; i++) {
      addEdge(graph, node(graph, atStation(wall, stations[i - 1])), node(graph, atStation(wall, stations[i])), stations[i] - stations[i - 1]);
    }
  }
  for (const [a, b] of joins) addEdge(graph, node(graph, a), node(graph, b), dist(a, b));
  for (const bridge of bridges) addEdge(graph, node(graph, bridge.a), node(graph, bridge.b), dist(bridge.a, bridge.b) + (bridge.penalty ?? 0));
  return graph;
}

function shortestPath(graph: Graph, from: number, to: number): number[] | null {
  const n = graph.nodes.length;
  const best = new Array<number>(n).fill(Infinity), prev = new Array<number>(n).fill(-1), done = new Array<boolean>(n).fill(false);
  best[from] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && best[i] < Infinity && (u < 0 || best[i] < best[u])) u = i;
    if (u < 0) return null;
    if (u === to) break;
    done[u] = true;
    for (const edge of graph.edges.get(u) ?? []) {
      const d = best[u] + edge.w;
      if (d < best[edge.to] - 1e-9) { best[edge.to] = d; prev[edge.to] = u; }
    }
  }
  const path: number[] = [];
  for (let v = to; v !== -1; v = prev[v]) path.push(v);
  return path.reverse();
}

/** Removes repeated and collinear points so the run has only its real bends. */
function simplify(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    if (out.length && dist(out[out.length - 1], p) < 0.5) continue;
    out.push(p);
    while (out.length >= 3) {
      const [a, b, c] = out.slice(-3);
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (Math.abs(cross) > 1e-3 * dist(a, b) * dist(b, c) + 1e-6) break;
      out.splice(out.length - 2, 1);
    }
  }
  return out;
}

type Router = (from: Point, to: Point) => { points: Point[]; free: boolean };

function makeRouter(shapes: MepShape[], ends: Point[], level: RouteLevel = "ceiling"): Router {
  const walls = readWalls(shapes);
  // Low pipes may also pass in the floor under a door, but only when that saves more than going round.
  const bridges = openingsOf(shapes, walls).map(opening => ({ ...opening, penalty: level === "low" && opening.kind === "door" ? DOOR_CROSSING_PENALTY : 0 }));
  const attached = new Map<string, { wall: Wall; along: number } | null>();
  const keyOf = (p: Point) => p.x + ":" + p.y;
  for (const p of ends) attached.set(keyOf(p), attach(walls, p));
  const graph = buildGraph(walls, [...attached.values()].filter((item): item is { wall: Wall; along: number } => Boolean(item)), bridges);
  const direct = (a: Point, b: Point) => ({ points: simplify([a, pt(b.x, a.y), b]), free: true });
  return (from, to) => {
    const sa = attached.get(keyOf(from)), sb = attached.get(keyOf(to));
    if (!sa || !sb) return direct(from, to);
    const pa = atStation(sa.wall, sa.along), pb = atStation(sb.wall, sb.along);
    const path = shortestPath(graph, node(graph, pa), node(graph, pb));
    if (!path) return direct(from, to);
    return { points: simplify([from, ...path.map(i => graph.nodes[i]), to]), free: false };
  };
}

// ---------- Routing ----------

export type RunSystem = "light" | "power" | "cold" | "hot" | "drain" | "heat" | "heatwall" | "heatlead";
const RUN_SYSTEMS: RunSystem[] = ["light", "power", "cold", "hot", "drain", "heat", "heatwall", "heatlead"];
/**
 * heat: a floor-heating loop (polyline in the floor; area/perim of the heated zone).
 * heatwall: a wall-heating panel (2-point line on the wall face; h0/h1 heights and sp pipe spacing).
 * heatlead: flow + return pair between the manifold (or boiler) and a loop; counted twice in quantities.
 */
export type RunInfo = { system: RunSystem; circuit: string; size: number; amps?: number; vertical: number; free: boolean; area?: number; perim?: number; h0?: number; h1?: number; sp?: number };

export function encodeRun(info: RunInfo): string {
  const extra = (["area", "perim", "h0", "h1", "sp"] as const).filter(key => info[key] !== undefined).map(key => key + "=" + Math.round(info[key]! * 100) / 100);
  return ["mep-run", "sys=" + info.system, "circuit=" + info.circuit, "size=" + info.size, ...(info.amps ? ["amps=" + info.amps] : []), "vert=" + Math.round(info.vertical), "free=" + (info.free ? 1 : 0), ...extra].join("|");
}

export function decodeRun(text: string | undefined): RunInfo | null {
  if (!text?.startsWith("mep-run|")) return null;
  const fields = Object.fromEntries(text.split("|").slice(1).map(part => part.split("=") as [string, string]));
  const system = fields.sys as RunInfo["system"];
  if (!RUN_SYSTEMS.includes(system)) return null;
  const num = (key: string) => fields[key] !== undefined && Number.isFinite(Number(fields[key])) ? Number(fields[key]) : undefined;
  return { system, circuit: fields.circuit ?? "", size: Number(fields.size) || 0, amps: num("amps"), vertical: Number(fields.vert) || 0, free: fields.free === "1", area: num("area"), perim: num("perim"), h0: num("h0"), h1: num("h1"), sp: num("sp") };
}

const SYSTEM_LAYER: Record<RunSystem, string> = { light: MEP_LAYERS.light, power: MEP_LAYERS.power, cold: MEP_LAYERS.cold, hot: MEP_LAYERS.hot, drain: MEP_LAYERS.drain, heat: MEP_LAYERS.heatFloor, heatwall: MEP_LAYERS.heatWall, heatlead: MEP_LAYERS.heatLead };

/** Orders points by repeatedly taking the nearest one, starting from `start` (a daisy chain). */
function chain<T extends { at: Point }>(start: Point, items: T[]): T[] {
  const left = [...items], out: T[] = [];
  let here = start;
  while (left.length) {
    let bi = 0;
    for (let i = 1; i < left.length; i++) if (dist(here, left[i].at) < dist(here, left[bi].at)) bi = i;
    const next = left.splice(bi, 1)[0];
    out.push(next); here = next.at;
  }
  return out;
}

export type RouteResult = { add: MepShape[]; removeIds: number[]; warnings: string[]; circuits: number };

function existingRunIds(shapes: MepShape[], systems: RunInfo["system"][]): number[] {
  return shapes.filter(shape => { const info = decodeRun(shape.text); return info && systems.includes(info.system); }).map(shape => shape.id);
}

/**
 * Electrical: lighting circuits (lights + switches, 1.5 mm², 10 A), socket circuits (2.5 mm², 16 A) and one
 * dedicated circuit per heavy appliance, each daisy-chained from the panel along the walls at ceiling height.
 */
export function routeElectrical(shapes: MepShape[], nextId: () => number): RouteResult {
  const items = mepItems(shapes);
  const warnings: string[] = [];
  const removeIds = existingRunIds(shapes, ["light", "power"]);
  const panel = items.find(item => item.kind === "panel");
  const loads = items.filter(item => MEP_KINDS[item.kind].electric);
  if (!panel) return { add: [], removeIds: [], warnings: ["ضع «لوحة كهرباء» أولاً."], circuits: 0 };
  if (!loads.length) return { add: [], removeIds, warnings: ["لا توجد نقاط كهرباء (لمبات، مفاتيح، فيش أو أجهزة)."], circuits: 0 };
  const route = makeRouter(shapes, [panel.at, ...loads.map(item => item.at)]);
  const circuits: { name: string; system: "light" | "power"; size: number; amps: number; members: MepItem[] }[] = [];
  const groups = (list: MepItem[], per: number) => { const sorted = chain(panel.at, list); const out: MepItem[][] = []; for (let i = 0; i < sorted.length; i += per) out.push(sorted.slice(i, i + per)); return out; };
  groups(loads.filter(item => MEP_KINDS[item.kind].electric!.circuit === "lighting"), LIGHTING_PER_CIRCUIT)
    .forEach((members, i) => circuits.push({ name: "L" + (i + 1), system: "light", size: 1.5, amps: 10, members }));
  groups(loads.filter(item => MEP_KINDS[item.kind].electric!.circuit === "sockets"), SOCKETS_PER_CIRCUIT)
    .forEach((members, i) => circuits.push({ name: "S" + (i + 1), system: "power", size: 2.5, amps: 16, members }));
  loads.filter(item => MEP_KINDS[item.kind].electric!.circuit === "dedicated").forEach((item, i) => {
    const e = MEP_KINDS[item.kind].electric!;
    circuits.push({ name: "D" + (i + 1), system: "power", size: e.cable ?? 2.5, amps: e.amps ?? 16, members: [item] });
  });
  const add: MepShape[] = [];
  let free = 0;
  for (const circuit of circuits) {
    let from: Point = panel.at, fromHeight = PANEL_HEIGHT;
    for (const member of circuit.members) {
      const height = MEP_KINDS[member.kind].electric!.height;
      const run = route(from, member.at);
      if (run.free) free++;
      const vertical = Math.abs(ROUTE_HEIGHT.electrical - fromHeight) + Math.abs(ROUTE_HEIGHT.electrical - height);
      add.push({ id: nextId(), type: "pen", layer: SYSTEM_LAYER[circuit.system], points: run.points.length >= 2 ? run.points : [from, member.at], text: encodeRun({ system: circuit.system, circuit: circuit.name, size: circuit.size, amps: circuit.amps, vertical, free: run.free }) });
      from = member.at; fromHeight = height;
    }
  }
  if (free) warnings.push(`${free} وصلة لم تجد جداراً قريباً فمُدّت مباشرة عبر الأرضية أو السقف.`);
  return { add, removeIds, warnings, circuits: circuits.length };
}

/** Water: cold from the inlet, hot from the water heater (or the inlet), drains to the main drain outlet. */
export function routePlumbing(shapes: MepShape[], nextId: () => number): RouteResult {
  const items = mepItems(shapes);
  const warnings: string[] = [];
  const removeIds = existingRunIds(shapes, ["cold", "hot", "drain"]);
  const inlet = items.find(item => item.kind === "inlet");
  const drainOut = items.find(item => item.kind === "drainOut");
  const heater = items.find(item => item.kind === "heater");
  const users = items.filter(item => MEP_KINDS[item.kind].plumbing);
  if (!users.length) return { add: [], removeIds, warnings: ["لا توجد أجهزة تحتاج مي (مجلى، غسالة، جلاية، تواليت، دوش، سخان)."], circuits: 0 };
  if (!inlet) warnings.push("ضع «مدخل المي» لتمديد المي الباردة والسخنة.");
  if (!drainOut && users.some(item => MEP_KINDS[item.kind].plumbing!.drain !== undefined)) warnings.push("ضع «مصرف رئيسي» لتمديد الصرف.");
  const ends = [inlet, drainOut, heater, ...users].filter((item): item is MepItem => Boolean(item)).map(item => item.at);
  const route = makeRouter(shapes, ends, "low");
  const add: MepShape[] = [];
  let free = 0;
  const push = (system: "cold" | "hot" | "drain", circuit: string, size: number, from: Point, to: Point, vertical: number) => {
    const run = route(from, to);
    if (run.free) free++;
    add.push({ id: nextId(), type: "pen", layer: SYSTEM_LAYER[system], points: run.points.length >= 2 ? run.points : [from, to], text: encodeRun({ system, circuit, size, vertical, free: run.free }) });
  };
  if (inlet) {
    const cold = chain(inlet.at, users.filter(item => MEP_KINDS[item.kind].plumbing!.cold !== undefined));
    let from = inlet.at, fromHeight = INLET_HEIGHT;
    cold.forEach((item, i) => {
      const h = MEP_KINDS[item.kind].plumbing!.cold!;
      push("cold", "C1", i === 0 ? 25 : 20, from, item.at, Math.abs(ROUTE_HEIGHT.supply - fromHeight) + Math.abs(ROUTE_HEIGHT.supply - h));
      from = item.at; fromHeight = h;
    });
    const hotUsers = users.filter(item => MEP_KINDS[item.kind].plumbing!.hot !== undefined);
    if (hotUsers.length) {
      const source = heater ?? inlet;
      if (!heater) warnings.push("لا يوجد «سخان مي»: الخط الساخن مُدّ من مدخل المي.");
      let hf = source.at, hh = heater ? HEATER_OUT_HEIGHT : INLET_HEIGHT;
      for (const item of chain(source.at, hotUsers)) {
        const h = MEP_KINDS[item.kind].plumbing!.hot!;
        push("hot", "H1", 20, hf, item.at, Math.abs(ROUTE_HEIGHT.supply - hh) + Math.abs(ROUTE_HEIGHT.supply - h));
        hf = item.at; hh = h;
      }
    }
  }
  if (drainOut) {
    users.filter(item => MEP_KINDS[item.kind].plumbing!.drain !== undefined).forEach((item, i) => {
      const p = MEP_KINDS[item.kind].plumbing!;
      push("drain", "W" + (i + 1), p.drainSize ?? 50, item.at, drainOut.at, p.drain ?? 0);
    });
  }
  if (free) warnings.push(`${free} خط لم يجد جداراً قريباً فمُدّ مباشرة عبر الأرضية.`);
  return { add, removeIds, warnings, circuits: add.length };
}

// ---------- Heating ----------

export const HEATING = { spacing: 150, margin: 100, maxLoop: 100000, pipe: 16, floorHeight: 40, manifoldHeight: 600, wallFrom: 300, wallTo: 1800, wattsFloor: 80, wattsWall: 100 } as const;

/** Inner rectangle of the room around a point: the nearest wall face in each direction (axis-aligned rooms). */
export function roomRectAt(shapes: MepShape[], p: Point): { x1: number; y1: number; x2: number; y2: number } | null {
  const walls = shapes.map(shape => wallAxis(shape) ? shape.points : null).filter((points): points is Point[] => Boolean(points));
  const hitFrom = (o: Point, dx: number, dy: number) => {
    let best = Infinity;
    for (const poly of walls) for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const ex = b.x - a.x, ey = b.y - a.y, denom = dx * ey - dy * ex;
      if (Math.abs(denom) < 1e-9) continue;
      const t = ((a.x - o.x) * ey - (a.y - o.y) * ex) / denom, u = ((a.x - o.x) * dy - (a.y - o.y) * dx) / denom;
      if (t > 1e-6 && u >= -1e-9 && u <= 1 + 1e-9) best = Math.min(best, t);
    }
    return best;
  };
  // Several parallel rays, so a door or window gap in a wall does not let the ray escape.
  const along = (dx: number, dy: number) => {
    let best = Infinity;
    for (const offset of [0, -300, 300, -700, 700, -1200, 1200, -2000, 2000]) {
      const origin = { x: p.x + (dy !== 0 ? offset : 0), y: p.y + (dx !== 0 ? offset : 0) };
      const d = hitFrom(origin, dx, dy);
      if (Number.isFinite(d)) { best = Math.min(best, d); if (offset === 0) break; }
    }
    return best;
  };
  const right = along(1, 0), left = along(-1, 0), down = along(0, 1), up = along(0, -1);
  if (![right, left, down, up].every(Number.isFinite)) return null;
  const rect = { x1: p.x - left, x2: p.x + right, y1: p.y - up, y2: p.y + down };
  if (rect.x2 - rect.x1 < 400 || rect.y2 - rect.y1 < 400 || rect.x2 - rect.x1 > 30000 || rect.y2 - rect.y1 > 30000) return null;
  return rect;
}

/**
 * Floor heating for the room around `at`: serpentine loops (16 mm PEX) at `spacing`, kept `margin` from the walls,
 * split into loops of at most 100 m. Both ends of every loop sit on the side nearest the manifold.
 */
export function floorHeatingAt(shapes: MepShape[], at: Point, nextId: () => number, spacing: number = HEATING.spacing): { add: MepShape[]; loops: number; length: number } {
  if (!(spacing >= 100 && spacing <= 300)) throw new CadModifyError("مسافة الأنابيب يجب أن تكون بين 100 و300 mm.");
  const rect = roomRectAt(shapes, at);
  if (!rect) throw new CadModifyError("انقر داخل غرفة محاطة بجدران.");
  const m = HEATING.margin;
  const zone = { x1: rect.x1 + m, x2: rect.x2 - m, y1: rect.y1 + m, y2: rect.y2 - m };
  // No heating under fixed kitchen units and appliances: where they line most of a wall, keep the loops in front of them.
  const footprints = shapes.map(footprintOf).filter((outline): outline is Point[] => Boolean(outline));
  for (const side of ["x1", "x2", "y1", "y2"] as const) {
    const vertical = side === "x1" || side === "x2";
    const face = rect[side];
    let covered = 0, depth = 0;
    for (const outline of footprints) {
      const xs = outline.map(p => p.x), ys = outline.map(p => p.y);
      const near = vertical ? Math.min(...xs.map(x => Math.abs(x - face))) : Math.min(...ys.map(y => Math.abs(y - face)));
      if (near > 60) continue;
      const lo = vertical ? Math.max(Math.min(...ys), rect.y1) : Math.max(Math.min(...xs), rect.x1);
      const hi = vertical ? Math.min(Math.max(...ys), rect.y2) : Math.min(Math.max(...xs), rect.x2);
      if (hi <= lo) continue;
      covered += hi - lo;
      depth = Math.max(depth, vertical ? Math.max(...xs) - Math.min(...xs) : Math.max(...ys) - Math.min(...ys));
    }
    const length = vertical ? rect.y2 - rect.y1 : rect.x2 - rect.x1;
    if (covered > 0.4 * length) zone[side] = side === "x1" || side === "y1" ? rect[side] + depth + m : rect[side] - depth - m;
  }
  if (zone.x2 - zone.x1 < 300 || zone.y2 - zone.y1 < 300) throw new CadModifyError("لا يوجد مكان كافٍ للتدفئة الأرضية بعد الأجهزة والخزائن.");
  const manifold = mepItems(shapes).find(item => item.kind === "manifold");
  // Passes run along the longer side; the start edge is the short side nearest the manifold.
  const horizontal = zone.x2 - zone.x1 >= zone.y2 - zone.y1;
  const runLength = horizontal ? zone.x2 - zone.x1 : zone.y2 - zone.y1;
  const across = horizontal ? zone.y2 - zone.y1 : zone.x2 - zone.x1;
  const startAtMin = manifold ? (horizontal ? Math.abs(manifold.at.x - zone.x1) <= Math.abs(manifold.at.x - zone.x2) : Math.abs(manifold.at.y - zone.y1) <= Math.abs(manifold.at.y - zone.y2)) : true;
  let passes = Math.floor(across / spacing) + 1;
  if (passes % 2) passes--; // even: the loop comes back to its start side
  if (passes < 2) throw new CadModifyError("الغرفة أصغر من أن تُمدّ فيها حلقة تدفئة.");
  const total = passes * runLength + (passes - 1) * spacing;
  const loops = Math.min(Math.ceil(total / HEATING.maxLoop), passes / 2);
  const area = (rect.x2 - rect.x1) * (rect.y2 - rect.y1) / 1e6, perim = 2 * ((rect.x2 - rect.x1) + (rect.y2 - rect.y1)) / 1000;
  const used = new Set(shapes.map(shape => decodeRun(shape.text)).filter((info): info is RunInfo => Boolean(info && info.system === "heat")).map(info => info.circuit));
  let n = 1;
  const nextName = () => { while (used.has("F" + n)) n++; used.add("F" + n); return "F" + n; };
  const add: MepShape[] = [];
  let length = 0;
  const per = Math.floor(passes / loops / 2) * 2;
  for (let k = 0; k < loops; k++) {
    const first = k * per, count = k === loops - 1 ? passes - first : per;
    const points: Point[] = [];
    for (let i = 0; i < count; i++) {
      const c = (horizontal ? zone.y1 : zone.x1) + (first + i) * spacing;
      const lo = horizontal ? zone.x1 : zone.y1, hi = horizontal ? zone.x2 : zone.y2;
      const [s0, s1] = (i % 2 === 0) === startAtMin ? [lo, hi] : [hi, lo];
      points.push(horizontal ? pt(s0, c) : pt(c, s0), horizontal ? pt(s1, c) : pt(c, s1));
    }
    const loopLength = polylineLength(points);
    length += loopLength;
    const share = count / passes;
    add.push({ id: nextId(), type: "pen", layer: MEP_LAYERS.heatFloor, points, text: encodeRun({ system: "heat", circuit: nextName(), size: HEATING.pipe, vertical: 0, free: false, area: area * share, perim: perim * share }) });
  }
  return { add, loops, length };
}

/** Wall heating on the face of the wall at `at`, from `from` to `to` mm above the floor. */
export function wallHeatingAt(shapes: MepShape[], at: Point, nextId: () => number, from: number = HEATING.wallFrom, to: number = HEATING.wallTo, spacing: number = HEATING.spacing): MepShape[] {
  if (!(from >= 0 && to <= 2700 && to - from >= 300)) throw new CadModifyError("ارتفاع التدفئة الجدارية غير صالح (من 0 إلى 2700 mm وبفرق 300 على الأقل).");
  if (!(spacing >= 75 && spacing <= 300)) throw new CadModifyError("مسافة الأنابيب يجب أن تكون بين 75 و300 mm.");
  let best: { axis: NonNullable<ReturnType<typeof wallAxis>>; across: number } | null = null;
  for (const shape of shapes) {
    const axis = wallAxis(shape);
    if (!axis) continue;
    const along = (at.x - axis.a.x) * axis.ux + (at.y - axis.a.y) * axis.uy;
    const across = (at.x - axis.a.x) * -axis.uy + (at.y - axis.a.y) * axis.ux;
    if (along < 0 || along > axis.length || Math.abs(across) > axis.thickness / 2 + 500) continue;
    if (!best || Math.abs(across) < Math.abs(best.across)) best = { axis, across };
  }
  if (!best) throw new CadModifyError("انقر على جدار أو بجانبه.");
  const { axis, across } = best;
  const side = across >= 0 ? 1 : -1;
  const n = { x: -axis.uy * side, y: axis.ux * side };
  const face = axis.thickness / 2 + 15;
  const inset = Math.min(150, axis.length / 4);
  const a = pt(axis.a.x + axis.ux * inset + n.x * face, axis.a.y + axis.uy * inset + n.y * face);
  const b = pt(axis.b.x - axis.ux * inset + n.x * face, axis.b.y - axis.uy * inset + n.y * face);
  const used = shapes.filter(shape => decodeRun(shape.text)?.system === "heatwall").length;
  const run: MepShape = { id: nextId(), type: "pen", layer: MEP_LAYERS.heatWall, points: [a, b], text: encodeRun({ system: "heatwall", circuit: "W" + (used + 1), size: HEATING.pipe, vertical: 0, free: false, h0: from, h1: to, sp: spacing }) };
  // Plan hatch showing the heated strip on the wall face.
  const zig: Point[] = [];
  const len = dist(a, b), step = 120;
  for (let d = 0, i = 0; d <= len; d += step, i++) { const o = i % 2 ? 70 : 10; zig.push(pt(a.x + axis.ux * d + n.x * o, a.y + axis.uy * d + n.y * o)); }
  return [run, ...(zig.length >= 2 ? [{ id: nextId(), type: "pen" as const, layer: MEP_LAYERS.heatWall, points: zig }] : [])];
}

/** Total pipe in one wall-heating panel: horizontal passes plus the rises between them. */
export function wallLoopLength(info: RunInfo, faceLength: number): number {
  const passes = Math.floor(((info.h1 ?? HEATING.wallTo) - (info.h0 ?? HEATING.wallFrom)) / (info.sp ?? HEATING.spacing)) + 1;
  return passes * faceLength + ((info.h1 ?? HEATING.wallTo) - (info.h0 ?? HEATING.wallFrom));
}

/** Flow and return leads from the manifold to every floor loop, wall panel and towel radiator, and from the boiler to the manifold. */
export function routeHeating(shapes: MepShape[], nextId: () => number): RouteResult {
  const removeIds = existingRunIds(shapes, ["heatlead"]);
  const items = mepItems(shapes);
  const manifold = items.find(item => item.kind === "manifold");
  const loops = shapes.map(shape => ({ shape, info: decodeRun(shape.text) })).filter(({ info }) => info && (info.system === "heat" || info.system === "heatwall"));
  const rails = items.filter(item => item.kind === "towelRail");
  if (!loops.length && !rails.length) return { add: [], removeIds, warnings: ["لا توجد تدفئة: أضف «تدفئة أرضية» أو «تدفئة جدارية» أو «مشعاع حمام»."], circuits: 0 };
  if (!manifold) return { add: [], removeIds: [], warnings: ["ضع «موزع تدفئة» أولاً."], circuits: 0 };
  const boiler = items.find(item => item.kind === "boiler");
  const targets = [...loops.map(({ shape, info }) => ({ at: shape.points[0], name: info!.circuit, height: info!.system === "heat" ? HEATING.floorHeight : info!.h0 ?? HEATING.wallFrom })),
    ...rails.map((item, i) => ({ at: item.at, name: "T" + (i + 1), height: 400 }))];
  const route = makeRouter(shapes, [manifold.at, ...targets.map(t => t.at), ...(boiler ? [boiler.at] : [])], "ceiling");
  const add: MepShape[] = [];
  let free = 0;
  for (const target of targets) {
    const run = route(manifold.at, target.at);
    if (run.free) free++;
    add.push({ id: nextId(), type: "pen", layer: MEP_LAYERS.heatLead, points: run.points.length >= 2 ? run.points : [manifold.at, target.at], text: encodeRun({ system: "heatlead", circuit: target.name, size: HEATING.pipe, vertical: Math.abs(HEATING.manifoldHeight - HEATING.floorHeight) + Math.abs(target.height - HEATING.floorHeight), free: run.free }) });
  }
  const warnings: string[] = [];
  if (boiler) {
    const run = route(boiler.at, manifold.at);
    add.push({ id: nextId(), type: "pen", layer: MEP_LAYERS.heatLead, points: run.points.length >= 2 ? run.points : [boiler.at, manifold.at], text: encodeRun({ system: "heatlead", circuit: "P", size: 20, vertical: Math.abs(1300 - HEATING.floorHeight) + Math.abs(HEATING.manifoldHeight - HEATING.floorHeight), free: run.free }) });
  } else warnings.push("لا يوجد «كومبي»: لم يُمدّ الخط الرئيسي إلى الموزع.");
  if (free) warnings.push(`${free} خط تدفئة لم يجد جداراً قريباً فمُدّ مباشرة عبر الأرضية.`);
  for (const { info } of loops) if (info!.system === "heat" && info!.area !== undefined && info!.area > 40) warnings.push(`الحلقة ${info!.circuit} كبيرة؛ يفضّل تقسيم الغرفة.`);
  return { add, removeIds, warnings, circuits: targets.length };
}

// ---------- Quantities ----------

export type BoqLine = { key: string; group: "كهرباء" | "مي" | "صرف" | "تدفئة" | "أجهزة"; item: string; unit: "m" | "pcs" | "m2" | "W"; quantity: number };
export type MepSummary = { lines: BoqLine[]; circuits: { name: string; system: string; size: number; amps?: number; length: number }[]; freeRuns: number };

const WASTE = 1.1;

function polylineLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1], points[i]);
  return total;
}

/** Bill of quantities from the routed runs and the placed points (lengths include vertical drops and 10% waste). */
export function mepSummary(shapes: MepShape[]): MepSummary {
  const lengths = new Map<string, number>(), counts = new Map<string, number>();
  const circuits = new Map<string, { name: string; system: string; size: number; amps?: number; length: number }>();
  const addLen = (key: string, mm: number) => lengths.set(key, (lengths.get(key) ?? 0) + mm);
  const addCount = (key: string, n = 1) => counts.set(key, (counts.get(key) ?? 0) + n);
  let freeRuns = 0;
  for (const shape of shapes) {
    const info = decodeRun(shape.text);
    if (!info) continue;
    if (info.free) freeRuns++;
    const flat = info.system === "heatwall" ? wallLoopLength(info, polylineLength(shape.points)) : polylineLength(shape.points);
    // heat leads are a flow and a return pipe side by side
    const length = (flat + info.vertical) * (info.system === "heatlead" ? 2 : 1);
    const bends = Math.max(0, shape.points.length - 2) + (info.vertical > 0 ? 2 : 0);
    const id = info.system + ":" + info.circuit;
    const circuit = circuits.get(id) ?? { name: info.circuit, system: info.system, size: info.size, amps: info.amps, length: 0 };
    circuit.length += length; circuits.set(id, circuit);
    if (info.system === "heat" || info.system === "heatwall" || info.system === "heatlead") {
      addLen("pex-" + info.size, length);
      if (info.system !== "heatlead") addCount("heat-loop");
      if (info.system === "heat") { addLen("heat-area", (info.area ?? 0) * 1e6); addLen("heat-perim", (info.perim ?? 0) * 1000); }
      if (info.system === "heatwall") addLen("heatwall-area", polylineLength(shape.points) * ((info.h1 ?? HEATING.wallTo) - (info.h0 ?? HEATING.wallFrom)));
    } else if (info.system === "light" || info.system === "power") {
      addLen("cable-" + info.size, length); addLen("conduit", length);
    } else if (info.system === "drain") {
      addLen("drain-" + info.size, length); addCount("drain-elbow-" + info.size, bends);
    } else {
      addLen("ppr-" + info.size, length); addCount("ppr-elbow", bends);
    }
  }
  const items = mepItems(shapes);
  for (const item of items) addCount("kind-" + item.kind);
  const lines: BoqLine[] = [];
  const m = (mm: number) => Math.round(mm * WASTE / 100) / 10;
  for (const size of [1.5, 2.5, 4, 6]) { const v = lengths.get("cable-" + size); if (v) lines.push({ key: "cable-" + size, group: "كهرباء", item: `كابل 3×${size} mm²`, unit: "m", quantity: m(v) }); }
  if (lengths.get("conduit")) lines.push({ key: "conduit", group: "كهرباء", item: "خرطوم كهرباء (كوندويت) 20 mm", unit: "m", quantity: m(lengths.get("conduit")!) });
  const circuitList = [...circuits.values()];
  const electrical = circuitList.filter(c => c.system === "light" || c.system === "power");
  for (const amps of [10, 16, 20, 25, 32]) { const n = electrical.filter(c => c.amps === amps).length; if (n) lines.push({ key: "breaker-" + amps, group: "كهرباء", item: `قاطع ${amps} A`, unit: "pcs", quantity: n }); }
  if (electrical.length) {
    lines.push({ key: "rcd", group: "كهرباء", item: "قاطع تفاضلي (RCD) 40 A / 30 mA", unit: "pcs", quantity: 1 });
    lines.push({ key: "panel-box", group: "كهرباء", item: `علبة لوحة ${electrical.length + 2} خط`, unit: "pcs", quantity: 1 });
  }
  const pointLines: [MepKind, string][] = [["socket", "فيش (بريز)"], ["switch", "مفتاح إنارة"], ["light", "نقطة إنارة (لمبة)"]];
  for (const [kind, label] of pointLines) { const n = counts.get("kind-" + kind); if (n) lines.push({ key: "pt-" + kind, group: "كهرباء", item: label, unit: "pcs", quantity: n }); }
  const appliancesWithSocket = items.filter(item => item.kind !== "socket" && item.kind !== "light" && item.kind !== "switch" && MEP_KINDS[item.kind].electric).length;
  if (appliancesWithSocket) lines.push({ key: "pt-appliance", group: "كهرباء", item: "فيش أجهزة", unit: "pcs", quantity: appliancesWithSocket });
  const boxes = items.filter(item => MEP_KINDS[item.kind].electric).length;
  if (boxes) lines.push({ key: "boxes", group: "كهرباء", item: "علبة تمديد (علبة حيط)", unit: "pcs", quantity: boxes });
  for (const size of [25, 20]) { const v = lengths.get("ppr-" + size); if (v) lines.push({ key: "ppr-" + size, group: "مي", item: `ماسورة PPR ${size} mm`, unit: "m", quantity: m(v) }); }
  if (counts.get("ppr-elbow")) lines.push({ key: "ppr-elbow", group: "مي", item: "كوع PPR", unit: "pcs", quantity: counts.get("ppr-elbow")! });
  const coldUsers = items.filter(item => MEP_KINDS[item.kind].plumbing?.cold !== undefined).length;
  const hotUsers = items.filter(item => MEP_KINDS[item.kind].plumbing?.hot !== undefined).length;
  const supplied = (lengths.get("ppr-25") ?? 0) + (lengths.get("ppr-20") ?? 0) > 0;
  if (supplied) {
    const tees = Math.max(0, coldUsers - 1) + Math.max(0, hotUsers - 1);
    if (tees) lines.push({ key: "ppr-tee", group: "مي", item: "تي PPR", unit: "pcs", quantity: tees });
    lines.push({ key: "valve", group: "مي", item: "محبس زاوية", unit: "pcs", quantity: coldUsers + hotUsers });
    lines.push({ key: "main-valve", group: "مي", item: "محبس رئيسي", unit: "pcs", quantity: 1 });
  }
  for (const size of [50, 100]) { const v = lengths.get("drain-" + size); if (v) lines.push({ key: "drain-" + size, group: "صرف", item: `ماسورة صرف PVC ${size} mm`, unit: "m", quantity: m(v) }); }
  for (const size of [50, 100]) { const n = counts.get("drain-elbow-" + size); if (n) lines.push({ key: "drain-elbow-" + size, group: "صرف", item: `كوع صرف ${size} mm`, unit: "pcs", quantity: n }); }
  for (const size of [16, 20]) { const v = lengths.get("pex-" + size); if (v) lines.push({ key: "pex-" + size, group: "تدفئة", item: `أنبوب تدفئة PEX-AL-PEX ${size} mm`, unit: "m", quantity: m(v) }); }
  const heatLoops = (counts.get("heat-loop") ?? 0) + (counts.get("kind-towelRail") ?? 0);
  if (heatLoops) lines.push({ key: "manifold-outlets", group: "تدفئة", item: `موزع تدفئة ${heatLoops} مخرج مع محابس`, unit: "pcs", quantity: Math.max(1, counts.get("kind-manifold") ?? 1) });
  const floorArea = (lengths.get("heat-area") ?? 0) / 1e6, wallArea = (lengths.get("heatwall-area") ?? 0) / 1e6;
  if (floorArea) {
    lines.push({ key: "heat-board", group: "تدفئة", item: "عازل حراري للأرضية (ألواح)", unit: "m2", quantity: Math.round(floorArea * WASTE * 10) / 10 });
    lines.push({ key: "heat-edge", group: "تدفئة", item: "شريط عازل حواف", unit: "m", quantity: m(lengths.get("heat-perim") ?? 0) });
    lines.push({ key: "heat-clips", group: "تدفئة", item: "مرابط أنابيب (تقريبي 2 لكل متر)", unit: "pcs", quantity: Math.ceil(2 * (lengths.get("pex-16") ?? 0) / 1000) });
  }
  if (floorArea || wallArea) lines.push({ key: "heat-watts", group: "تدفئة", item: `قدرة تدفئة تقديرية (${HEATING.wattsFloor} W/m² أرضي، ${HEATING.wattsWall} W/m² جداري)`, unit: "W", quantity: Math.round(floorArea * HEATING.wattsFloor + wallArea * HEATING.wattsWall) });
  for (const kind of MEP_APPLIANCE_KINDS) { const n = counts.get("kind-" + kind); if (n) lines.push({ key: "appl-" + kind, group: "أجهزة", item: MEP_KINDS[kind].label, unit: "pcs", quantity: n }); }
  return {
    lines,
    circuits: circuitList.map(c => ({ ...c, length: Math.round(c.length * WASTE / 100) / 10 })).sort((a, b) => a.system.localeCompare(b.system) || a.name.localeCompare(b.name, "en", { numeric: true })),
    freeRuns
  };
}

/** CSV bill of quantities with optional unit prices (UTF-8 BOM for spreadsheet apps). */
export function mepBoqCsv(summary: MepSummary, prices: Record<string, number> = {}): string {
  const cell = (value: string | number) => { const text = String(value); return /[",\n]/.test(text) ? "\"" + text.replace(/"/g, "\"\"") + "\"" : text; };
  let total = 0;
  const rows = summary.lines.map(line => {
    const price = prices[line.key] ?? 0, sum = Math.round(price * line.quantity * 100) / 100;
    total += sum;
    return [line.group, line.item, line.unit, line.quantity, price || "", sum || ""];
  });
  const lines: (string | number)[][] = [["Group", "Item", "Unit", "Quantity", "Unit price", "Total"], ...rows, ["", "", "", "", "Total", Math.round(total * 100) / 100], [], ["Circuit", "System", "Size", "A", "Length (m)"], ...summary.circuits.map(c => [c.name, c.system, c.size, c.amps ?? "", c.length])];
  return "\uFEFF" + lines.map(line => line.map(cell).join(",")).join("\r\n") + "\r\n";
}
