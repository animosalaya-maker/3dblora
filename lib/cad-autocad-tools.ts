// AutoCAD-style drafting commands for the 2D board: polyline, spline, construction lines, donut, revision cloud,
// move/copy with a base point, stretch, break, join, lengthen, align, polar and path arrays, match properties,
// divide/measure, radius, linear, continued, baseline and arc-length dimensions.
// All functions are pure: they take shapes and points and return new shapes, so they are easy to test.
import type { CadEditableShape, CadPoint } from "./cad-drawing-geometry";
import { CadModifyError } from "./cad-drawing-modify";
import { pointMarker } from "./cad-drawing-tools";

type Shape = CadEditableShape;
const round = (n: number) => Math.round(n * 1000) / 1000;
const pt = (x: number, y: number): CadPoint => ({ x: round(x), y: round(y) });
const dist = (a: CadPoint, b: CadPoint) => Math.hypot(b.x - a.x, b.y - a.y);
const EPS = 1e-6;

// ------------------------------------------------------------------------------------------------ drawing
/** PLINE: an open polyline through the clicked points, or a closed polygon when the last point returns to the first. */
export function polylineShape(points: CadPoint[], layer: string, id: number, closeTolerance = 0.5): Shape {
  const clean = points.filter((p, i) => !i || dist(p, points[i - 1]) > EPS);
  if (clean.length < 2) throw new CadModifyError("الخط المتصل يحتاج نقطتين على الأقل.");
  const closed = clean.length > 3 && dist(clean[0], clean[clean.length - 1]) <= closeTolerance;
  return closed ? { id, type: "poly", points: clean.slice(0, -1).map(p => pt(p.x, p.y)), layer } : { id, type: "pen", points: clean.map(p => pt(p.x, p.y)), layer };
}

/** SPLINE: a smooth curve through the clicked points (centripetal Catmull-Rom), stored as a fine polyline. */
export function splineThrough(points: CadPoint[], steps = 16): CadPoint[] {
  const p = points.filter((q, i) => !i || dist(q, points[i - 1]) > EPS);
  if (p.length < 2) throw new CadModifyError("المنحنى يحتاج نقطتين على الأقل.");
  if (p.length === 2) return p.map(q => pt(q.x, q.y));
  const out: CadPoint[] = [pt(p[0].x, p[0].y)];
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[Math.max(0, i - 1)], p1 = p[i], p2 = p[i + 1], p3 = p[Math.min(p.length - 1, i + 2)];
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push(pt(f(p0.x, p1.x, p2.x, p3.x), f(p0.y, p1.y, p2.y, p3.y)));
    }
  }
  return out;
}

/** XLINE (both ways) or RAY (one way) through two points, drawn long enough for any drawing. */
export function constructionLine(a: CadPoint, b: CadPoint, ray: boolean, length = 50000): CadPoint[] {
  const l = dist(a, b);
  if (l < EPS) throw new CadModifyError("اختر نقطتين مختلفتين.");
  const ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
  return ray ? [pt(a.x, a.y), pt(a.x + ux * length, a.y + uy * length)] : [pt(a.x - ux * length, a.y - uy * length), pt(a.x + ux * length, a.y + uy * length)];
}

/** DONUT: two circles (outer through the picked point, inner at `innerRatio` of it). */
export function donutShapes(center: CadPoint, edge: CadPoint, innerRatio: number, layer: string, nextId: () => number): Shape[] {
  const r = dist(center, edge);
  if (r < EPS) throw new CadModifyError("حرّك النقطة الثانية بعيداً عن المركز.");
  const k = Math.min(0.95, Math.max(0, innerRatio));
  const shapes: Shape[] = [{ id: nextId(), type: "circle", points: [pt(center.x, center.y), pt(center.x + r, center.y)], layer }];
  if (k > 0) shapes.push({ id: nextId(), type: "circle", points: [pt(center.x, center.y), pt(center.x + r * k, center.y)], layer });
  return shapes;
}

