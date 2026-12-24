import { maxOf, minOf } from "./array-bounds";
import { cadTextCorners } from "./cad-text";
export type CadPoint = { x: number; y: number };

export type CadShapeMetrics = {
  length?: number;
  width?: number;
  height?: number;
  radius?: number;
  diameter?: number;
  area?: number;
  perimeter?: number;
};

export function snapCadPoint(point: CadPoint, gridSize: number): CadPoint {
  const step = Number.isFinite(gridSize) && gridSize > 0 ? gridSize : 1;
  return {
    x: Math.round(point.x / step) * step,
    y: Math.round(point.y / step) * step
  };
}

/** Constrains a drafting endpoint to the dominant horizontal or vertical axis. */
export function constrainCadAngle(start: CadPoint, end: CadPoint, incrementDegrees = 15): CadPoint {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  const step = Number.isFinite(incrementDegrees) && incrementDegrees > 0 && incrementDegrees <= 180 ? incrementDegrees : 15;
  const angle = Math.atan2(dy, dx);
  const snapped = Math.round(angle / (step * Math.PI / 180)) * (step * Math.PI / 180);
  return { x: start.x + Math.cos(snapped) * length, y: start.y + Math.sin(snapped) * length };
}

export function constrainCadPoint(start: CadPoint, end: CadPoint): CadPoint {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  return Math.abs(dx) >= Math.abs(dy)
    ? { x: end.x, y: start.y }
    : { x: start.x, y: end.y };
}

export function getCadShapeMetrics(
  shape: { type: string; points: CadPoint[] }
): CadShapeMetrics {
  const points = shape.points;
  if (points.length < 2 || points.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y))) return {};

  const distance = (a: CadPoint, b: CadPoint) => Math.hypot(b.x - a.x, b.y - a.y);
  const [first, last] = [points[0], points[points.length - 1]];

  if (shape.type === "text") return { height: distance(first, last) };
  if (shape.type === "circle") {
    const radius = distance(first, last);
    return { radius, diameter: radius * 2, perimeter: 2 * Math.PI * radius, area: Math.PI * radius * radius };
  }

  if (shape.type === "rect") {
    const width = Math.abs(last.x - first.x);
    const height = Math.abs(last.y - first.y);
    return { width, height, perimeter: 2 * (width + height), area: width * height };
  }

  const closed = shape.type === "poly";
  const segments = points.slice(1).map((point, index) => distance(points[index], point));
  const perimeter = segments.reduce((sum, value) => sum + value, 0) + (closed ? distance(last, first) : 0);
  if (shape.type === "line" || shape.type === "dimension") return { length: distance(first, last) };
  if (shape.type === "poly" && points.length >= 3) {
    const twiceArea = points.reduce((sum, point, index) => {
      const next = points[(index + 1) % points.length];
      return sum + point.x * next.y - next.x * point.y;
    }, 0);
    return { perimeter, area: Math.abs(twiceArea) / 2 };
  }
  return { length: perimeter };
}


export type CadEditableShape = {
  id: number;
  type: "pen" | "line" | "rect" | "circle" | "arc" | "dimension" | "poly" | "text";
  text?: string;
  points: CadPoint[];
  layer: string;
};

function distanceToCadSegment(point: CadPoint, start: CadPoint, end: CadPoint): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (!lengthSquared) return Math.hypot(point.x - start.x, point.y - start.y);
  const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared));
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}

function cadShapeContainsPoint(shape: CadEditableShape, point: CadPoint, tolerance: number): boolean {
  const points = shape.points;
  if (points.length < 2) return false;
  if (shape.type === "text") {
    const corners = cadTextCorners(points, shape.text ?? "");
    let inside = false;
    for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
      const a = corners[i], b = corners[j];
      if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside || corners.some((start, index) => distanceToCadSegment(point, start, corners[(index + 1) % 4]) <= tolerance);
  }
  if (shape.type === "rect") {
    const [a, b] = points;
    const inside = point.x >= Math.min(a.x, b.x) && point.x <= Math.max(a.x, b.x) &&
      point.y >= Math.min(a.y, b.y) && point.y <= Math.max(a.y, b.y);
    const edges = [
      { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) },
      { x: Math.max(a.x, b.x), y: Math.min(a.y, b.y) },
      { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) },
      { x: Math.min(a.x, b.x), y: Math.max(a.y, b.y) }
    ];
    return inside || edges.some((start, index) => distanceToCadSegment(point, start, edges[(index + 1) % 4]) <= tolerance);
  }
  if (shape.type === "circle") {
    const [center, edge] = points;
    return Math.abs(Math.hypot(point.x - center.x, point.y - center.y) -
      Math.hypot(edge.x - center.x, edge.y - center.y)) <= tolerance;
  }
  for (let index = 1; index < points.length; index++) {
    if (distanceToCadSegment(point, points[index - 1], points[index]) <= tolerance) return true;
  }
  if (shape.type === "poly" && points.length >= 3) {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[i];
      const b = points[j];
      if ((a.y > point.y) !== (b.y > point.y) &&
          point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }
  return false;
}

