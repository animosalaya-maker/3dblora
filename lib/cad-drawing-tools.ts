/**
 * Additional Draft tools (AutoCAD-style): ellipse, point, hatch, extend, scale, array, chamfer,
 * fillet, explode, angular / diameter dimensions, leader, table and measurements.
 * Pure functions on screen coordinates (mm, Y down). Every result is ordinary Draft geometry
 * (lines, polylines, polygons, circles, dimensions, text) so it saves, exports and edits like the rest.
 */
import { maxOf, minOf } from "./array-bounds";
import type { CadEditableShape, CadPoint } from "./cad-drawing-geometry";
import { CadModifyError } from "./cad-drawing-modify";

type Shape = CadEditableShape;
const EPS = 1e-9;
const MAX = 10_000_000;
const dist = (a: CadPoint, b: CadPoint) => Math.hypot(b.x - a.x, b.y - a.y);
const round = (value: number) => Math.abs(value) < 1e-9 ? 0 : Math.round(value * 1e6) / 1e6;
const pt = (x: number, y: number): CadPoint => ({ x: round(x), y: round(y) });
const checked = (points: CadPoint[]) => {
  if (points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) || Math.abs(p.x) > MAX || Math.abs(p.y) > MAX)) {
    throw new CadModifyError("النتيجة خارج حدود الرسم المسموحة.");
  }
  return points;
};

/** Closed outline of a shape (rect, poly, circle as 72 points), or null for open shapes. */
export function closedOutline(shape: Shape): CadPoint[] | null {
  const [a, b] = [shape.points[0], shape.points[shape.points.length - 1]];
  if (shape.type === "rect") return [pt(a.x, a.y), pt(b.x, a.y), pt(b.x, b.y), pt(a.x, b.y)];
  if (shape.type === "poly" && shape.points.length >= 3) return shape.points;
  if (shape.type === "circle") {
    const r = dist(a, b);
    return Array.from({ length: 72 }, (_, i) => pt(a.x + r * Math.cos(i * Math.PI / 36), a.y + r * Math.sin(i * Math.PI / 36)));
  }
  return null;
}

function segmentsOf(shape: Shape): Array<[CadPoint, CadPoint]> {
  if (shape.type === "text") return [];
  const outline = closedOutline(shape);
  if (outline && shape.type !== "circle") return outline.map((p, i) => [p, outline[(i + 1) % outline.length]] as [CadPoint, CadPoint]);
  if (shape.type === "circle") return [];
  const p = shape.points;
  if (shape.type === "line" || shape.type === "dimension") return [[p[0], p[p.length - 1]]];
  return p.slice(1).map((q, i) => [p[i], q] as [CadPoint, CadPoint]);
}

export function polygonArea(points: CadPoint[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) { const a = points[i], b = points[(i + 1) % points.length]; sum += a.x * b.y - b.x * a.y; }
  return Math.abs(sum) / 2;
}
export function polygonPerimeter(points: CadPoint[]): number {
  return points.reduce((sum, p, i) => sum + dist(p, points[(i + 1) % points.length]), 0);
}
export function pointInPolygon(points: CadPoint[], p: CadPoint): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
/** Innermost (smallest) closed shape containing the point. */
export function closedShapeAt(shapes: Shape[], p: CadPoint, blockedLayers: string[] = []): Shape | null {
  let best: Shape | null = null, bestArea = Infinity;
  for (const shape of shapes) {
    if (blockedLayers.includes(shape.layer)) continue;
    const outline = closedOutline(shape);
    if (!outline || !pointInPolygon(outline, p)) continue;
    const area = polygonArea(outline);
    if (area < bestArea) { best = shape; bestArea = area; }
  }
  return best;
}

/** Ellipse inscribed in the box a–b, as a smooth closed polygon. */
export function ellipseFromBox(a: CadPoint, b: CadPoint, segments = 72): CadPoint[] {
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, rx = Math.abs(b.x - a.x) / 2, ry = Math.abs(b.y - a.y) / 2;
  if (rx < EPS || ry < EPS) throw new CadModifyError("اسحب مستطيلاً له عرض وارتفاع لرسم القطع الناقص.");
  return checked(Array.from({ length: segments }, (_, i) => pt(cx + rx * Math.cos(2 * Math.PI * i / segments), cy + ry * Math.sin(2 * Math.PI * i / segments))));
}

/** Point marker: a 1 mm circle (Draft has no zero-size entity). */
export function pointMarker(p: CadPoint): CadPoint[] { return [pt(p.x, p.y), pt(p.x + 0.5, p.y)]; }