/** REVCLOUD: a closed cloud of arcs around the box between two corners. */
export function revisionCloud(a: CadPoint, b: CadPoint, arc?: number): CadPoint[] {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  if (x1 - x0 < EPS || y1 - y0 < EPS) throw new CadModifyError("ارسم مستطيلاً حول المنطقة.");
  const size = arc ?? Math.max(4, Math.min(x1 - x0, y1 - y0) / 6);
  const corners = [pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1)];
  const out: CadPoint[] = [];
  corners.forEach((c, i) => {
    const d = corners[(i + 1) % 4], len = dist(c, d), n = Math.max(1, Math.round(len / size));
    const ux = (d.x - c.x) / len, uy = (d.y - c.y) / len, nx = uy, ny = -ux; // outward normal for a clockwise-in-screen box
    for (let s = 0; s < n; s++) {
      const s0 = { x: c.x + ux * len * s / n, y: c.y + uy * len * s / n }, r = len / n / 2, mid = { x: s0.x + ux * r, y: s0.y + uy * r };
      for (let k = 0; k < 8; k++) { const t = Math.PI * k / 8; out.push(pt(mid.x - ux * r * Math.cos(t) + nx * r * Math.sin(t), mid.y - uy * r * Math.cos(t) + ny * r * Math.sin(t))); }
    }
  });
  out.push(out[0]);
  return out;
}

// ------------------------------------------------------------------------------------------------ modify
const pick = (shapes: Shape[], ids: number[]) => {
  const selected = shapes.filter(s => ids.includes(s.id));
  if (!selected.length) throw new CadModifyError("حدد عنصراً أولاً.");
  return selected;
};
const mapPoints = (s: Shape, f: (p: CadPoint) => CadPoint): Shape => ({ ...s, points: s.points.map(p => { const q = f(p); return pt(q.x, q.y); }) });

/** MOVE / COPY with a base point and a destination. */
export function moveSelection(shapes: Shape[], ids: number[], from: CadPoint, to: CadPoint, copy: boolean, nextId: () => number): { shapes: Shape[]; ids: number[] } {
  const selected = pick(shapes, ids), dx = to.x - from.x, dy = to.y - from.y;
  const moved = selected.map(s => mapPoints(copy ? { ...s, id: nextId() } : s, p => ({ x: p.x + dx, y: p.y + dy })));
  if (copy) return { shapes: [...shapes, ...moved], ids: moved.map(s => s.id) };
  const byId = new Map(moved.map(s => [s.id, s]));
  return { shapes: shapes.map(s => byId.get(s.id) ?? s), ids };
}

/** STRETCH: points inside the crossing box move; everything else stays (shapes fully inside move whole). */
export function stretchInBox(shapes: Shape[], c1: CadPoint, c2: CadPoint, from: CadPoint, to: CadPoint, blocked: string[] = []): { shapes: Shape[]; changed: number } {
  const x0 = Math.min(c1.x, c2.x), x1 = Math.max(c1.x, c2.x), y0 = Math.min(c1.y, c2.y), y1 = Math.max(c1.y, c2.y);
  const inside = (p: CadPoint) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1, dx = to.x - from.x, dy = to.y - from.y;
  let changed = 0;
  const out = shapes.map(s => {
    if (blocked.includes(s.layer) || !s.points.some(inside)) return s;
    changed++;
    // circles and text move whole (their points are centre/size, not vertices)
    if (s.type === "circle" || s.type === "text") return s.points.every(inside) || inside(s.points[0]) ? mapPoints(s, p => ({ x: p.x + dx, y: p.y + dy })) : s;
    return mapPoints(s, p => inside(p) ? { x: p.x + dx, y: p.y + dy } : p);
  });
  if (!changed) throw new CadModifyError("ما في نقاط داخل المستطيل. ارسم المستطيل فوق الأطراف اللي بدك تمطّها.");
  return { shapes: out, changed };
}

