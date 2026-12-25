// Parametric constraints for the Draft board: a small position-based solver that keeps lines horizontal,
// vertical, of a given length, parallel/perpendicular/equal, points coincident or fixed, circle radii and
// rectangle sizes. Pinned points (fixed constraints, or the point being dragged) never move.

type Point = { x: number; y: number };
export type ConstraintShape = { id: number; type: string; points: Point[] };
export type PointRef = { id: number; i: number };

export type CadConstraint =
  | { id: string; type: "horizontal" | "vertical"; line: number }
  | { id: string; type: "length"; line: number; value: number }
  | { id: string; type: "parallel" | "perpendicular" | "equal"; lines: [number, number] }
  | { id: string; type: "coincident"; points: [PointRef, PointRef] }
  | { id: string; type: "fixed"; point: PointRef; x: number; y: number }
  | { id: string; type: "radius"; circle: number; value: number }
  | { id: string; type: "width" | "height"; rect: number; value: number }
  | { id: string; type: "collinear"; lines: [number, number] }
  | { id: string; type: "concentric" | "equalRadius"; circles: [number, number] }
  | { id: string; type: "tangent"; line: number; circle: number }
  | { id: string; type: "angle"; lines: [number, number]; value: number }
  | { id: string; type: "distance"; points: [PointRef, PointRef]; value: number }
  | { id: string; type: "symmetric"; points: [PointRef, PointRef]; line: number };

export const CONSTRAINT_LABELS: Record<CadConstraint["type"], string> = {
  horizontal: "أفقي", vertical: "عمودي", length: "طول", parallel: "توازي", perpendicular: "تعامد",
  equal: "تساوي الطول", coincident: "تطابق نقطتين", fixed: "تثبيت نقطة", radius: "نصف قطر", width: "عرض", height: "ارتفاع",
  collinear: "على استقامة وحدة", concentric: "نفس المركز", equalRadius: "تساوي نصف القطر", tangent: "مماس", angle: "زاوية", distance: "مسافة", symmetric: "تناظر"
};

const MAX_ITERATIONS = 200;
const TOLERANCE = 0.01;

/** Shapes a constraint refers to. */
export function constraintShapeIds(constraint: CadConstraint): number[] {
  switch (constraint.type) {
    case "horizontal": case "vertical": case "length": return [constraint.line];
    case "parallel": case "perpendicular": case "equal": return [...constraint.lines];
    case "coincident": return constraint.points.map(ref => ref.id);
    case "fixed": return [constraint.point.id];
    case "radius": return [constraint.circle];
    case "width": case "height": return [constraint.rect];
    case "collinear": case "angle": return [...constraint.lines];
    case "concentric": case "equalRadius": return [...constraint.circles];
    case "tangent": return [constraint.line, constraint.circle];
    case "distance": return constraint.points.map(ref => ref.id);
    case "symmetric": return [...constraint.points.map(ref => ref.id), constraint.line];
  }
}

/** Drops constraints whose shapes no longer exist (or changed type). */
export function pruneConstraints(constraints: CadConstraint[], shapes: ConstraintShape[]): CadConstraint[] {
  const byId = new Map(shapes.map(shape => [shape.id, shape]));
  return constraints.filter(constraint => {
    const kinds: Record<string, string[]> = { horizontal: ["line"], vertical: ["line"], length: ["line"], parallel: ["line"], perpendicular: ["line"], equal: ["line"], radius: ["circle"], width: ["rect"], height: ["rect"], collinear: ["line"], angle: ["line"], concentric: ["circle"], equalRadius: ["circle"] };
    return constraintShapeIds(constraint).every(id => {
      const shape = byId.get(id);
      if (!shape) return false;
      const allowed = kinds[constraint.type];
      return !allowed || allowed.includes(shape.type);
    }) && (constraint.type !== "tangent" || (byId.get(constraint.line)?.type === "line" && byId.get(constraint.circle)?.type === "circle"))
      && (constraint.type !== "symmetric" || byId.get(constraint.line)?.type === "line")
      && ((constraint.type !== "coincident" && constraint.type !== "distance" && constraint.type !== "symmetric") || constraint.points.every(ref => (byId.get(ref.id)?.points.length ?? 0) > ref.i))
      && (constraint.type !== "fixed" || (byId.get(constraint.point.id)?.points.length ?? 0) > constraint.point.i);
  });
}

