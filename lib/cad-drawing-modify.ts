import { maxOf, minOf } from "./array-bounds";
import type { CadEditableShape, CadPoint } from "./cad-drawing-geometry";
import { cadTextCorners, cadTextFrame, cadTextPoints, cadTextWidth } from "./cad-text";

/**
 * Drafting modify commands for BELORA Draft: Mirror, Offset and Trim.
 * All coordinates are millimetres in the drawing's SVG space (y grows downwards).
 * Arcs and freehand pen strokes are stored as polylines, so they are treated as open polylines here.
 */

const MAX_COORDINATE = 10000000;
const EPS = 1e-9;

export class CadModifyError extends Error {}

function assertSupported(points: CadPoint[]): CadPoint[] {
  if (points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) || Math.abs(p.x) > MAX_COORDINATE || Math.abs(p.y) > MAX_COORDINATE)) {
    throw new CadModifyError("النتيجة تتجاوز حدود إحداثيات الرسم المسموحة (±10000000 mm).");
  }
  return points;
}

function rectCorners(shape: CadEditableShape): CadPoint[] {
  const [a, b] = [shape.points[0], shape.points[shape.points.length - 1]];
  const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x), minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
  return [{ x: minX, y: minY }, { x: maxX, y: minY }, { x: maxX, y: maxY }, { x: minX, y: maxY }];
}

/* ---------------------------------------------------------------- Mirror */

export type CadMirrorAxis = "vertical" | "horizontal";

/**
 * Mirrors the selected shapes about a vertical or horizontal axis through the centre of the selection.
 * With keepOriginal the mirrored shapes are added as copies (new ids from nextId upwards), otherwise they replace the originals.
 */
export function mirrorCadSelection(
  shapes: CadEditableShape[],
  selectedIds: number[],
  axis: CadMirrorAxis,
  options: { keepOriginal: boolean; nextId: number }
): { shapes: CadEditableShape[]; resultIds: number[] } {
  const ids = new Set(selectedIds);
  const selected = shapes.filter(shape => ids.has(shape.id));
  if (!selected.length) return { shapes, resultIds: [] };
  const all = selected.flatMap(shape => shape.type === "rect" ? rectCorners(shape) : shape.type === "circle" ? circleBounds(shape)
    : shape.type === "text" ? cadTextCorners(shape.points, shape.text ?? "") : shape.points);
  const minX = minOf(all.map(p => p.x)), maxX = maxOf(all.map(p => p.x));
  const minY = minOf(all.map(p => p.y)), maxY = maxOf(all.map(p => p.y));
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const reflect = (p: CadPoint): CadPoint => axis === "vertical" ? { x: 2 * cx - p.x, y: p.y } : { x: p.x, y: 2 * cy - p.y };
  const mirrored = selected.map((shape, index) => ({
    ...shape,
    id: options.keepOriginal ? options.nextId + index : shape.id,
    points: assertSupported(shape.type === "text" ? mirrorText(shape, axis, reflect) : shape.points.map(reflect))
  }));
  if (options.keepOriginal) return { shapes: [...shapes, ...mirrored], resultIds: mirrored.map(shape => shape.id) };
  const byId = new Map(mirrored.map(shape => [shape.id, shape]));
  return { shapes: shapes.map(shape => byId.get(shape.id) ?? shape), resultIds: mirrored.map(shape => shape.id) };
}

/** Mirrors a text's position but keeps it readable (like AutoCAD with MIRRTEXT = 0). */
function mirrorText(shape: CadEditableShape, axis: CadMirrorAxis, reflect: (p: CadPoint) => CadPoint): CadPoint[] {
  const { anchor, height, rotation } = cadTextFrame(shape.points);
  const angle = rotation * Math.PI / 180;
  const corner = axis === "vertical"
    ? { x: anchor.x + Math.cos(angle) * cadTextWidth(shape.text ?? "", height), y: anchor.y - Math.sin(angle) * cadTextWidth(shape.text ?? "", height) }
    : { x: anchor.x - Math.sin(angle) * height, y: anchor.y - Math.cos(angle) * height };
  return cadTextPoints(reflect(corner), height, -rotation);
}

function circleBounds(shape: CadEditableShape): CadPoint[] {
  const [c, e] = [shape.points[0], shape.points[shape.points.length - 1]];
  const r = Math.hypot(e.x - c.x, e.y - c.y);
  return [{ x: c.x - r, y: c.y - r }, { x: c.x + r, y: c.y + r }];
}

/* ---------------------------------------------------------------- Offset */

