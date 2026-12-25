import type { CadPoint } from "./cad-text";

/** AutoCAD object snap modes (OSNAP). */
export const OSNAP_MODES = ["endpoint", "midpoint", "center", "quadrant", "intersection", "perpendicular", "tangent", "nearest"] as const;
export type CadOsnapMode = typeof OSNAP_MODES[number];
export const OSNAP_LABELS: Record<CadOsnapMode, string> = {
  endpoint: "نهاية", midpoint: "منتصف", center: "مركز", quadrant: "ربع الدائرة", intersection: "تقاطع", perpendicular: "عمودي", tangent: "مماس", nearest: "أقرب نقطة"
};
export const DEFAULT_OSNAP: CadOsnapMode[] = ["endpoint", "midpoint", "center", "quadrant", "intersection", "perpendicular"];

type Shape = { id: number; type: string; points: CadPoint[]; layer: string; text?: string };
type Seg = { a: CadPoint; b: CadPoint; id: number; i: number };
type Circ = { c: CadPoint; r: number; id: number };
/** Where on its object a snap point lies, so a dimension can stay attached to it (associative dimensions). */
export type CadSnapRef = { k: "end" | "mid" | "center" | "quad" | "near"; i: number; t?: number };
export type CadOsnapResult = { point: CadPoint; kind: CadOsnapMode; shapeId: number; distance: number; ref?: CadSnapRef };

const dist = (p: CadPoint, q: CadPoint) => Math.hypot(p.x - q.x, p.y - q.y);
/** Closest point of segment ab to p and its parameter t (0..1). */
function closestOnSegment(p: CadPoint, a: CadPoint, b: CadPoint): { point: CadPoint; t: number } {
  const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return { point: { x: a.x + dx * t, y: a.y + dy * t }, t };
}

/** Breaks drawing objects into straight segments and full circles. */
export function cadGeometry(shapes: Shape[]) {
  const segs: Seg[] = [], circles: Circ[] = [], ends: { p: CadPoint; id: number; i: number }[] = [], mids: { p: CadPoint; id: number; i: number }[] = [];
  for (const s of shapes) {
    if (s.points.length < 2 || s.type === "text") { if (s.type === "text" && s.points[0]) ends.push({ p: s.points[0], id: s.id, i: 0 }); continue; }
    if (s.type === "circle") { circles.push({ c: s.points[0], r: dist(s.points[0], s.points[s.points.length - 1]), id: s.id }); continue; }
    let pts = s.points;
    if (s.type === "rect") { const [a, b] = s.points; pts = [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }]; }
    const closed = s.type === "rect" || s.type === "poly";
    const n = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) segs.push({ a: pts[i], b: pts[(i + 1) % pts.length], id: s.id, i });
    if (s.type === "pen" || s.type === "arc") { ends.push({ p: pts[0], id: s.id, i: 0 }, { p: pts[pts.length - 1], id: s.id, i: pts.length - 1 }); if (s.type === "arc") mids.push({ p: pts[Math.floor(pts.length / 2)], id: s.id, i: -1 }); continue; }
    pts.forEach((p, i) => ends.push({ p, id: s.id, i }));
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; mids.push({ p: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, id: s.id, i }); }
  }
  return { segs, circles, ends, mids };
}

