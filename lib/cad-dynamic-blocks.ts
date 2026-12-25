import { CadModifyError } from "./cad-drawing-modify";
import { cadTextPoints, type CadPoint } from "./cad-text";
import type { CadBlock, CadStyledShape } from "./cad-styles";

/**
 * Dynamic blocks (a practical subset of AutoCAD's): stretch parameters (a size you type, like a door width),
 * flips, and visibility states; plus the record of every inserted block (instance), so an instance can be
 * changed later and block data can be extracted into a table (DATAEXTRACTION / EATTEXT).
 */
export type CadBlockStretch = { name: string; axis: "x" | "y"; at: number; size: number };
export type CadBlockState = { name: string; hidden: number[] };
export type CadDynamicBlock = CadBlock & { stretches?: CadBlockStretch[]; states?: CadBlockState[] };
export type CadBlockInstance = {
  group: number; block: string; x: number; y: number; scale: number; rotation: number;
  flipX?: boolean; flipY?: boolean; values?: Record<string, string>; sizes?: Record<string, number>; state?: string;
};
export const MAX_STRETCHES = 8, MAX_STATES = 12, MAX_INSTANCES = 5000;

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Extent of the block along an axis (block coordinates, relative to its base point). */
export function blockExtent(block: CadBlock, axis: "x" | "y") {
  let min = Infinity, max = -Infinity;
  for (const s of block.shapes) for (const p of s.points) { min = Math.min(min, p[axis]); max = Math.max(max, p[axis]); }
  return Number.isFinite(min) ? { min, max } : { min: 0, max: 0 };
}

/** A stretch parameter with the boundary in the middle of the block and its current size. */
export function newStretch(block: CadBlock, axis: "x" | "y", name: string): CadBlockStretch {
  const clean = name.trim().slice(0, 40);
  if (!clean) throw new CadModifyError("اكتب اسم للمقاس (مثلاً: العرض).");
  const { min, max } = blockExtent(block, axis);
  if (max - min <= 0) throw new CadModifyError("البلوك ما إلو طول بهالاتجاه.");
  return { name: clean, axis, at: r3((min + max) / 2), size: r3(max - min) };
}

/** The block's shapes with the instance's sizes and visibility state applied (block coordinates). */
export function dynamicBlockShapes(block: CadDynamicBlock, inst: Pick<CadBlockInstance, "sizes" | "state">) {
  const hidden = new Set(block.states?.find(s => s.name === inst.state)?.hidden ?? []);
  return block.shapes.map((s, index) => ({ s, index })).filter(({ index }) => !hidden.has(index)).map(({ s }) => {
    let points = s.points;
    for (const st of block.stretches ?? []) {
      const want = inst.sizes?.[st.name];
      if (want === undefined || !Number.isFinite(want) || want <= 0) continue;
      const delta = want - st.size;
      // AutoCAD STRETCH action: every point beyond the boundary moves by the change in size
      points = points.map(p => p[st.axis] > st.at ? { ...p, [st.axis]: p[st.axis] + delta } : p);
    }
    return { ...s, points };
  });
}

/** Instance → drawing shapes: sizes, visibility, flip, scale, rotation, insertion point and attribute values. */
export function instanceShapes(block: CadDynamicBlock, inst: CadBlockInstance, nextId: () => number): CadStyledShape[] {
  const k = inst.scale > 0 ? inst.scale : 1, a = (inst.rotation ?? 0) * Math.PI / 180, c = Math.cos(a) * k, s = Math.sin(a) * k;
  const fx = inst.flipX ? -1 : 1, fy = inst.flipY ? -1 : 1;
  return dynamicBlockShapes(block, inst).map(sh => ({
    ...sh, id: nextId(), group: inst.group,
    points: sh.points.map(p => { const x = p.x * fx, y = p.y * fy; return { x: r3(inst.x + x * c - y * s), y: r3(inst.y + x * s + y * c) }; }),
    ...(sh.type === "text" && sh.text ? { text: sh.text.replace(/\{\{([^{}]{1,40})\}\}/g, (_m, key: string) => (inst.values?.[key.trim()] ?? "").trim() || key.trim()) } : {})
  }));
}