/** Parallel hatch lines clipped to a closed outline. */
export function hatchLines(outline: CadPoint[], spacing: number, angleDegrees = 45): Array<[CadPoint, CadPoint]> {
  if (!(spacing > 0)) throw new CadModifyError("مسافة التهشير يجب أن تكون أكبر من صفر.");
  const angle = angleDegrees * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  // Rotate the outline so hatch lines become horizontal scanlines.
  const rotated = outline.map(p => ({ x: p.x * cos + p.y * sin, y: -p.x * sin + p.y * cos }));
  const minY = minOf(rotated.map(p => p.y)), maxY = maxOf(rotated.map(p => p.y));
  if ((maxY - minY) / spacing > 2000) throw new CadModifyError("مسافة التهشير صغيرة جداً لهذا الشكل.");
  const lines: Array<[CadPoint, CadPoint]> = [];
  for (let y = minY + spacing / 2; y < maxY; y += spacing) {
    const xs: number[] = [];
    for (let i = 0; i < rotated.length; i++) {
      const a = rotated[i], b = rotated[(i + 1) % rotated.length];
      if ((a.y > y) !== (b.y > y)) xs.push(a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y));
    }
    xs.sort((m, n) => m - n);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const back = (x: number) => pt(x * cos - y * sin, x * sin + y * cos);
      lines.push([back(xs[k]), back(xs[k + 1])]);
    }
  }
  return lines;
}

/** Extends the end of a line nearest to `near` until it meets another shape. */
export function extendLine(line: Shape, near: CadPoint, others: Shape[]): CadPoint[] {
  if (line.type !== "line") throw new CadModifyError("التمديد يعمل على الخطوط المستقيمة.");
  const [a, b] = [line.points[0], line.points[line.points.length - 1]];
  const moveB = dist(near, b) <= dist(near, a);
  const from = moveB ? a : b, end = moveB ? b : a;
  const len = dist(from, end);
  if (len < EPS) throw new CadModifyError("الخط بطول صفر.");
  const d = { x: (end.x - from.x) / len, y: (end.y - from.y) / len };
  let best = Infinity;
  for (const other of others) {
    if (other.id === line.id) continue;
    for (const [p, q] of segmentsOf(other)) {
      const e = { x: q.x - p.x, y: q.y - p.y };
      const den = d.x * e.y - d.y * e.x;
      if (Math.abs(den) < EPS) continue;
      const t = ((p.x - end.x) * e.y - (p.y - end.y) * e.x) / den;
      const u = ((p.x - end.x) * d.y - (p.y - end.y) * d.x) / den;
      if (t > 1e-6 && u >= -1e-9 && u <= 1 + 1e-9) best = Math.min(best, t);
    }
    if (other.type === "circle") {
      const c = other.points[0], r = dist(c, other.points[other.points.length - 1]);
      const fx = end.x - c.x, fy = end.y - c.y;
      const B = fx * d.x + fy * d.y, C = fx * fx + fy * fy - r * r, disc = B * B - C;
      if (disc >= 0) for (const t of [-B - Math.sqrt(disc), -B + Math.sqrt(disc)]) if (t > 1e-6) best = Math.min(best, t);
    }
  }
  if (!Number.isFinite(best)) throw new CadModifyError("لا يوجد عنصر في اتجاه الخط ليتمدد إليه.");
  const target = pt(end.x + d.x * best, end.y + d.y * best);
  return checked(moveB ? [a, target] : [target, b]);
}

function selectionCenter(shapes: Shape[]): CadPoint {
  const pts = shapes.flatMap(shape => shape.type === "circle" ? (() => { const c = shape.points[0], r = dist(c, shape.points[shape.points.length - 1]); return [pt(c.x - r, c.y - r), pt(c.x + r, c.y + r)]; })() : shape.points);
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  return { x: (minOf(xs) + maxOf(xs)) / 2, y: (minOf(ys) + maxOf(ys)) / 2 };
}

/** Uniform scale of the selected shapes about their common centre. */
export function scaleSelection(shapes: Shape[], ids: number[], factor: number): Shape[] {
  if (!(factor > 0) || factor > 1000) throw new CadModifyError("معامل التحجيم يجب أن يكون أكبر من 0 وحتى 1000.");
  const selected = shapes.filter(shape => ids.includes(shape.id));
  if (!selected.length) throw new CadModifyError("حدد عنصراً أولاً.");
  const c = selectionCenter(selected);
  return shapes.map(shape => ids.includes(shape.id) ? { ...shape, points: checked(shape.points.map(p => pt(c.x + (p.x - c.x) * factor, c.y + (p.y - c.y) * factor))) } : shape);
}