function segSeg(s: Seg, t: Seg): CadPoint | null {
  const d1x = s.b.x - s.a.x, d1y = s.b.y - s.a.y, d2x = t.b.x - t.a.x, d2y = t.b.y - t.a.y, den = d1x * d2y - d1y * d2x;
  if (Math.abs(den) < 1e-12) return null;
  const u = ((t.a.x - s.a.x) * d2y - (t.a.y - s.a.y) * d2x) / den, v = ((t.a.x - s.a.x) * d1y - (t.a.y - s.a.y) * d1x) / den;
  return u >= -1e-9 && u <= 1 + 1e-9 && v >= -1e-9 && v <= 1 + 1e-9 ? { x: s.a.x + d1x * u, y: s.a.y + d1y * u } : null;
}
function segCircle(s: Seg, c: Circ): CadPoint[] {
  const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, fx = s.a.x - c.c.x, fy = s.a.y - c.c.y;
  const A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - c.r * c.r, disc = B * B - 4 * A * C;
  if (!A || disc < 0) return [];
  const sq = Math.sqrt(disc);
  return [(-B - sq) / (2 * A), (-B + sq) / (2 * A)].filter(t => t >= -1e-9 && t <= 1 + 1e-9).map(t => ({ x: s.a.x + dx * t, y: s.a.y + dy * t }));
}
function circleCircle(a: Circ, b: Circ): CadPoint[] {
  const d = dist(a.c, b.c);
  if (!d || d > a.r + b.r || d < Math.abs(a.r - b.r)) return [];
  const l = (a.r * a.r - b.r * b.r + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a.r * a.r - l * l));
  const mx = a.c.x + (b.c.x - a.c.x) * l / d, my = a.c.y + (b.c.y - a.c.y) * l / d;
  return [{ x: mx + h * (b.c.y - a.c.y) / d, y: my - h * (b.c.x - a.c.x) / d }, { x: mx - h * (b.c.y - a.c.y) / d, y: my + h * (b.c.x - a.c.x) / d }];
}

/**
 * Object snap: the snap point nearest the cursor within `tolerance`, among the enabled modes.
 * `from` (the last picked point) enables perpendicular and tangent. "nearest" only wins when nothing else is in reach.
 */
export function findCadOsnap(shapes: Shape[], cursor: CadPoint, tolerance: number, options: { modes?: readonly CadOsnapMode[]; hiddenLayers?: string[]; from?: CadPoint | null } = {}): CadOsnapResult | null {
  if (![cursor.x, cursor.y, tolerance].every(Number.isFinite) || tolerance <= 0) return null;
  const modes = new Set(options.modes ?? DEFAULT_OSNAP), hidden = options.hiddenLayers ?? [];
  const geo = cadGeometry(shapes.filter(s => !hidden.includes(s.layer)));
  let best: CadOsnapResult | null = null, near: CadOsnapResult | null = null;
  const consider = (point: CadPoint, kind: CadOsnapMode, shapeId: number, ref?: CadSnapRef) => {
    const d = dist(point, cursor);
    if (d > tolerance) return;
    if (kind === "nearest") { if (!near || d < near.distance) near = { point, kind, shapeId, distance: d, ...(ref ? { ref } : {}) }; return; }
    if (!best || d < best.distance - 1e-9) best = { point, kind, shapeId, distance: d, ...(ref ? { ref } : {}) };
  };
  if (modes.has("endpoint")) for (const e of geo.ends) consider(e.p, "endpoint", e.id, { k: "end", i: e.i });
  if (modes.has("midpoint")) for (const m of geo.mids) consider(m.p, "midpoint", m.id, m.i >= 0 ? { k: "mid", i: m.i } : undefined);
  for (const c of geo.circles) {
    if (modes.has("center")) consider(c.c, "center", c.id, { k: "center", i: 0 });
    if (modes.has("quadrant")) ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const).forEach(([qx, qy], q) => consider({ x: c.c.x + qx * c.r, y: c.c.y + qy * c.r }, "quadrant", c.id, { k: "quad", i: q }));
  }
  // only geometry passing within reach of the cursor can give a snap point within reach
  const segsNear = geo.segs.filter(s => dist(closestOnSegment(cursor, s.a, s.b).point, cursor) <= tolerance);
  const circlesNear = geo.circles.filter(c => Math.abs(dist(c.c, cursor) - c.r) <= tolerance);
  if (modes.has("intersection")) {
    for (let i = 0; i < segsNear.length; i++) for (let j = i + 1; j < segsNear.length; j++) { if (segsNear[i].id === segsNear[j].id && (segsNear[i].b === segsNear[j].a || segsNear[i].a === segsNear[j].b)) continue; const p = segSeg(segsNear[i], segsNear[j]); if (p) consider(p, "intersection", segsNear[i].id); }
    for (const s of segsNear) for (const c of circlesNear) for (const p of segCircle(s, c)) consider(p, "intersection", s.id);
    for (let i = 0; i < circlesNear.length; i++) for (let j = i + 1; j < circlesNear.length; j++) for (const p of circleCircle(circlesNear[i], circlesNear[j])) consider(p, "intersection", circlesNear[i].id);
  }
  const from = options.from;
  if (from && modes.has("perpendicular")) {
    for (const s of segsNear) {
      const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, len2 = dx * dx + dy * dy;
      if (!len2) continue;
      const t = ((from.x - s.a.x) * dx + (from.y - s.a.y) * dy) / len2;
      if (t >= 0 && t <= 1) consider({ x: s.a.x + dx * t, y: s.a.y + dy * t }, "perpendicular", s.id);
    }
    for (const c of circlesNear) { const d = dist(from, c.c); if (d) consider({ x: c.c.x + (from.x - c.c.x) / d * c.r, y: c.c.y + (from.y - c.c.y) / d * c.r }, "perpendicular", c.id); }
  }
  if (from && modes.has("tangent")) for (const c of circlesNear) {
    const d = dist(from, c.c);
    if (d <= c.r) continue;
    const base = Math.atan2(from.y - c.c.y, from.x - c.c.x), off = Math.acos(c.r / d);
    for (const a of [base + off, base - off]) consider({ x: c.c.x + Math.cos(a) * c.r, y: c.c.y + Math.sin(a) * c.r }, "tangent", c.id);
  }
  if (!best && modes.has("nearest")) {
    for (const s of segsNear) { const c = closestOnSegment(cursor, s.a, s.b); consider(c.point, "nearest", s.id, { k: "near", i: s.i, t: Math.round(c.t * 1e6) / 1e6 }); }
    for (const c of circlesNear) { const d = dist(cursor, c.c); if (d) consider({ x: c.c.x + (cursor.x - c.c.x) / d * c.r, y: c.c.y + (cursor.y - c.c.y) / d * c.r }, "nearest", c.id); }
  }
  return best ?? near;
}