function cross(a: CadPoint, b: CadPoint, p: CadPoint): number {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
}

function unitNormal(a: CadPoint, b: CadPoint): CadPoint {
  const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
  if (length < EPS) throw new CadModifyError("لا يمكن إزاحة ضلع طوله صفر.");
  return { x: -dy / length, y: dx / length };
}

function lineIntersection(a1: CadPoint, a2: CadPoint, b1: CadPoint, b2: CadPoint): CadPoint | null {
  const d = (a2.x - a1.x) * (b2.y - b1.y) - (a2.y - a1.y) * (b2.x - b1.x);
  if (Math.abs(d) < EPS) return null;
  const t = ((b1.x - a1.x) * (b2.y - b1.y) - (b1.y - a1.y) * (b2.x - b1.x)) / d;
  return { x: a1.x + t * (a2.x - a1.x), y: a1.y + t * (a2.y - a1.y) };
}

function pointInPolygon(points: CadPoint[], p: CadPoint): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function signedArea(points: CadPoint[]): number {
  return points.reduce((sum, p, i) => { const n = points[(i + 1) % points.length]; return sum + p.x * n.y - n.x * p.y; }, 0) / 2;
}

/** Shifts every segment of a polyline along its left normal (scaled by signedDistance) and joins neighbours at their intersections (mitre joins). */
function offsetPolyline(points: CadPoint[], signedDistance: number, closed: boolean): CadPoint[] {
  const count = points.length;
  const segments: Array<[CadPoint, CadPoint]> = [];
  const edgeCount = closed ? count : count - 1;
  for (let i = 0; i < edgeCount; i++) {
    const a = points[i], b = points[(i + 1) % count];
    const n = unitNormal(a, b);
    segments.push([{ x: a.x + n.x * signedDistance, y: a.y + n.y * signedDistance }, { x: b.x + n.x * signedDistance, y: b.y + n.y * signedDistance }]);
  }
  const result: CadPoint[] = [];
  for (let i = 0; i < count; i++) {
    if (!closed && i === 0) { result.push(segments[0][0]); continue; }
    if (!closed && i === count - 1) { result.push(segments[segments.length - 1][1]); continue; }
    const previous = segments[(i - 1 + segments.length) % segments.length];
    const next = segments[i % segments.length];
    result.push(lineIntersection(previous[0], previous[1], next[0], next[1]) ?? next[0]);
  }
  return result;
}

function nearestSegmentIndex(points: CadPoint[], p: CadPoint, closed: boolean): number {
  let best = 0, bestDistance = Infinity;
  const edgeCount = closed ? points.length : points.length - 1;
  for (let i = 0; i < edgeCount; i++) {
    const distance = distanceToSegment(p, points[i], points[(i + 1) % points.length]);
    if (distance < bestDistance) { bestDistance = distance; best = i; }
  }
  return best;
}