// ------------------------------------------------------------------------------------------------ data extraction
export type BlockDataRow = { block: string; count: number; values: Record<string, string>; sizes: Record<string, number> };

/** One row per block and distinct set of attribute values / sizes, with how many there are. */
export function extractBlockData(instances: CadBlockInstance[], groupsInDrawing?: Set<number>, blocks: CadDynamicBlock[] = []): { columns: string[]; rows: BlockDataRow[] } {
  // an instance that was never resized has the block's own size for each stretch parameter
  const defaults = new Map(blocks.map(b => [b.name, Object.fromEntries((b.stretches ?? []).map(st => [st.name, st.size]))]));
  const live = groupsInDrawing ? instances.filter(i => groupsInDrawing.has(i.group)) : instances;
  const map = new Map<string, BlockDataRow>();
  for (const i of live) {
    const values = Object.fromEntries(Object.entries(i.values ?? {}).filter(([, v]) => v.trim()).sort());
    const sizes = Object.fromEntries(Object.entries({ ...defaults.get(i.block), ...i.sizes }).sort());
    const key = JSON.stringify([i.block, values, sizes, i.state ?? ""]);
    const row = map.get(key);
    if (row) row.count++; else map.set(key, { block: i.block + (i.state ? " (" + i.state + ")" : ""), count: 1, values, sizes });
  }
  const rows = [...map.values()].sort((a, b) => a.block.localeCompare(b.block) || b.count - a.count);
  const columns = [...new Set(rows.flatMap(r => [...Object.keys(r.sizes), ...Object.keys(r.values)]))];
  return { columns, rows };
}

const csvCell = (v: string | number) => { const t = String(v); return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? '"' + (/^[=+\-@]/.test(t) ? "'" : "") + t.replace(/"/g, '""') + '"' : t; };
export function blockDataCsv(data: ReturnType<typeof extractBlockData>): string {
  const head = ["البلوك", "العدد", ...data.columns];
  return "\ufeff" + [head, ...data.rows.map(r => [r.block, r.count, ...data.columns.map(c => r.sizes[c] ?? r.values[c] ?? "")])].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** The extraction as a drawn table (grid lines + texts) with its top-left corner at `origin`. */
export function blockDataTable(data: ReturnType<typeof extractBlockData>, origin: CadPoint, layer: string, nextId: () => number, textHeight = 12): CadStyledShape[] {
  const head = ["البلوك", "العدد", ...data.columns];
  const body = data.rows.map(r => [r.block, String(r.count), ...data.columns.map(c => String(r.sizes[c] ?? r.values[c] ?? ""))]);
  const all = [head, ...body].slice(0, 200);
  const h = textHeight * 2, widths = head.map((_, c) => Math.max(...all.map(row => (row[c] ?? "").length), 3) * textHeight * 0.75 + textHeight);
  const total = widths.reduce((a, b) => a + b, 0), out: CadStyledShape[] = [];
  for (let r = 0; r <= all.length; r++) out.push({ id: nextId(), type: "line", points: [{ x: origin.x, y: origin.y + r * h }, { x: origin.x + total, y: origin.y + r * h }], layer });
  let x = origin.x;
  for (let c = 0; c <= head.length; c++) { out.push({ id: nextId(), type: "line", points: [{ x, y: origin.y }, { x, y: origin.y + all.length * h }], layer }); x += widths[c] ?? 0; }
  x = origin.x;
  head.forEach((_, c) => {
    all.forEach((row, r) => { const t = (row[c] ?? "").trim(); if (t) out.push({ id: nextId(), type: "text", text: t.slice(0, 500), layer, points: cadTextPoints({ x: x + textHeight / 2, y: origin.y + r * h + h * 0.7 }, textHeight) }); });
    x += widths[c];
  });
  return out;
}