/** SVG path (in screen px around 0,0) of the AutoCAD snap marker glyph for each mode. */
export const OSNAP_GLYPH: Record<CadOsnapMode, string> = {
  endpoint: "M-6 -6H6V6H-6Z",
  midpoint: "M0 -7L7 6H-7Z",
  center: "M7 0A7 7 0 1 1 -7 0A7 7 0 1 1 7 0Z",
  quadrant: "M0 -7L7 0L0 7L-7 0Z",
  intersection: "M-6 -6L6 6M6 -6L-6 6",
  perpendicular: "M-6 6H6M-6 6V-6M-6 0H0V6",
  tangent: "M7 2A6 6 0 1 1 -7 2A6 6 0 1 1 7 2ZM-7 -6H7",
  nearest: "M-6 -6H6L-6 6H6Z"
};

// ------------------------------------------------------------------------------------------------ quick select
export type CadQuickSelect = { type?: string; layer?: string; color?: string; linetype?: string; minLength?: number; maxLength?: number };
const shapeLength = (s: Shape) => s.type === "circle" ? 2 * Math.PI * dist(s.points[0], s.points[s.points.length - 1]) : s.points.slice(1).reduce((sum, p, i) => sum + dist(p, s.points[i]), 0);
/** QSELECT: ids of the visible objects matching every given criterion. */
export function quickSelect<S extends Shape & { color?: string; linetype?: string }>(shapes: S[], q: CadQuickSelect, hiddenLayers: string[] = []): number[] {
  return shapes.filter(s => !hiddenLayers.includes(s.layer)
    && (!q.type || s.type === q.type) && (!q.layer || s.layer === q.layer)
    && (!q.color || (s.color ?? "").toLowerCase() === q.color.toLowerCase())
    && (!q.linetype || (s.linetype ?? "bylayer") === q.linetype)
    && (q.minLength === undefined || shapeLength(s) >= q.minLength) && (q.maxLength === undefined || shapeLength(s) <= q.maxLength)).map(s => s.id);
}