const projectOn = (p: CadPoint, a: CadPoint, b: CadPoint) => { const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2; return l2 < EPS ? 0 : ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2; };
/** Position of `p` along a polyline as (segment index + fraction). */
function alongPath(points: CadPoint[], p: CadPoint): number {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const t = Math.max(0, Math.min(1, projectOn(p, points[i], points[i + 1])));
    const q = { x: points[i].x + (points[i + 1].x - points[i].x) * t, y: points[i].y + (points[i + 1].y - points[i].y) * t };
    const d = dist(p, q); if (d < bestD) { bestD = d; best = i + t; }
  }
  return best;
}
const pointAt = (points: CadPoint[], s: number): CadPoint => { const i = Math.min(points.length - 2, Math.floor(s)), t = s - i; return pt(points[i].x + (points[i + 1].x - points[i].x) * t, points[i].y + (points[i + 1].y - points[i].y) * t); };
const slice = (points: CadPoint[], s0: number, s1: number): CadPoint[] => {
  const out = [pointAt(points, s0)];
  for (let i = Math.floor(s0) + 1; i <= Math.floor(s1) && i < points.length; i++) if (i > s0 && i < s1) out.push(pt(points[i].x, points[i].y));
  out.push(pointAt(points, s1));
  return out;
};

/** BREAK: removes the part of a line, polyline or arc between two picked points. */
export function breakShape(shape: Shape, p1: CadPoint, p2: CadPoint, nextId: () => number): Shape[] {
  if (!["line", "pen", "arc"].includes(shape.type)) throw new CadModifyError("الكسر يعمل على الخطوط والخطوط المتصلة والأقواس.");
  const pts = shape.points;
  let a = alongPath(pts, p1), b = alongPath(pts, p2);
  if (a > b) [a, b] = [b, a];
  const end = pts.length - 1, pieces: Shape[] = [];
  if (a > 1e-4) pieces.push({ ...shape, id: nextId(), points: slice(pts, 0, a) });
  if (end - b > 1e-4) pieces.push({ ...shape, id: nextId(), points: slice(pts, b, end) });
  return pieces.map(p => p.type === "line" ? { ...p, points: [p.points[0], p.points[p.points.length - 1]] } : p);
}

/** JOIN: chains lines, polylines and arcs that meet end to end into one polyline (closed → polygon). */
export function joinShapes(shapes: Shape[], ids: number[], nextId: () => number, tolerance = 0.5): { shapes: Shape[]; id: number } {
  const parts = pick(shapes, ids).filter(s => ["line", "pen", "arc"].includes(s.type));
  if (parts.length < 2) throw new CadModifyError("حدد خطين أو أكثر متلاقيين بالأطراف.");
  const pool = parts.map(s => s.points.map(p => pt(p.x, p.y)));
  let chain = pool.shift()!;
  let grew = true;
  while (pool.length && grew) {
    grew = false;
    for (let i = 0; i < pool.length; i++) {
      const q = pool[i], head = chain[0], tail = chain[chain.length - 1];
      if (dist(tail, q[0]) <= tolerance) chain = [...chain, ...q.slice(1)];
      else if (dist(tail, q[q.length - 1]) <= tolerance) chain = [...chain, ...q.slice(0, -1).reverse()];
      else if (dist(head, q[q.length - 1]) <= tolerance) chain = [...q.slice(0, -1), ...chain];
      else if (dist(head, q[0]) <= tolerance) chain = [...q.slice(1).reverse(), ...chain];
      else continue;
      pool.splice(i, 1); grew = true; break;
    }
  }
  if (pool.length) throw new CadModifyError("بعض الخطوط المحددة ما بتلاقي الباقي بالأطراف.");
  const id = nextId(), joined = polylineShape(chain, parts[0].layer, id);
  return { shapes: [...shapes.filter(s => !parts.some(p => p.id === s.id)), joined], id };
}