/** Rectangular array: copies of the selection in rows × columns (the original stays in the first cell). */
export function arraySelection(shapes: Shape[], ids: number[], rows: number, columns: number, dx: number, dy: number, nextId: () => number): Shape[] {
  if (!Number.isInteger(rows) || !Number.isInteger(columns) || rows < 1 || columns < 1 || rows * columns > 400) {
    throw new CadModifyError("عدد الصفوف × الأعمدة يجب أن يكون بين 1 و 400.");
  }
  const selected = shapes.filter(shape => ids.includes(shape.id));
  if (!selected.length) throw new CadModifyError("حدد عنصراً أولاً.");
  if (selected.length * rows * columns > 20000) throw new CadModifyError("الصف ينتج عناصر أكثر من الحد المسموح.");
  const copies: Shape[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    if (r === 0 && c === 0) continue;
    for (const shape of selected) copies.push({ ...shape, id: nextId(), points: checked(shape.points.map(p => pt(p.x + c * dx, p.y + r * dy))) });
  }
  return copies;
}

/** Cuts (chamfer) or rounds (fillet) every corner of a rectangle or polygon. */
export function cornerShape(shape: Shape, size: number, mode: "chamfer" | "fillet"): CadPoint[] {
  const outline = shape.type === "rect" || shape.type === "poly" ? closedOutline(shape) : null;
  if (!outline) throw new CadModifyError("الشطف وتدوير الزوايا يعملان على المستطيلات والمضلعات.");
  if (!(size > 0)) throw new CadModifyError("أدخل مسافة أكبر من صفر.");
  const out: CadPoint[] = [];
  for (let i = 0; i < outline.length; i++) {
    const v = outline[i], prev = outline[(i - 1 + outline.length) % outline.length], next = outline[(i + 1) % outline.length];
    const lp = dist(v, prev), ln = dist(v, next);
    const up = { x: (prev.x - v.x) / lp, y: (prev.y - v.y) / lp }, un = { x: (next.x - v.x) / ln, y: (next.y - v.y) / ln };
    const theta = Math.acos(Math.max(-1, Math.min(1, up.x * un.x + up.y * un.y)));
    if (theta < 1e-6 || Math.PI - theta < 1e-6) { out.push(v); continue; }
    const t = mode === "chamfer" ? size : size / Math.tan(theta / 2);
    if (t > Math.min(lp, ln) / 2 + 1e-9) throw new CadModifyError("المسافة كبيرة بالنسبة لأضلاع الشكل.");
    const p1 = pt(v.x + up.x * t, v.y + up.y * t), p2 = pt(v.x + un.x * t, v.y + un.y * t);
    if (mode === "chamfer") { out.push(p1, p2); continue; }
    const bis = { x: up.x + un.x, y: up.y + un.y }, bl = Math.hypot(bis.x, bis.y);
    const h = size / Math.sin(theta / 2);
    const c = { x: v.x + bis.x / bl * h, y: v.y + bis.y / bl * h };
    const a1 = Math.atan2(p1.y - c.y, p1.x - c.x), a2 = Math.atan2(p2.y - c.y, p2.x - c.x);
    let sweep = a2 - a1;
    while (sweep > Math.PI) sweep -= 2 * Math.PI;
    while (sweep < -Math.PI) sweep += 2 * Math.PI;
    for (let k = 0; k <= 8; k++) { const a = a1 + sweep * k / 8; out.push(pt(c.x + size * Math.cos(a), c.y + size * Math.sin(a))); }
  }
  return checked(out);
}

/** Breaks rectangles, polygons and polylines into individual lines. */
export function explodeShape(shape: Shape, nextId: () => number): Shape[] {
  const segments = shape.type === "rect" || shape.type === "poly" || shape.type === "pen" || shape.type === "arc" ? segmentsOf(shape) : [];
  if (segments.length < 2) throw new CadModifyError("التفجير يعمل على المستطيلات والمضلعات والخطوط المتعددة.");
  return segments.filter(([a, b]) => dist(a, b) > EPS).map(([a, b]) => ({ id: nextId(), type: "line", points: [a, b], layer: shape.layer }));
}

/** Angle at `vertex` between the rays to p1 and p2, in degrees (0–180). */
export function angleAt(vertex: CadPoint, p1: CadPoint, p2: CadPoint): number {
  const a = Math.atan2(p1.y - vertex.y, p1.x - vertex.x), b = Math.atan2(p2.y - vertex.y, p2.x - vertex.x);
  let d = Math.abs(a - b) * 180 / Math.PI;
  if (d > 180) d = 360 - d;
  return d;
}