/** Finds the top-most shape under the pointer across all visible layers. */
export function findCadShapeAtPoint(
  shapes: CadEditableShape[],
  point: CadPoint,
  hiddenLayers: string[] = [],
  tolerance = 10
): CadEditableShape | null {
  for (let index = shapes.length - 1; index >= 0; index--) {
    const shape = shapes[index];
    if (hiddenLayers.includes(shape.layer)) continue;
    if (cadShapeContainsPoint(shape, point, tolerance)) return shape;
  }
  return null;
}

function rectangleCorners(shape: CadEditableShape): CadPoint[] {
  const [a, b] = shape.points;
  const left = Math.min(a.x, b.x);
  const right = Math.max(a.x, b.x);
  const top = Math.min(a.y, b.y);
  const bottom = Math.max(a.y, b.y);
  return [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
}

/**
 * Rotates a selected group around its bounding-box center. Rectangles become
 * polygons so their rotated geometry remains visible instead of being axis-aligned again.
 */
export function rotateCadSelection(
  shapes: CadEditableShape[],
  selectedIds: number[],
  degrees: number
): CadEditableShape[] {
  if (!Number.isFinite(degrees) || degrees === 0 || selectedIds.length === 0) return shapes;
  const selected = shapes.filter(shape => selectedIds.includes(shape.id));
  if (!selected.length) return shapes;
  const allPoints = selected.flatMap(shape => shape.type === "rect" ? rectangleCorners(shape) : shape.points);
  if (!allPoints.length) return shapes;
  const minX = minOf(allPoints.map(point => point.x));
  const maxX = maxOf(allPoints.map(point => point.x));
  const minY = minOf(allPoints.map(point => point.y));
  const maxY = maxOf(allPoints.map(point => point.y));
  const center = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  const radians = degrees * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const rotate = (point: CadPoint): CadPoint => ({
    x: center.x + (point.x - center.x) * cos - (point.y - center.y) * sin,
    y: center.y + (point.x - center.x) * sin + (point.y - center.y) * cos
  });
  const ids = new Set(selectedIds);
  return shapes.map(shape => {
    if (!ids.has(shape.id)) return shape;
    const points = (shape.type === "rect" ? rectangleCorners(shape) : shape.points).map(rotate);
    return { ...shape, type: shape.type === "rect" ? "poly" : shape.type, points: assertCadCoordinatesSupported(points) };
  });
}


const MAX_CAD_COORDINATE = 10000000;

function assertCadCoordinatesSupported(points: CadPoint[]): CadPoint[] {
  if (points.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
    Math.abs(point.x) > MAX_CAD_COORDINATE || Math.abs(point.y) > MAX_CAD_COORDINATE)) {
    throw new RangeError("CAD property edit exceeds the supported coordinate range of ±10000000 mm.");
  }
  return points;
}

export type CadEditableProperty = "x" | "y" | "width" | "height" | "diameter" | "length";