/** LENGTHEN: adds `delta` (negative shortens) at the end of a line or polyline nearest the click. */
export function lengthenShape(shape: Shape, near: CadPoint, delta: number): Shape {
  if (!["line", "pen"].includes(shape.type)) throw new CadModifyError("التطويل يعمل على الخطوط والخطوط المتصلة.");
  const pts = shape.points.map(p => ({ ...p }));
  const atStart = dist(near, pts[0]) < dist(near, pts[pts.length - 1]);
  const [a, b] = atStart ? [pts[1], pts[0]] : [pts[pts.length - 2], pts[pts.length - 1]];
  const len = dist(a, b);
  if (len + delta <= EPS) throw new CadModifyError("التقصير أكبر من طول الخط.");
  const k = (len + delta) / len, end = pt(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k);
  if (atStart) pts[0] = end; else pts[pts.length - 1] = end;
  return { ...shape, points: pts.map(p => pt(p.x, p.y)) };
}

/** ALIGN: moves source 1 onto destination 1 and turns (optionally scales) so source 2 lines up with destination 2. */
export function alignSelection(shapes: Shape[], ids: number[], s1: CadPoint, d1: CadPoint, s2: CadPoint, d2: CadPoint, scale: boolean): Shape[] {
  pick(shapes, ids);
  const a0 = Math.atan2(s2.y - s1.y, s2.x - s1.x), a1 = Math.atan2(d2.y - d1.y, d2.x - d1.x), rot = a1 - a0;
  const k = scale && dist(s1, s2) > EPS ? dist(d1, d2) / dist(s1, s2) : 1, c = Math.cos(rot) * k, s = Math.sin(rot) * k;
  return shapes.map(sh => ids.includes(sh.id) ? mapPoints(sh, p => ({ x: d1.x + (p.x - s1.x) * c - (p.y - s1.y) * s, y: d1.y + (p.x - s1.x) * s + (p.y - s1.y) * c })) : sh);
}

/** ARRAYPOLAR: `count` copies (original included) around a centre over `angle` degrees, turned with the array. */
export function polarArray(shapes: Shape[], ids: number[], center: CadPoint, count: number, angle: number, nextId: () => number): Shape[] {
  const selected = pick(shapes, ids);
  if (!Number.isInteger(count) || count < 2 || count > 360) throw new CadModifyError("عدد النسخ بين 2 و 360.");
  const full = Math.abs(Math.abs(angle) - 360) < EPS, step = (angle * Math.PI / 180) / (full ? count : count - 1), copies: Shape[] = [];
  for (let k = 1; k < count; k++) {
    const c = Math.cos(step * k), s = Math.sin(step * k);
    for (const sh of selected) copies.push(mapPoints({ ...sh, id: nextId() }, p => ({ x: center.x + (p.x - center.x) * c - (p.y - center.y) * s, y: center.y + (p.x - center.x) * s + (p.y - center.y) * c })));
  }
  return [...shapes, ...copies];
}

/** ARRAYPATH: `count` copies spaced evenly along a path shape, starting at the selection's position on it. */
export function pathArray(shapes: Shape[], ids: number[], path: Shape, count: number, nextId: () => number): Shape[] {
  const selected = pick(shapes, ids);
  if (!Number.isInteger(count) || count < 2 || count > 500) throw new CadModifyError("عدد النسخ بين 2 و 500.");
  const pts = path.type === "rect" ? [path.points[0], { x: path.points[1].x, y: path.points[0].y }, path.points[1], { x: path.points[0].x, y: path.points[1].y }, path.points[0]] : path.type === "poly" ? [...path.points, path.points[0]] : path.points;
  if (pts.length < 2 || path.type === "circle" || path.type === "text") throw new CadModifyError("اختر خطاً أو خطاً متصلاً أو قوساً كمسار.");
  const lengths = pts.slice(1).map((p, i) => dist(pts[i], p)), total = lengths.reduce((a, b) => a + b, 0);
  const at = (d: number) => { let acc = 0; for (let i = 0; i < lengths.length; i++) { if (acc + lengths[i] >= d) { const t = lengths[i] ? (d - acc) / lengths[i] : 0; return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * t, y: pts[i].y + (pts[i + 1].y - pts[i].y) * t }; } acc += lengths[i]; } return pts[pts.length - 1]; };
  const base = at(0), copies: Shape[] = [];
  for (let k = 1; k < count; k++) {
    const q = at(total * k / (count - 1)), dx = q.x - base.x, dy = q.y - base.y;
    for (const sh of selected) copies.push(mapPoints({ ...sh, id: nextId() }, p => ({ x: p.x + dx, y: p.y + dy })));
  }
  return [...shapes, ...copies];
}