const key = (ref: PointRef) => ref.id + ":" + ref.i;

/**
 * Solves the constraints by repeated projection. Returns the adjusted shapes and the constraints still not
 * satisfied (conflicting or over-constrained). Input shapes are not mutated.
 */
export function solveConstraints<T extends ConstraintShape>(shapes: T[], constraints: CadConstraint[], pinned: PointRef[] = []): { shapes: T[]; unsatisfied: string[] } {
  if (!constraints.length) return { shapes, unsatisfied: [] };
  const work = new Map<number, Point[]>();
  const involved = new Set(constraints.flatMap(constraintShapeIds));
  for (const shape of shapes) if (involved.has(shape.id)) work.set(shape.id, shape.points.map(point => ({ ...point })));
  const pin = new Set(pinned.map(key));
  for (const constraint of constraints) if (constraint.type === "fixed") pin.add(key(constraint.point));
  const get = (ref: PointRef) => work.get(ref.id)?.[ref.i];
  const free = (ref: PointRef) => !pin.has(key(ref));
  // Rigid shapes: moving one corner of a rect along one axis keeps its other corner; circles keep centre.
  const moveTo = (ref: PointRef, x: number, y: number) => { const point = get(ref); if (point && free(ref)) { point.x = x; point.y = y; } };

  const radiusOf = (p: Point[]) => Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y);
  const mirror = (p: Point, a: Point, b: Point) => {
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
    return { x: 2 * (a.x + dx * t) - p.x, y: 2 * (a.y + dy * t) - p.y };
  };
  /** Moves a whole shape (all its points) if none of them is pinned. */
  const translate = (id: number, dx: number, dy: number) => {
    const points = work.get(id);
    if (!points || points.some((_, i) => !free({ id, i }))) return false;
    for (const q of points) { q.x += dx; q.y += dy; }
    return true;
  };
  const residual = (constraint: CadConstraint): number => {
    const line = (id: number) => { const p = work.get(id); return p ? { a: p[0], b: p[1], dx: p[1].x - p[0].x, dy: p[1].y - p[0].y, len: Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) } : null; };
    switch (constraint.type) {
      case "horizontal": { const l = line(constraint.line); return l ? Math.abs(l.dy) : 0; }
      case "vertical": { const l = line(constraint.line); return l ? Math.abs(l.dx) : 0; }
      case "length": { const l = line(constraint.line); return l ? Math.abs(l.len - constraint.value) : 0; }
      case "equal": { const a = line(constraint.lines[0]), b = line(constraint.lines[1]); return a && b ? Math.abs(a.len - b.len) : 0; }
      case "parallel": case "perpendicular": {
        const a = line(constraint.lines[0]), b = line(constraint.lines[1]);
        if (!a || !b || !a.len || !b.len) return 0;
        const cross = (a.dx * b.dy - a.dy * b.dx) / (a.len * b.len), dot = (a.dx * b.dx + a.dy * b.dy) / (a.len * b.len);
        return Math.abs(constraint.type === "parallel" ? cross : dot) * Math.min(a.len, b.len);
      }
      case "coincident": { const p = get(constraint.points[0]), q = get(constraint.points[1]); return p && q ? Math.hypot(p.x - q.x, p.y - q.y) : 0; }
      case "fixed": { const p = get(constraint.point); return p ? Math.hypot(p.x - constraint.x, p.y - constraint.y) : 0; }
      case "radius": { const p = work.get(constraint.circle); return p ? Math.abs(Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) - constraint.value) : 0; }
      case "width": { const p = work.get(constraint.rect); return p ? Math.abs(Math.abs(p[1].x - p[0].x) - constraint.value) : 0; }
      case "height": { const p = work.get(constraint.rect); return p ? Math.abs(Math.abs(p[1].y - p[0].y) - constraint.value) : 0; }
      case "collinear": {
        const a = line(constraint.lines[0]), b = line(constraint.lines[1]);
        if (!a || !b || !a.len) return 0;
        const off = (q: Point) => Math.abs((q.x - a.a.x) * a.dy - (q.y - a.a.y) * a.dx) / a.len;
        return off(b.a) + off(b.b);
      }
      case "concentric": { const p = work.get(constraint.circles[0]), q = work.get(constraint.circles[1]); return p && q ? Math.hypot(p[0].x - q[0].x, p[0].y - q[0].y) : 0; }
      case "equalRadius": { const p = work.get(constraint.circles[0]), q = work.get(constraint.circles[1]); return p && q ? Math.abs(radiusOf(p) - radiusOf(q)) : 0; }
      case "tangent": {
        const l = line(constraint.line), c = work.get(constraint.circle);
        if (!l || !c || !l.len) return 0;
        return Math.abs(Math.abs((c[0].x - l.a.x) * l.dy - (c[0].y - l.a.y) * l.dx) / l.len - radiusOf(c));
      }
      case "angle": {
        const a = line(constraint.lines[0]), b = line(constraint.lines[1]);
        if (!a || !b || !a.len || !b.len) return 0;
        const between = Math.abs(Math.atan2(a.dx * b.dy - a.dy * b.dx, a.dx * b.dx + a.dy * b.dy)) * 180 / Math.PI;
        const want = ((constraint.value % 180) + 180) % 180;
        return Math.min(Math.abs(between - want), Math.abs(180 - between - want)) * Math.PI / 180 * Math.min(a.len, b.len);
      }
      case "distance": { const p = get(constraint.points[0]), q = get(constraint.points[1]); return p && q ? Math.abs(Math.hypot(p.x - q.x, p.y - q.y) - constraint.value) : 0; }
      case "symmetric": {
        const p = get(constraint.points[0]), q = get(constraint.points[1]), l = line(constraint.line);
        if (!p || !q || !l || !l.len) return 0;
        const m = mirror(p, l.a, l.b); return Math.hypot(m.x - q.x, m.y - q.y);
      }
    }
  };

  // Sets the length of segment a–b to `length`, sharing the move between free ends.
  const setLength = (aRef: PointRef, bRef: PointRef, length: number) => {
    const a = get(aRef), b = get(bRef);
    if (!a || !b) return;
    const dx = b.x - a.x, dy = b.y - a.y, current = Math.hypot(dx, dy);
    const ux = current > 1e-9 ? dx / current : 1, uy = current > 1e-9 ? dy / current : 0;
    const delta = length - current, fa = free(aRef), fb = free(bRef);
    if (fa && fb) { a.x -= ux * delta / 2; a.y -= uy * delta / 2; b.x += ux * delta / 2; b.y += uy * delta / 2; }
    else if (fb) { b.x = a.x + ux * length; b.y = a.y + uy * length; }
    else if (fa) { a.x = b.x - ux * length; a.y = b.y - uy * length; }
  };
  // Rotates segment a–b to `angle`, about its midpoint (or about a pinned end).
  const setAngle = (aRef: PointRef, bRef: PointRef, angle: number) => {
    const a = get(aRef), b = get(bRef);
    if (!a || !b) return;
    const length = Math.hypot(b.x - a.x, b.y - a.y), ux = Math.cos(angle), uy = Math.sin(angle);
    const fa = free(aRef), fb = free(bRef);
    if (fa && fb) { const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; a.x = mx - ux * length / 2; a.y = my - uy * length / 2; b.x = mx + ux * length / 2; b.y = my + uy * length / 2; }
    else if (fb) { b.x = a.x + ux * length; b.y = a.y + uy * length; }
    else if (fa) { a.x = b.x - ux * length; a.y = b.y - uy * length; }
  };
  const lineRefs = (id: number): [PointRef, PointRef] => [{ id, i: 0 }, { id, i: 1 }];
  const lineAngle = (id: number) => { const p = work.get(id)!; return Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x); };
  const lineLength = (id: number) => { const p = work.get(id)!; return Math.hypot(p[1].y - p[0].y, p[1].x - p[0].x); };
  const lineFree = (id: number) => free({ id, i: 0 }) || free({ id, i: 1 });
  // Nearest of the two directions (θ, θ+π) to the current one, so lines don't flip.
  const nearest = (target: number, current: number) => {
    let best = target, diff = Infinity;
    for (const candidate of [target, target + Math.PI, target - Math.PI]) {
      const d = Math.abs(Math.atan2(Math.sin(candidate - current), Math.cos(candidate - current)));
      if (d < diff) { diff = d; best = candidate; }
    }
    return best;
  };

  const project = (constraint: CadConstraint) => {
    switch (constraint.type) {
      case "horizontal": case "vertical": {
        const [aRef, bRef] = lineRefs(constraint.line);
        const target = constraint.type === "horizontal" ? 0 : Math.PI / 2;
        if (work.get(constraint.line)) setAngle(aRef, bRef, nearest(target, lineAngle(constraint.line)));
        break;
      }
      case "length": if (work.get(constraint.line)) setLength(...lineRefs(constraint.line), constraint.value); break;
      case "equal": {
        const [l1, l2] = constraint.lines;
        if (!work.get(l1) || !work.get(l2)) break;
        const f1 = lineFree(l1), f2 = lineFree(l2);
        const target = f1 && f2 ? (lineLength(l1) + lineLength(l2)) / 2 : f1 ? lineLength(l2) : lineLength(l1);
        if (f1) setLength(...lineRefs(l1), target);
        if (f2) setLength(...lineRefs(l2), target);
        break;
      }
      case "parallel": case "perpendicular": {
        const [l1, l2] = constraint.lines;
        if (!work.get(l1) || !work.get(l2)) break;
        const offset = constraint.type === "parallel" ? 0 : Math.PI / 2;
        // The second line follows the first unless it can't move.
        if (lineFree(l2)) setAngle(...lineRefs(l2), nearest(lineAngle(l1) + offset, lineAngle(l2)));
        else if (lineFree(l1)) setAngle(...lineRefs(l1), nearest(lineAngle(l2) - offset, lineAngle(l1)));
        break;
      }
      case "coincident": {
        const [pRef, qRef] = constraint.points;
        const p = get(pRef), q = get(qRef);
        if (!p || !q) break;
        const fp = free(pRef), fq = free(qRef);
        if (fp && fq) { const x = (p.x + q.x) / 2, y = (p.y + q.y) / 2; moveTo(pRef, x, y); moveTo(qRef, x, y); }
        else if (fq) moveTo(qRef, p.x, p.y);
        else if (fp) moveTo(pRef, q.x, q.y);
        break;
      }
      case "fixed": { const p = get(constraint.point); if (p) { p.x = constraint.x; p.y = constraint.y; } break; }
      case "radius": {
        // The centre stays; only the rim point moves (unless it is pinned).
        const points = work.get(constraint.circle);
        if (!points) break;
        const [c, e] = points, d = Math.hypot(e.x - c.x, e.y - c.y), ux = d > 1e-9 ? (e.x - c.x) / d : 1, uy = d > 1e-9 ? (e.y - c.y) / d : 0;
        if (free({ id: constraint.circle, i: 1 })) { e.x = c.x + ux * constraint.value; e.y = c.y + uy * constraint.value; }
        else if (free({ id: constraint.circle, i: 0 })) { c.x = e.x - ux * constraint.value; c.y = e.y - uy * constraint.value; }
        break;
      }
      case "width": case "height": {
        const points = work.get(constraint.rect);
        if (!points) break;
        const axis = constraint.type === "width" ? "x" : "y";
        const a = points[0], b = points[1], sign = b[axis] >= a[axis] ? 1 : -1;
        const fa = free({ id: constraint.rect, i: 0 }), fb = free({ id: constraint.rect, i: 1 });
        if (fb) b[axis] = a[axis] + sign * constraint.value;
        else if (fa) a[axis] = b[axis] - sign * constraint.value;
        break;
      }
      case "collinear": {
        const [l1, l2] = constraint.lines, a = work.get(l1), b = work.get(l2);
        if (!a || !b) break;
        const [mover, base] = lineFree(l2) ? [l2, a] : lineFree(l1) ? [l1, b] : [null, null];
        if (mover === null || !base) break;
        const target = mover === l2 ? lineAngle(l1) : lineAngle(l2);
        setAngle(...lineRefs(mover), nearest(target, lineAngle(mover)));
        const m = work.get(mover)!, dx = base[1].x - base[0].x, dy = base[1].y - base[0].y, len = Math.hypot(dx, dy);
        if (!len) break;
        const nx = -dy / len, ny = dx / len, mid = { x: (m[0].x + m[1].x) / 2, y: (m[0].y + m[1].y) / 2 };
        const d = (mid.x - base[0].x) * nx + (mid.y - base[0].y) * ny;
        if (!translate(mover, -nx * d, -ny * d)) for (let i = 0; i < 2; i++) moveTo({ id: mover, i }, m[i].x - nx * d, m[i].y - ny * d);
        break;
      }
      case "concentric": {
        const [c1, c2] = constraint.circles, a = work.get(c1), b = work.get(c2);
        if (!a || !b) break;
        const dx = a[0].x - b[0].x, dy = a[0].y - b[0].y;
        if (!translate(c2, dx, dy)) translate(c1, -dx, -dy);
        break;
      }
      case "equalRadius": {
        const [c1, c2] = constraint.circles, a = work.get(c1), b = work.get(c2);
        if (!a || !b) break;
        const setR = (id: number, p: Point[], r: number) => { const d = radiusOf(p), ux = d > 1e-9 ? (p[1].x - p[0].x) / d : 1, uy = d > 1e-9 ? (p[1].y - p[0].y) / d : 0; if (free({ id, i: 1 })) { p[1].x = p[0].x + ux * r; p[1].y = p[0].y + uy * r; } };
        const fa = free({ id: c1, i: 1 }), fb = free({ id: c2, i: 1 }), target = fa && fb ? (radiusOf(a) + radiusOf(b)) / 2 : fa ? radiusOf(b) : radiusOf(a);
        setR(c1, a, target); setR(c2, b, target);
        break;
      }
      case "tangent": {
        const l = work.get(constraint.line), c = work.get(constraint.circle);
        if (!l || !c) break;
        const dx = l[1].x - l[0].x, dy = l[1].y - l[0].y, len = Math.hypot(dx, dy);
        if (!len) break;
        const nx = -dy / len, ny = dx / len, side = (c[0].x - l[0].x) * nx + (c[0].y - l[0].y) * ny, r = radiusOf(c);
        const err = Math.abs(side) - r, sgn = side >= 0 ? 1 : -1;
        // the line slides towards/away from the centre; if it can't, the circle moves
        if (!translate(constraint.line, nx * sgn * err, ny * sgn * err)) translate(constraint.circle, -nx * sgn * err, -ny * sgn * err);
        break;
      }
      case "angle": {
        const [l1, l2] = constraint.lines;
        if (!work.get(l1) || !work.get(l2)) break;
        const want = constraint.value * Math.PI / 180;
        const cur = Math.atan2(Math.sin(lineAngle(l2) - lineAngle(l1)), Math.cos(lineAngle(l2) - lineAngle(l1)));
        const sign = cur >= 0 ? 1 : -1;
        if (lineFree(l2)) setAngle(...lineRefs(l2), nearest(lineAngle(l1) + sign * want, lineAngle(l2)));
        else if (lineFree(l1)) setAngle(...lineRefs(l1), nearest(lineAngle(l2) - sign * want, lineAngle(l1)));
        break;
      }
      case "distance": setLength(constraint.points[0], constraint.points[1], constraint.value); break;
      case "symmetric": {
        const [pRef, qRef] = constraint.points, p = get(pRef), q = get(qRef), l = work.get(constraint.line);
        if (!p || !q || !l) break;
        if (free(qRef)) { const m = mirror(p, l[0], l[1]); moveTo(qRef, m.x, m.y); }
        else if (free(pRef)) { const m = mirror(q, l[0], l[1]); moveTo(pRef, m.x, m.y); }
        break;
      }
    }
  };

  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    for (const constraint of constraints) project(constraint);
    if (constraints.every(constraint => residual(constraint) <= TOLERANCE)) break;
  }
  const round = (value: number) => Math.round(value * 1000) / 1000;
  const result = shapes.map(shape => {
    const points = work.get(shape.id);
    return points ? { ...shape, points: points.map(point => ({ x: round(point.x), y: round(point.y) })) } : shape;
  });
  return { shapes: result, unsatisfied: constraints.filter(constraint => residual(constraint) > TOLERANCE * 10).map(constraint => constraint.id) };
}

/** A constraint before it gets its id (distributes over the union). */
export type NewCadConstraint = CadConstraint extends infer C ? (C extends CadConstraint ? Omit<C, "id"> : never) : never;