/** Updates one supported CAD property and rejects results outside the persisted ±10000000 mm coordinate limit. */
export function updateCadShapeProperty<T extends CadEditableShape>(
  shape: T,
  property: CadEditableProperty,
  value: number
): T {
  if (!Number.isFinite(value)) throw new Error("CAD property must be a finite number.");
  const points = shape.points.map(point => ({ ...point }));
  if (points.length < 2 || points.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
    throw new Error("CAD shape geometry is invalid.");
  }

  if (property === "x" || property === "y") {
    const current = shape.type === "text"
      ? (property === "x" ? points[0].x : points[0].y)
      : minOf(points.map(point => property === "x" ? point.x : point.y));
    const delta = value - current;
    return { ...shape, points: assertCadCoordinatesSupported(points.map(point => property === "x"
      ? { ...point, x: point.x + delta }
      : { ...point, y: point.y + delta })) };
  }

  if (value <= 0) throw new Error("CAD dimensions must be greater than zero.");
  if (property === "height" && shape.type === "text") {
    const [anchor, up] = points;
    const current = Math.hypot(up.x - anchor.x, up.y - anchor.y);
    const ux = current > 0 ? (up.x - anchor.x) / current : 0;
    const uy = current > 0 ? (up.y - anchor.y) / current : -1;
    points[1] = { x: anchor.x + ux * value, y: anchor.y + uy * value };
    return { ...shape, points: assertCadCoordinatesSupported(points) };
  }
  if (property === "width" || property === "height") {
    if (shape.type !== "rect") throw new Error("Width and height edits require an unrotated rectangle.");
    const first = points[0];
    const last = points[points.length - 1];
    const current = property === "width" ? Math.abs(last.x - first.x) : Math.abs(last.y - first.y);
    const direction = (property === "width" ? last.x - first.x : last.y - first.y) < 0 ? -1 : 1;
    if (property === "width") last.x = first.x + direction * value;
    else last.y = first.y + direction * value;
    if (current === 0 && property === "width") last.x = first.x + value;
    if (current === 0 && property === "height") last.y = first.y + value;
    return { ...shape, points: assertCadCoordinatesSupported(points) };
  }

  if (property === "diameter") {
    if (shape.type !== "circle") throw new Error("Diameter edits require a circle.");
    const center = points[0];
    const edge = points[1];
    const radius = Math.hypot(edge.x - center.x, edge.y - center.y);
    const dx = radius > 0 ? (edge.x - center.x) / radius : 1;
    const dy = radius > 0 ? (edge.y - center.y) / radius : 0;
    points[1] = { x: center.x + dx * value / 2, y: center.y + dy * value / 2 };
    return { ...shape, points: assertCadCoordinatesSupported(points) };
  }

  if (property === "length") {
    if (shape.type !== "line" && shape.type !== "dimension") throw new Error("Length edits require a line or dimension.");
    const start = points[0];
    const end = points[1];
    const current = Math.hypot(end.x - start.x, end.y - start.y);
    const dx = current > 0 ? (end.x - start.x) / current : 1;
    const dy = current > 0 ? (end.y - start.y) / current : 0;
    points[1] = { x: start.x + dx * value, y: start.y + dy * value };
    return { ...shape, points: assertCadCoordinatesSupported(points) };
  }
  return shape;
}


export type CadSnapKind = "endpoint" | "midpoint" | "center";
export type CadSnapResult = { point: CadPoint; kind: CadSnapKind; shapeId: number; distance: number };

/** Returns the nearest visible drafting snap point within a world-unit tolerance. */
export function findCadSnapPoint(
  shapes: CadEditableShape[],
  cursor: CadPoint,
  tolerance: number,
  hiddenLayers: string[] = []
): CadSnapResult | null {
  if (!Number.isFinite(cursor.x) || !Number.isFinite(cursor.y) || !Number.isFinite(tolerance) || tolerance < 0) return null;
  let best: CadSnapResult | null = null;
  const consider = (shape: CadEditableShape, point: CadPoint, kind: CadSnapKind) => {
    const distance = Math.hypot(cursor.x - point.x, cursor.y - point.y);
    if (distance > tolerance || (best && distance >= best.distance)) return;
    best = { point, kind, shapeId: shape.id, distance };
  };
  for (const shape of shapes) {
    if (hiddenLayers.includes(shape.layer) || shape.points.length < 2) continue;
    const points = shape.points;
    if (shape.type === "circle") {
      consider(shape, points[0], "center");
      continue;
    }
    if (shape.type === "text") {
      consider(shape, points[0], "endpoint");
      continue;
    }
    const snapPoints = shape.type === "rect"
      ? (() => {
          const [a, b] = points;
          const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x);
          const top = Math.min(a.y, b.y), bottom = Math.max(a.y, b.y);
          return [{x:left,y:top},{x:right,y:top},{x:right,y:bottom},{x:left,y:bottom}];
        })()
      : points;
    for (const point of snapPoints) consider(shape, point, "endpoint");
    const segmentCount = shape.type === "poly" || shape.type === "rect" ? snapPoints.length : snapPoints.length - 1;
    for (let index = 0; index < segmentCount; index++) {
      const a = snapPoints[index], b = snapPoints[(index + 1) % snapPoints.length];
      consider(shape, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, "midpoint");
    }
  }
  return best;
}