/** MATCHPROP: the target takes the source's layer (its colour, lock and visibility follow the layer). */
export const matchProperties = (source: Shape, target: Shape): Shape => ({ ...target, layer: source.layer });

/** Points along a shape's path, for DIVIDE (n parts) and MEASURE (every `step`). */
function pathPoints(shape: Shape): CadPoint[] {
  if (shape.type === "circle") { const c = shape.points[0], r = dist(c, shape.points[shape.points.length - 1]); return Array.from({ length: 129 }, (_, k) => ({ x: c.x + r * Math.cos(2 * Math.PI * k / 128), y: c.y + r * Math.sin(2 * Math.PI * k / 128) })); }
  if (shape.type === "rect") { const [a, b] = [shape.points[0], shape.points[shape.points.length - 1]]; return [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }, a]; }
  if (shape.type === "poly") return [...shape.points, shape.points[0]];
  if (shape.type === "text") throw new CadModifyError("اختر خطاً أو دائرة أو قوساً.");
  return shape.points;
}
function marksAlong(shape: Shape, distances: (total: number) => number[], layer: string, nextId: () => number): Shape[] {
  const pts = pathPoints(shape), lengths = pts.slice(1).map((p, i) => dist(pts[i], p)), total = lengths.reduce((a, b) => a + b, 0);
  return distances(total).map(d => {
    let acc = 0;
    for (let i = 0; i < lengths.length; i++) if (acc + lengths[i] >= d - EPS) { const t = lengths[i] ? (d - acc) / lengths[i] : 0; return { id: nextId(), type: "circle" as const, points: pointMarker({ x: pts[i].x + (pts[i + 1].x - pts[i].x) * t, y: pts[i].y + (pts[i + 1].y - pts[i].y) * t }), layer }; } else acc += lengths[i];
    return { id: nextId(), type: "circle" as const, points: pointMarker(pts[pts.length - 1]), layer };
  });
}
export function divideShape(shape: Shape, parts: number, layer: string, nextId: () => number): Shape[] {
  if (!Number.isInteger(parts) || parts < 2 || parts > 1000) throw new CadModifyError("عدد الأقسام بين 2 و 1000.");
  return marksAlong(shape, total => Array.from({ length: parts - 1 }, (_, k) => total * (k + 1) / parts), layer, nextId);
}
export function measureShape(shape: Shape, step: number, layer: string, nextId: () => number): Shape[] {
  if (!(step > 0)) throw new CadModifyError("المسافة لازم تكون أكبر من صفر.");
  return marksAlong(shape, total => { const n = Math.floor(total / step + EPS); if (n > 2000) throw new CadModifyError("نقاط كتير، كبّر المسافة."); return Array.from({ length: n }, (_, k) => step * (k + 1)).filter(d => d < total - EPS); }, layer, nextId);
}