/** Angular dimension: an arc between the two rays plus its value as text. */
export function angularDimension(vertex: CadPoint, p1: CadPoint, p2: CadPoint, layer: string, nextId: () => number, textHeight = 12): Shape[] {
  const r = Math.max(10, Math.min(dist(vertex, p1), dist(vertex, p2)) * 0.6);
  let a1 = Math.atan2(p1.y - vertex.y, p1.x - vertex.x);
  const a2 = Math.atan2(p2.y - vertex.y, p2.x - vertex.x);
  let sweep = a2 - a1;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep < -Math.PI) sweep += 2 * Math.PI;
  if (Math.abs(sweep) < 1e-6) throw new CadModifyError("اختر نقطتين باتجاهين مختلفين.");
  const arc = Array.from({ length: 25 }, (_, k) => pt(vertex.x + r * Math.cos(a1 + sweep * k / 24), vertex.y + r * Math.sin(a1 + sweep * k / 24)));
  a1 += sweep / 2;
  const label = pt(vertex.x + (r + 6) * Math.cos(a1), vertex.y + (r + 6) * Math.sin(a1));
  const value = Math.abs(sweep) * 180 / Math.PI;
  return [
    { id: nextId(), type: "arc", points: checked(arc), layer },
    { id: nextId(), type: "text", points: [label, pt(label.x, label.y - textHeight)], layer, text: value.toFixed(1) + "°" }
  ];
}

/** Diameter dimension through the centre of a circle, with a Ø label. */
export function diameterDimension(circle: Shape, layer: string, nextId: () => number, textHeight = 12): Shape[] {
  if (circle.type !== "circle") throw new CadModifyError("بُعد القطر يعمل على الدوائر.");
  const c = circle.points[0], r = dist(c, circle.points[circle.points.length - 1]);
  return [
    { id: nextId(), type: "dimension", points: [pt(c.x - r, c.y), pt(c.x + r, c.y)], layer },
    { id: nextId(), type: "text", points: [pt(c.x + r + 4, c.y - 4), pt(c.x + r + 4, c.y - 4 - textHeight)], layer, text: "Ø" + (2 * r).toFixed(1) }
  ];
}

/** Leader: line from the pointed spot to the label, a small arrowhead and the label text. */
export function leaderShapes(target: CadPoint, labelAt: CadPoint, text: string, layer: string, nextId: () => number, textHeight = 12): Shape[] {
  const len = dist(target, labelAt);
  if (len < 1) throw new CadModifyError("حرّك الماوس بعيداً عن النقطة المشار إليها.");
  const ux = (labelAt.x - target.x) / len, uy = (labelAt.y - target.y) / len, head = Math.min(8, len / 3);
  const left = pt(target.x + head * (ux * Math.cos(0.4) - uy * Math.sin(0.4)), target.y + head * (uy * Math.cos(0.4) + ux * Math.sin(0.4)));
  const right = pt(target.x + head * (ux * Math.cos(-0.4) - uy * Math.sin(-0.4)), target.y + head * (uy * Math.cos(-0.4) + ux * Math.sin(-0.4)));
  return [
    { id: nextId(), type: "line", points: [pt(target.x, target.y), pt(labelAt.x, labelAt.y)], layer },
    { id: nextId(), type: "poly", points: [pt(target.x, target.y), left, right], layer },
    { id: nextId(), type: "text", points: [pt(labelAt.x + 3, labelAt.y), pt(labelAt.x + 3, labelAt.y - textHeight)], layer, text }
  ];
}

/** Table grid: rows × columns cells as lines from the top-left corner. */
export function tableShapes(origin: CadPoint, rows: number, columns: number, cellWidth: number, cellHeight: number, layer: string, nextId: () => number): Shape[] {
  if (!Number.isInteger(rows) || !Number.isInteger(columns) || rows < 1 || columns < 1 || rows > 50 || columns > 20) throw new CadModifyError("الجدول من 1 إلى 50 صفاً و1 إلى 20 عموداً.");
  if (!(cellWidth > 0 && cellHeight > 0)) throw new CadModifyError("أبعاد الخلية يجب أن تكون أكبر من صفر.");
  const w = columns * cellWidth, h = rows * cellHeight, out: Shape[] = [];
  for (let r = 0; r <= rows; r++) out.push({ id: nextId(), type: "line", points: [pt(origin.x, origin.y + r * cellHeight), pt(origin.x + w, origin.y + r * cellHeight)], layer });
  for (let c = 0; c <= columns; c++) out.push({ id: nextId(), type: "line", points: [pt(origin.x + c * cellWidth, origin.y), pt(origin.x + c * cellWidth, origin.y + h)], layer });
  return out;
}

/** Removes zero-length / degenerate shapes and reports how many were removed. */
export function cleanDrawing(shapes: Shape[]): { shapes: Shape[]; removed: number } {
  const kept = shapes.filter(shape => shape.type === "text" || shape.points.some(p => dist(p, shape.points[0]) > EPS));
  return { shapes: kept, removed: shapes.length - kept.length };
}
