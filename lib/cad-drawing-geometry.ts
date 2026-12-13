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