// ------------------------------------------------------------------------------------------------ dimensions
/** DIMRADIUS: a radius line from the centre with its value. */
export function radiusDimension(shape: Shape, toward: CadPoint, layer: string, nextId: () => number, textHeight = 12): Shape[] {
  let c: CadPoint, r: number;
  if (shape.type === "circle") { c = shape.points[0]; r = dist(c, shape.points[shape.points.length - 1]); }
  else if (shape.type === "arc" && shape.points.length >= 3) { const fit = circleFrom3(shape.points[0], shape.points[Math.floor(shape.points.length / 2)], shape.points[shape.points.length - 1]); if (!fit) throw new CadModifyError("القوس مستقيم تقريباً."); ({ c, r } = fit); }
  else throw new CadModifyError("بُعد نصف القطر يعمل على الدوائر والأقواس.");
  const a = Math.atan2(toward.y - c.y, toward.x - c.x), e = pt(c.x + r * Math.cos(a), c.y + r * Math.sin(a));
  return [
    { id: nextId(), type: "line", points: [pt(c.x, c.y), e], layer },
    { id: nextId(), type: "text", points: [pt(e.x + 4, e.y - 4), pt(e.x + 4, e.y - 4 - textHeight)], layer, text: "R" + r.toFixed(1) }
  ];
}
function circleFrom3(a: CadPoint, b: CadPoint, c: CadPoint): { c: CadPoint; r: number } | null {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < EPS) return null;
  const ux = ((a.x ** 2 + a.y ** 2) * (b.y - c.y) + (b.x ** 2 + b.y ** 2) * (c.y - a.y) + (c.x ** 2 + c.y ** 2) * (a.y - b.y)) / d;
  const uy = ((a.x ** 2 + a.y ** 2) * (c.x - b.x) + (b.x ** 2 + b.y ** 2) * (a.x - c.x) + (c.x ** 2 + c.y ** 2) * (b.x - a.x)) / d;
  return { c: { x: ux, y: uy }, r: Math.hypot(a.x - ux, a.y - uy) };
}

/** DIMLINEAR: horizontal or vertical dimension (chosen by where the line is placed) with extension lines. */
export function linearDimension(a: CadPoint, b: CadPoint, at: CadPoint, layer: string, nextId: () => number): Shape[] {
  const horizontal = Math.abs(at.y - (a.y + b.y) / 2) >= Math.abs(at.x - (a.x + b.x) / 2);
  const p1 = horizontal ? pt(a.x, at.y) : pt(at.x, a.y), p2 = horizontal ? pt(b.x, at.y) : pt(at.x, b.y);
  if (dist(p1, p2) < EPS) throw new CadModifyError("النقطتين على نفس الخط بهالاتجاه.");
  return [
    { id: nextId(), type: "line", points: [pt(a.x, a.y), p1], layer },
    { id: nextId(), type: "line", points: [pt(b.x, b.y), p2], layer },
    { id: nextId(), type: "dimension", points: [p1, p2], layer }
  ];
}

/** DIMCONTINUE / DIMBASELINE: the next dimension in a chain, from the last dimension's end or start. */
export function chainedDimension(last: Shape, next: CadPoint, baseline: boolean, layer: string, nextId: () => number, gap = 24): Shape[] {
  if (last.type !== "dimension") throw new CadModifyError("ارسم بُعد أول، وبعدين كمّل منه.");
  const [a, b] = [last.points[0], last.points[last.points.length - 1]], len = dist(a, b);
  if (len < EPS) throw new CadModifyError("البُعد الأخير فاضي.");
  const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len, nx = -uy, ny = ux;
  const t = (next.x - a.x) * ux + (next.y - a.y) * uy, start = baseline ? a : b;
  const shift = baseline ? gap : 0, s = pt(start.x + nx * shift, start.y + ny * shift), e = pt(a.x + ux * t + nx * shift, a.y + uy * t + ny * shift);
  if (dist(s, e) < EPS) throw new CadModifyError("انقر بعيداً عن آخر نقطة.");
  return [{ id: nextId(), type: "line", points: [pt(next.x, next.y), e], layer }, { id: nextId(), type: "dimension", points: [s, e], layer }];
}

/** DIMARC: the length of an arc or polyline written next to it. */
export function arcLengthLabel(shape: Shape, layer: string, nextId: () => number, textHeight = 12): Shape {
  if (!["arc", "pen", "line"].includes(shape.type)) throw new CadModifyError("طول القوس يعمل على الأقواس والخطوط المتصلة.");
  const pts = shape.points, length = pts.slice(1).reduce((sum, p, i) => sum + dist(pts[i], p), 0), mid = pts[Math.floor(pts.length / 2)];
  return { id: nextId(), type: "text", points: [pt(mid.x + 4, mid.y - 6), pt(mid.x + 4, mid.y - 6 - textHeight)], layer, text: "⌒ " + length.toFixed(1) };
}
