import { cadTextCorners } from "./cad-text";

type Shape = { id: number; type: string; points: { x: number; y: number }[]; text?: string };
export type CadBox = { minX: number; minY: number; maxX: number; maxY: number };

/** Bounding box of a drawing object (circles by radius, texts by their corners). */
export function shapeBox(s: Shape): CadBox | null {
  if (!s.points.length) return null;
  if (s.type === "circle" && s.points.length >= 2) {
    const c = s.points[0], e = s.points[s.points.length - 1], r = Math.hypot(e.x - c.x, e.y - c.y);
    return { minX: c.x - r, minY: c.y - r, maxX: c.x + r, maxY: c.y + r };
  }
  const pts = s.type === "text" && s.points.length >= 2 ? cadTextCorners(s.points, s.text ?? "") : s.points;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) { if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x; if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y; }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

/**
 * Uniform grid index over object bounding boxes, for culling what is drawn and for finding the objects
 * near the cursor (snaps, picking) without scanning the whole drawing on every mouse move.
 */
export class CadSpatialIndex<S extends Shape> {
  readonly boxes = new Map<S, CadBox>();
  private cells = new Map<string, S[]>();
  private big: S[] = [];
  private order = new Map<S, number>();
  readonly cell: number;
  readonly extent: CadBox | null;
  constructor(readonly shapes: S[]) {
    let ext: CadBox | null = null;
    shapes.forEach((s, i) => this.order.set(s, i));
    for (const s of shapes) {
      const b = shapeBox(s); if (!b) continue;
      this.boxes.set(s, b);
      ext = ext ? { minX: Math.min(ext.minX, b.minX), minY: Math.min(ext.minY, b.minY), maxX: Math.max(ext.maxX, b.maxX), maxY: Math.max(ext.maxY, b.maxY) } : { ...b };
    }
    this.extent = ext;
    const area = ext ? Math.max(1, (ext.maxX - ext.minX) * (ext.maxY - ext.minY)) : 1;
    this.cell = Math.max(1, Math.sqrt(area / Math.max(1, this.boxes.size / 4)));
    for (const [s, b] of this.boxes) {
      const x0 = Math.floor(b.minX / this.cell), x1 = Math.floor(b.maxX / this.cell), y0 = Math.floor(b.minY / this.cell), y1 = Math.floor(b.maxY / this.cell);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 64) { this.big.push(s); continue; } // very long objects are checked directly
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x + "," + y; const list = this.cells.get(k); if (list) list.push(s); else this.cells.set(k, [s]); }
    }
  }
  /** Objects whose box overlaps the query box, each once, in drawing order. */
  query(q: CadBox): S[] {
    const found = new Set<S>();
    const cols = Math.floor(q.maxX / this.cell) - Math.floor(q.minX / this.cell) + 1, rows = Math.floor(q.maxY / this.cell) - Math.floor(q.minY / this.cell) + 1;
    if (cols * rows > this.cells.size) {
      // query wider than the occupied grid: walk the occupied cells instead of the empty ones
      for (const list of this.cells.values()) for (const s of list) found.add(s);
    } else {
      for (let x = Math.floor(q.minX / this.cell); x <= Math.floor(q.maxX / this.cell); x++) for (let y = Math.floor(q.minY / this.cell); y <= Math.floor(q.maxY / this.cell); y++) for (const s of this.cells.get(x + "," + y) ?? []) found.add(s);
    }
    for (const s of this.big) found.add(s);
    const out: S[] = [];
    for (const s of found) { const b = this.boxes.get(s)!; if (b.maxX >= q.minX && b.minX <= q.maxX && b.maxY >= q.minY && b.minY <= q.maxY) out.push(s); }
    if (out.length > 1) out.sort((a, b) => this.order.get(a)! - this.order.get(b)!);
    return out;
  }
  near(p: { x: number; y: number }, r: number) { return this.query({ minX: p.x - r, minY: p.y - r, maxX: p.x + r, maxY: p.y + r }); }
}