// ------------------------------------------------------------------------------------------------ regular polygon
/** POLYGON: n sides around a centre; inscribed = vertices on the radius, circumscribed = edge midpoints on it. */
export function regularPolygon(center: CadPoint, through: CadPoint, sides: number, mode: "inscribed" | "circumscribed" = "inscribed"): CadPoint[] {
  const n = Math.max(3, Math.min(1024, Math.round(sides)));
  const r0 = dist(center, through), a0 = Math.atan2(through.y - center.y, through.x - center.x);
  if (!r0) throw new Error("نصف القطر صفر.");
  const r = mode === "inscribed" ? r0 : r0 / Math.cos(Math.PI / n), start = mode === "inscribed" ? a0 : a0 + Math.PI / n;
  return Array.from({ length: n }, (_, i) => ({ x: Math.round((center.x + r * Math.cos(start + 2 * Math.PI * i / n)) * 1000) / 1000, y: Math.round((center.y + r * Math.sin(start + 2 * Math.PI * i / n)) * 1000) / 1000 }));
}

// ------------------------------------------------------------------------------------------------ associative points
/** The point a snap reference names on an object as it is now (null when the object no longer has it). */
export function resolveSnapRef(s: Shape, ref: CadSnapRef): CadPoint | null {
  if (s.points.length < 2) return null;
  if (s.type === "circle") {
    const c = s.points[0], r = dist(c, s.points[s.points.length - 1]);
    if (ref.k === "center") return { ...c };
    if (ref.k === "quad") { const q = [[1, 0], [0, 1], [-1, 0], [0, -1]][ref.i]; return q ? { x: c.x + q[0] * r, y: c.y + q[1] * r } : null; }
    return null;
  }
  let pts = s.points;
  if (s.type === "rect") { const [a, b] = s.points; pts = [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }]; }
  const closed = s.type === "rect" || s.type === "poly";
  const seg = (i: number) => (i >= 0 && i < (closed ? pts.length : pts.length - 1)) ? [pts[i], pts[(i + 1) % pts.length]] as const : null;
  if (ref.k === "end") return pts[ref.i] ? { ...pts[ref.i] } : null;
  if (ref.k === "mid") { const g = seg(ref.i); return g ? { x: (g[0].x + g[1].x) / 2, y: (g[0].y + g[1].y) / 2 } : null; }
  if (ref.k === "near") { const g = seg(ref.i), t = ref.t ?? 0; return g ? { x: g[0].x + (g[1].x - g[0].x) * t, y: g[0].y + (g[1].y - g[0].y) * t } : null; }
  return null;
}

export type CadDimAssoc = { a?: { id: number } & CadSnapRef; b?: { id: number } & CadSnapRef };
/**
 * Associative dimensions: every dimension attached to object points follows them. A side whose object
 * is gone (or no longer has that point) is detached. Shapes without attachments are returned as they are.
 */
export function applyDimAssociations<S extends Shape & { assoc?: CadDimAssoc }>(shapes: S[]): S[] {
  if (!shapes.some(s => s.assoc)) return shapes;
  const byId = new Map(shapes.map(s => [s.id, s]));
  let changed = false;
  const out = shapes.map(s => {
    if (!s.assoc || s.type !== "dimension") return s;
    const side = (r?: { id: number } & CadSnapRef) => { if (!r || r.id === s.id) return null; const t = byId.get(r.id); return t ? resolveSnapRef(t, r) : null; };
    const pa = side(s.assoc.a), pb = side(s.assoc.b);
    const assoc: CadDimAssoc = { ...(pa && s.assoc.a ? { a: s.assoc.a } : {}), ...(pb && s.assoc.b ? { b: s.assoc.b } : {}) };
    const points = [pa ?? s.points[0], ...s.points.slice(1, -1), pb ?? s.points[s.points.length - 1]];
    const same = points.every((p, i) => p.x === s.points[i].x && p.y === s.points[i].y) && Boolean(assoc.a) === Boolean(s.assoc.a) && Boolean(assoc.b) === Boolean(s.assoc.b);
    if (same) return s;
    changed = true;
    const next = { ...s, points };
    if (assoc.a || assoc.b) next.assoc = assoc; else delete next.assoc;
    return next;
  });
  return changed ? out : shapes;
}