function distanceToSegment(p: CadPoint, a: CadPoint, b: CadPoint): number {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Creates a parallel copy of a shape at `distance` mm on the side of `side` (the point the user clicked).
 * Lines, rectangles, circles, closed polygons and open polylines (arcs, pen strokes) are supported; dimensions are not.
 */
export function offsetCadShape(shape: CadEditableShape, distance: number, side: CadPoint, newId: number): CadEditableShape {
  if (!Number.isFinite(distance) || distance <= 0 || distance > MAX_COORDINATE) throw new CadModifyError("مسافة الإزاحة يجب أن تكون رقماً أكبر من صفر.");
  const points = shape.points;
  if (points.length < 2) throw new CadModifyError("العنصر لا يحتوي على نقاط كافية للإزاحة.");

  if (shape.type === "dimension") throw new CadModifyError("لا يمكن إزاحة خطوط القياس. أزح الخط الأصلي ثم أعد القياس.");
  if (shape.type === "text") throw new CadModifyError("لا يمكن إزاحة النصوص إزاحة موازية. استخدم النسخ (Ctrl+D) ثم حرّك النسخة.");

  if (shape.type === "line") {
    const [a, b] = [points[0], points[points.length - 1]];
    const sign = Math.sign(cross(a, b, side));
    if (!sign) throw new CadModifyError("انقر على أحد جانبي الخط لتحديد اتجاه الإزاحة.");
    const n = unitNormal(a, b);
    const shift = (p: CadPoint) => ({ x: p.x + n.x * distance * sign, y: p.y + n.y * distance * sign });
    return { ...shape, id: newId, points: assertSupported([shift(a), shift(b)]) };
  }

  if (shape.type === "rect") {
    const [tl, , br] = rectCorners(shape);
    const inside = side.x > tl.x && side.x < br.x && side.y > tl.y && side.y < br.y;
    const d = inside ? -distance : distance;
    const next = [{ x: tl.x - d, y: tl.y - d }, { x: br.x + d, y: br.y + d }];
    if (next[1].x - next[0].x <= 0 || next[1].y - next[0].y <= 0) throw new CadModifyError("مسافة الإزاحة للداخل أكبر من نصف عرض المستطيل أو ارتفاعه.");
    return { ...shape, id: newId, points: assertSupported(next) };
  }

  if (shape.type === "circle") {
    const [c, e] = [points[0], points[points.length - 1]];
    const r = Math.hypot(e.x - c.x, e.y - c.y);
    if (r < EPS) throw new CadModifyError("نصف قطر الدائرة صفر.");
    const radius = Math.hypot(side.x - c.x, side.y - c.y) > r ? r + distance : r - distance;
    if (radius <= 0) throw new CadModifyError("مسافة الإزاحة للداخل أكبر من نصف قطر الدائرة.");
    const ux = (e.x - c.x) / r, uy = (e.y - c.y) / r;
    return { ...shape, id: newId, points: assertSupported([c, { x: c.x + ux * radius, y: c.y + uy * radius }]) };
  }

  if (shape.type === "poly") {
    if (points.length < 3) throw new CadModifyError("المضلع يحتاج ثلاث نقاط على الأقل.");
    const outward = !pointInPolygon(points, side);
    // Left normal points outward for a clockwise ring in y-down space (negative signed area).
    const leftIsOutward = signedArea(points) < 0;
    const signed = (outward === leftIsOutward) ? distance : -distance;
    const result = offsetPolyline(points, signed, true);
    // An inward offset that is too large flips edges: every offset edge must keep its original direction.
    const flipped = points.some((a, i) => {
      const b = points[(i + 1) % points.length], na = result[i], nb = result[(i + 1) % result.length];
      return (b.x - a.x) * (nb.x - na.x) + (b.y - a.y) * (nb.y - na.y) <= 0;
    });
    if (flipped) throw new CadModifyError("مسافة الإزاحة للداخل أكبر مما يسمح به المضلع.");
    return { ...shape, id: newId, points: assertSupported(result) };
  }

  // Open polylines: arcs and pen strokes. The side is decided by the segment nearest to the clicked point.
  const cleaned = points.filter((p, i) => i === 0 || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > EPS);
  if (cleaned.length < 2) throw new CadModifyError("الخط لا يحتوي على نقاط كافية للإزاحة.");
  const index = nearestSegmentIndex(cleaned, side, false);
  const sign = Math.sign(cross(cleaned[index], cleaned[index + 1], side));
  if (!sign) throw new CadModifyError("انقر على أحد جانبي الخط لتحديد اتجاه الإزاحة.");
  return { ...shape, id: newId, points: assertSupported(offsetPolyline(cleaned, distance * sign, false)) };
}

/* ---------------------------------------------------------------- Trim */

type Segment = [CadPoint, CadPoint];

function edgesOf(shape: CadEditableShape): { segments: Segment[]; circle?: { c: CadPoint; r: number } } {
  const p = shape.points;
  if (p.length < 2) return { segments: [] };
  if (shape.type === "circle") {
    const [c, e] = [p[0], p[p.length - 1]];
    return { segments: [], circle: { c, r: Math.hypot(e.x - c.x, e.y - c.y) } };
  }
  if (shape.type === "rect") {
    const c = rectCorners(shape);
    return { segments: c.map((a, i) => [a, c[(i + 1) % 4]] as Segment) };
  }
  if (shape.type === "line" || shape.type === "dimension") return { segments: [[p[0], p[p.length - 1]]] };
  if (shape.type === "text") return { segments: [] };
  const segments: Segment[] = p.slice(1).map((b, i) => [p[i], b] as Segment);
  if (shape.type === "poly" && p.length >= 3) segments.push([p[p.length - 1], p[0]]);
  return { segments };
}

/** Parameters t in [0,1] where segment a→b crosses segment c→d. */
function segmentHits(a: CadPoint, b: CadPoint, c: CadPoint, d: CadPoint): number[] {
  const r = { x: b.x - a.x, y: b.y - a.y }, s = { x: d.x - c.x, y: d.y - c.y };
  const denominator = r.x * s.y - r.y * s.x;
  if (Math.abs(denominator) < EPS) return [];
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / denominator;
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / denominator;
  return t >= -EPS && t <= 1 + EPS && u >= -EPS && u <= 1 + EPS ? [Math.max(0, Math.min(1, t))] : [];
}

function circleHits(a: CadPoint, b: CadPoint, center: CadPoint, radius: number): number[] {
  const dx = b.x - a.x, dy = b.y - a.y, fx = a.x - center.x, fy = a.y - center.y;
  const A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - radius * radius;
  const discriminant = B * B - 4 * A * C;
  if (A < EPS || discriminant < 0) return [];
  const root = Math.sqrt(discriminant);
  return [(-B - root) / (2 * A), (-B + root) / (2 * A)].filter(t => t >= -EPS && t <= 1 + EPS).map(t => Math.max(0, Math.min(1, t)));
}

/**
 * Trims the part of a line, arc or pen stroke that lies between the two cutting edges nearest to `pick`.
 * Every other shape in `cuttingShapes` acts as a cutting edge (AutoCAD-style "select all" trim).
 * Returns the remaining pieces: the first keeps the original id, a second piece gets `newId`.
 * Closed shapes (rectangles, circles, polygons) and dimensions cannot be trimmed.
 */
export function trimCadShape(
  target: CadEditableShape,
  cuttingShapes: CadEditableShape[],
  pick: CadPoint,
  newId: number
): CadEditableShape[] {
  if (target.type === "rect" || target.type === "circle" || target.type === "poly" || target.type === "dimension" || target.type === "text") {
    throw new CadModifyError("القص يعمل حالياً على الخطوط والأقواس والخطوط الحرة فقط.");
  }
  const points = target.type === "line" ? [target.points[0], target.points[target.points.length - 1]] : target.points;
  if (points.length < 2) throw new CadModifyError("العنصر لا يحتوي على نقاط كافية.");

  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  const total = lengths.reduce((sum, value) => sum + value, 0);
  if (total < EPS) throw new CadModifyError("طول العنصر صفر.");
  const starts: number[] = [];
  lengths.reduce((sum, value, i) => { starts[i] = sum; return sum + value; }, 0);

  // Distances along the target (mm from its start) where other shapes cross it.
  const cuts: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    for (const other of cuttingShapes) {
      if (other.id === target.id) continue;
      const { segments, circle } = edgesOf(other);
      const hits = circle ? circleHits(a, b, circle.c, circle.r) : segments.flatMap(([c, d]) => segmentHits(a, b, c, d));
      for (const t of hits) cuts.push(starts[i] + t * lengths[i]);
    }
  }

  // Position of the pick along the target.
  let pickAt = 0, best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((pick.x - a.x) * dx + (pick.y - a.y) * dy) / l2)) : 0;
    const distance = Math.hypot(pick.x - (a.x + t * dx), pick.y - (a.y + t * dy));
    if (distance < best) { best = distance; pickAt = starts[i] + t * lengths[i]; }
  }

  const tolerance = Math.max(1e-6, total * 1e-9);
  const interior = cuts.filter(c => c > tolerance && c < total - tolerance);
  if (!interior.length) throw new CadModifyError("لا يوجد عنصر يقطع هذا الخط، فلا يوجد جزء لقصّه.");
  const lower = Math.max(0, ...interior.filter(c => c < pickAt - tolerance));
  const upperCandidates = interior.filter(c => c > pickAt + tolerance);
  const upper = upperCandidates.length ? minOf(upperCandidates) : total;

  const pointAt = (distance: number): CadPoint => {
    for (let i = 0; i < lengths.length; i++) {
      if (distance <= starts[i] + lengths[i] + EPS) {
        const t = lengths[i] ? (distance - starts[i]) / lengths[i] : 0;
        return { x: points[i].x + t * (points[i + 1].x - points[i].x), y: points[i].y + t * (points[i + 1].y - points[i].y) };
      }
    }
    return points[points.length - 1];
  };
  const slice = (from: number, to: number): CadPoint[] => {
    const inner = points.filter((_, i) => i > 0 && i < points.length - 1 && starts[i] > from + EPS && starts[i] < to - EPS);
    return [pointAt(from), ...inner, pointAt(to)];
  };

  const pieces: CadEditableShape[] = [];
  if (lower > tolerance) pieces.push({ ...target, points: assertSupported(slice(0, lower)) });
  if (upper < total - tolerance) pieces.push({ ...target, id: pieces.length ? newId : target.id, points: assertSupported(slice(upper, total)) });
  return pieces;
}
